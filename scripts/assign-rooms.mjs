// Reparte en habitaciones a los asistentes con pago completado que aún no
// tienen:
//   - Mujeres: cabañas y módulos ejecutivos, menos Huizache
//   - Hombres: módulos de campismo y Huizache
//   - Las habitaciones de hotel y el staff quedan fuera
// A quien ya tiene habitación no se le mueve, pero sí ocupa su lugar. Las
// peticiones de quedarse juntos se respetan: van todos o ninguno.
//
// Cada localidad se procura poner en la misma habitación o en habitaciones
// vecinas (según LAYOUT), las localidades de un mismo estado cerca unas de
// otras, y los estados de un mismo país también. Si un país o un estado completo
// cabe en una sola habitación, va junto en ella aunque queden huecos en otras.
// Dentro de eso, el reparto es al azar.
//
// Con --reset se rehace todo: primero se desocupa a los asistentes con pago
// completado de cabañas y módulos (también a quienes se acomodó a mano) y se
// reparten de nuevo junto con los demás.
//
//   node --env-file=.env scripts/assign-rooms.mjs           solo muestra el plan
//   node --env-file=.env scripts/assign-rooms.mjs --apply   lo guarda
//   node --env-file=.env scripts/assign-rooms.mjs --reset   plan desde cero
//   (agrega --apply para guardarlo)
//
// Cada ejecución sortea de nuevo: los nombres cambian entre el plan y lo que se
// guarda.
import { randomInt } from "node:crypto";
import pg from "pg";

const ROOM_TYPES = {
  F: ["cabana", "modulo_ejecutivo"],
  M: ["modulo_campismo"],
};

// Habitaciones que no siguen la regla de su tipo
const ROOM_GENDERS = { Huizache: "M" };

const takes = (room, gender) =>
  ROOM_GENDERS[room.name]
    ? ROOM_GENDERS[room.name] === gender
    : ROOM_TYPES[gender].includes(room.type);

// Habitaciones vecinas, en orden. Las de listas distintas no son vecinas.
// AJUSTAR si la sede está acomodada de otra forma.
const LAYOUT = [
  ["Cabaña 1", "Cabaña 2", "Cabaña 3", "Cabaña 4", "Cabaña 5", "Cabaña 6"],
  [
    "Universo",
    "Galaxia",
    "Sol",
    "Planeta",
    "Luna",
    "Estrella",
    "Meteoro",
    "Cometa",
  ],
  ["Huizache", "Jaguey", "Quiote", "Maguey", "Penca", "Agave"],
];

// La localidad es texto libre: si contiene uno de estos nombres (sin acentos ni
// mayúsculas), cuenta como esa localidad. Agregar aquí las que salgan separadas
// en el resumen.
const LOCALITIES = [
  "96",
  "bacalar",
  "cafetal",
  "camotlan",
  "carolino anaya",
  "chicago",
  "coahuixco",
  "donaji",
  "emiliano zapata",
  "fundicion",
  "huazuntlan",
  "ixmiquilpan",
  "nieves",
  "nino artillero",
  "oakland",
  "oteapan",
  "ranchito",
  "revolucion",
  "richmond",
  "san andres tuxtla",
  "san cristobal",
  "san mateo",
  "santiago acatlan",
  "texcalpan",
  "tlaxcala",
  "toluca",
  "yokpokitioc",
  "rinconada",
  "tina",
  // Generales al final: solo si no coincidió ninguna de las de arriba
  "xalapa",
  "veracruz",
];
// Estados mal capturados
const STATES = { toluca: "estado de mexico" };

const plain = (text) =>
  String(text ?? "")
    .normalize("NFKD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

function placeOf(person) {
  const state = plain(person.state);
  const locality = plain(person.locality);
  // "idi96" y similares: el número también cuenta como palabra
  const words = ` ${locality.replace(/([a-z])(\d)/g, "$1 $2")} `;
  const known = LOCALITIES.find((name) => words.includes(` ${name} `));
  const country = plain(person.country);
  const stateKey = `${country}|${STATES[state] ?? state}`;
  return {
    country,
    state: stateKey,
    locality: `${stateKey}|${known ?? locality}`,
  };
}

const args = process.argv.slice(2);
// Un error de dedo no debe cambiar qué se guarda
const unknown = args.filter((a) => a !== "--apply" && a !== "--reset");
if (unknown.length > 0) throw new Error(`Opción desconocida: ${unknown}`);
const apply = args.includes("--apply");
const reset = args.includes("--reset");
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) throw new Error("Falta DATABASE_URL");

function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

const client = new pg.Client({ connectionString: url });
await client.connect();
console.log(`Base de datos: ${new URL(url).host}\n`);

try {
  await client.query("BEGIN");
  // Nadie más asigna mientras se reparte
  await client.query("LOCK TABLE users, rooms IN SHARE ROW EXCLUSIVE MODE");

  const { rows: rooms } = await client.query(
    "SELECT id, name, type::text, capacity, restriction::text FROM rooms ORDER BY id",
  );
  const { rows: people } = await client.query(
    `SELECT id, first_name || ' ' || last_name AS name, gender::text, role::text,
       registration_status::text AS status, room_id, room_group_id,
       country, state, locality, checked_in_at
     FROM users`,
  );

  // Con --reset, a estos se les quita la habitación antes de repartir
  const vacated = [];
  if (reset) {
    const managed = new Set(
      rooms
        .filter((r) => Object.values(ROOM_TYPES).flat().includes(r.type))
        .map((r) => r.id),
    );
    const eligible = (p) => p.role === "user" && p.status === "completado";
    // Quien tiene en su petición a alguien que no se puede acomodar se queda
    // donde está: si se le quitara la habitación, ya no se le podría dar otra
    const blocked = new Set(
      people
        .filter((p) => p.room_group_id && !p.room_id && !eligible(p))
        .map((p) => p.room_group_id),
    );
    for (const p of people) {
      if (
        eligible(p) &&
        ROOM_TYPES[p.gender] &&
        managed.has(p.room_id) &&
        !blocked.has(p.room_group_id)
      ) {
        p.previous = p.room_id;
        p.room_id = null;
        vacated.push(p);
      }
    }
  }

  for (const room of rooms) {
    const occupants = people.filter((p) => p.room_id === room.id);
    room.before = occupants.length;
    room.genders = new Set(occupants.map((p) => p.gender));
    room.added = [];
  }
  const count = (room) => room.before + room.added.length;
  const fits = (room, unit, gender) =>
    takes(room, gender) &&
    (!room.restriction || room.restriction === gender) &&
    !room.genders.has(gender === "M" ? "F" : "M") &&
    count(room) + unit.length <= room.capacity;

  const types = Object.values(ROOM_TYPES).flat();
  const position = new Map(
    LAYOUT.flatMap((names, block) =>
      names.map((name, i) => [name, block * 100 + i]),
    ),
  );
  // Las que no estén en LAYOUT quedan aisladas, al final
  rooms.forEach((room, i) => {
    room.position = position.get(room.name) ?? 10000 + i * 100;
  });
  const lodging = rooms
    .filter((r) => types.includes(r.type))
    .sort((a, b) => a.position - b.position);

  // Posiciones donde ya hay alguien de cada país, estado y localidad, por sexo
  const taken = new Map();
  const remember = (person, room) => {
    const { country, state, locality } = placeOf(person);
    for (const key of [country, state, locality]) {
      const id = `${person.gender}|${key}`;
      taken.set(id, (taken.get(id) ?? new Set()).add(room.position));
    }
  };
  for (const p of people.filter((p) => p.role === "user" && p.room_id)) {
    const room = rooms.find((r) => r.id === p.room_id);
    if (room) remember(p, room);
  }

  const assign = (unit, room) => {
    room.genders.add(unit[0].gender);
    room.added.push(...unit.map((p) => p.id));
    for (const person of unit) {
      person.room = room;
      remember(person, room);
    }
  };

  // Cada unidad es una persona o una petición completa
  const parties = Map.groupBy(people, (p) => p.room_group_id ?? p.id);
  const units = [];
  const skipped = [];
  for (const party of parties.values()) {
    const unit = party.filter(
      (p) => p.role === "user" && p.status === "completado" && !p.room_id,
    );
    if (unit.length === 0) continue;

    const skip = (reason) => skipped.push({ unit, reason });
    const waiting = party.filter((p) => !p.room_id && !unit.includes(p));
    const housed = new Set(party.map((p) => p.room_id).filter(Boolean));
    const { gender } = unit[0];
    if (!ROOM_TYPES[gender] || unit.some((p) => p.gender !== gender)) {
      skip("sexo sin habitaciones que le correspondan");
    } else if (waiting.length > 0) {
      skip(`su petición incluye a ${waiting.map((p) => p.name).join(", ")}`);
    } else if (housed.size > 1) {
      skip("su petición ya está separada en varias habitaciones");
    } else {
      // La petición cuenta en la localidad de su primer integrante
      units.push({ unit, gender, roomId: [...housed][0], ...placeOf(unit[0]) });
    }
  }

  // Primero quienes deben unirse a alguien que ya tiene habitación
  for (const { unit, gender, roomId } of units.filter((u) => u.roomId)) {
    const room = rooms.find((r) => r.id === roomId);
    if (fits(room, unit, gender)) assign(unit, room);
    else {
      skipped.push({
        unit,
        reason: "no cabe en la habitación de su petición",
      });
    }
  }

  // Cuántas posiciones de distancia hay a lo ya ocupado (0 = junto o dentro)
  const distance = (used, key) => {
    const known = [...(taken.get(key) ?? [])];
    if (known.length === 0) return 0;
    const gaps = used.flatMap((r) =>
      known.map((p) => Math.abs(r.position - p)),
    );
    return Math.max(0, Math.min(...gaps) - 1);
  };
  // La habitación que queda más lejos, para que partir un grupo no parezca
  // cercano solo porque una de sus partes lo está
  const farthest = (used, key) =>
    Math.max(...used.map((room) => distance([room], key)));
  const compare = (a, b) => {
    const i = a.findIndex((value, k) => value !== b[k]);
    return i === -1 ? 0 : a[i] - b[i];
  };

  // Acomoda juntas las unidades de una localidad. Prueba empezando en cada
  // habitación y se queda con el mejor resultado; false si no caben
  function place(block) {
    const { gender, country, state, locality } = block[0];
    const options = [];
    for (let start = 0; start < lodging.length; start++) {
      const planned = new Map();
      const plan = [];
      for (const { unit } of block) {
        const room = lodging
          .slice(start)
          .find((r) => fits(r, [...(planned.get(r) ?? []), ...unit], gender));
        if (!room) break;
        planned.set(room, [...(planned.get(room) ?? []), ...unit]);
        plan.push([unit, room]);
      }
      if (plan.length < block.length) continue;

      const used = [...planned.keys()].sort((a, b) => a.position - b.position);
      const span = used.at(-1).position - used[0].position;
      const people = block.reduce((sum, u) => sum + u.unit.length, 0);
      const lonely = used.filter(
        (r) => people > 1 && planned.get(r).length === 1,
      ).length;
      // En orden de importancia: juntos en la misma habitación o la vecina;
      // cerca del resto de su localidad, de su estado y de su país; lo más
      // compacto; nadie solo
      const score = [
        Math.max(0, span - 1),
        farthest(used, `${gender}|${locality}`),
        distance(used, `${gender}|${state}`),
        distance(used, `${gender}|${country}`),
        span,
        lonely,
        start,
      ];
      options.push({ score, plan });
    }
    if (options.length === 0) return false;
    const [best] = options.sort((a, b) => compare(a.score, b.score));
    for (const [unit, room] of best.plan) assign(unit, room);
    return true;
  }

  // Todo el bloque en una sola habitación, lo más cerca posible de su estado y
  // su país; false si ninguna tiene tanto lugar
  function placeTogether(block) {
    const { gender, country, state } = block[0];
    const everyone = block.flatMap((u) => u.unit);
    const options = lodging
      .filter(
        (room) =>
          fits(room, everyone, gender) &&
          // Sin alejar a nadie de quienes ya están de su localidad
          block.every((u) => distance([room], `${gender}|${u.locality}`) === 0),
      )
      .map((room) => ({
        room,
        score: [
          distance([room], `${gender}|${state}`),
          distance([room], `${gender}|${country}`),
          room.position,
        ],
      }));
    if (options.length === 0) return false;
    const [best] = options.sort((a, b) => compare(a.score, b.score));
    for (const { unit } of block) assign(unit, best.room);
    return true;
  }

  // País por país, dentro estado por estado y dentro localidad por localidad;
  // los más grandes primero porque son los más difíciles de mantener juntos
  const size = (block) => block.reduce((sum, u) => sum + u.unit.length, 0);
  const groupedBySize = (list, key) =>
    shuffle([...Map.groupBy(list, (u) => u[key]).values()]).sort(
      (a, b) => size(b) - size(a),
    );
  function placeLocality(block) {
    block.sort((a, b) => b.unit.length - a.unit.length);
    if (place(block)) return;
    // Ya no cabe completa: de uno en uno
    for (const one of block) {
      if (!place([one])) {
        skipped.push({ unit: one.unit, reason: "no hay lugar" });
      }
    }
  }
  const pending = shuffle(units.filter((u) => !u.roomId));
  for (const gender of Object.keys(ROOM_TYPES)) {
    const own = pending.filter((u) => u.gender === gender);
    for (const country of groupedBySize(own, "country")) {
      if (placeTogether(country)) continue;
      for (const state of groupedBySize(country, "state")) {
        if (placeTogether(state)) continue;
        for (const block of groupedBySize(state, "locality")) {
          placeLocality(block);
        }
      }
    }
  }

  console.table(
    Object.fromEntries(
      lodging.map((r) => [
        r.name,
        {
          sexo: [...r.genders].join(" y ") || "-",
          antes: r.before,
          nuevos: r.added.length,
          total: count(r),
          cupo: r.capacity,
        },
      ]),
    ),
  );

  console.log("Dónde queda cada localidad (solo los repartidos ahora):");
  const placed = people.filter((p) => p.room);
  const byState = Map.groupBy(placed, (p) => placeOf(p).state);
  for (const [state, members] of [...byState].sort()) {
    console.log(`\n${state.replace("|", " / ")}`);
    const groups = Map.groupBy(
      members,
      (p) => `${placeOf(p).locality.split("|")[2]} (${p.gender})`,
    );
    for (const [name, group] of [...groups].sort()) {
      const where = Map.groupBy(
        group.sort((a, b) => a.room.position - b.room.position),
        (p) => p.room.name,
      );
      const list = [...where].map(([room, list]) => `${room} ×${list.length}`);
      console.log(`  ${name}: ${list.join(", ")}`);
    }
  }

  const requests = [...parties.values()].filter((p) => p[0].room_group_id);
  if (requests.length > 0) {
    console.log("\nPeticiones para quedarse juntos:");
    for (const party of requests) {
      const where = party.map((p) => {
        const room = p.room ?? rooms.find((r) => r.id === p.room_id);
        return room?.name ?? "sin habitación";
      });
      const together = new Set(where).size === 1;
      const mark = together && where[0] !== "sin habitación" ? "✓" : "✗";
      const names = party.map((p, i) => `${p.name} (${where[i]})`);
      console.log(`  ${mark} ${names.join(" + ")}`);
    }
  }
  const assigned = rooms.reduce((sum, r) => sum + r.added.length, 0);
  console.log(`Por asignar: ${assigned}`);
  const changes = people
    .map((p) => ({
      person: p,
      from: p.previous ?? (p.room ? null : p.room_id),
      to: p.room?.id ?? p.room_id,
    }))
    .filter((c) => c.from !== c.to);
  if (reset) {
    const moved = changes.filter((c) => c.from);
    console.log(`Desocupados y repartidos de nuevo: ${vacated.length}`);
    console.log(`Cambian de habitación: ${moved.length}`);
    // La habitación se revela al hacer check-in
    const seen = moved.filter((c) => c.person.checked_in_at).length;
    if (seen > 0) console.log(`⚠️  De ellos, ${seen} ya habían visto la suya.`);
    const lost = moved.filter((c) => !c.to);
    if (lost.length > 0) {
      const names = lost.map((c) => c.person.name).join(", ");
      console.log(`⚠️  Se quedan sin la que tenían: ${names}`);
    }
  }
  if (skipped.length > 0) {
    console.log("\nQuedan sin habitación:");
    for (const { unit, reason } of skipped) {
      console.log(`  - ${unit.map((p) => p.name).join(", ")}: ${reason}`);
    }
  }

  if (!apply) {
    await client.query("ROLLBACK");
    console.log("\nNo se guardó nada. Repite con --apply para guardar.");
  } else {
    // La bitácora queda a nombre del superadmin
    const {
      rows: [admin],
    } = await client.query(
      "SELECT id FROM users WHERE role = 'superadmin' ORDER BY created_at LIMIT 1",
    );
    if (!admin) throw new Error("No hay superadmin para la bitácora");

    await client.query(
      `WITH change AS (
         SELECT * FROM unnest($1::uuid[], $2::int[]) AS c(id, room_id)
       ), previous AS (
         SELECT id, room_id FROM users WHERE id = ANY($1::uuid[])
       ), moved AS (
         UPDATE users SET room_id = change.room_id
         FROM change, previous
         WHERE users.id = change.id AND previous.id = users.id
         RETURNING users.id, previous.room_id AS from_room, users.room_id AS to_room
       )
       INSERT INTO admin_audit_log (admin_id, user_id, entity, entity_id, action, changes)
       SELECT $3::uuid, id, 'user', id::text, 'update',
         jsonb_build_object('roomId', jsonb_build_object('from', from_room, 'to', to_room))
       FROM moved`,
      [changes.map((c) => c.person.id), changes.map((c) => c.to), admin.id],
    );
    await client.query("COMMIT");
    console.log("\nAsignación guardada.");
  }
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  await client.end();
}
