// Reparte al azar entre los equipos a los asistentes con pago completado que
// aún no tienen equipo, equilibrando hombres y mujeres. A quien ya tiene equipo
// no se le mueve, pero sí cuenta.
//
// Con --shuffle vuelve a sortear también a quienes ya tienen equipo. Los
// monitores nunca se mueven, ni quien tiene equipo sin pago completado.
//
//   node --env-file=.env scripts/assign-teams.mjs             solo muestra el plan
//   node --env-file=.env scripts/assign-teams.mjs --apply     lo guarda
//   node --env-file=.env scripts/assign-teams.mjs --shuffle   plan de re-sorteo
//   (agrega --apply para guardarlo)
//
// Cada ejecución sortea de nuevo: los nombres cambian entre el plan y lo que se
// guarda, el equilibrio no.
import { randomInt } from "node:crypto";
import pg from "pg";

const args = process.argv.slice(2);
// Un error de dedo no debe cambiar qué se guarda
const unknown = args.filter((a) => a !== "--apply" && a !== "--shuffle");
if (unknown.length > 0) throw new Error(`Opción desconocida: ${unknown}`);
const apply = args.includes("--apply");
const reshuffle = args.includes("--shuffle");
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
  // Nadie más cambia equipos mientras se reparte
  await client.query("LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE");

  const { rows: teamRows } = await client.query(
    "SELECT unnest(enum_range(NULL::team))::text AS id",
  );
  const teams = teamRows.map(({ id }) => ({
    id,
    M: 0,
    F: 0,
    Otro: 0,
    total: 0,
    monitors: 0,
    added: [],
  }));
  const byId = new Map(teams.map((t) => [t.id, t]));

  // Quienes entran al sorteo
  const { rows: pending } = await client.query(
    `SELECT id, gender::text, team::text AS previous, checked_in_at FROM users
     WHERE role = 'user' AND registration_status = 'completado'
       AND (team IS NULL OR ($1 AND NOT is_team_monitor))`,
    [reshuffle],
  );
  const drawn = new Set(pending.map((p) => p.id));

  // Los demás integrantes se quedan donde están y cuentan para el equilibrio
  const { rows: members } = await client.query(
    `SELECT id, team::text, gender::text, is_team_monitor FROM users
     WHERE role = 'user' AND team IS NOT NULL`,
  );
  for (const m of members.filter((m) => !drawn.has(m.id))) {
    const team = byId.get(m.team);
    team[m.gender]++;
    team.total++;
    if (m.is_team_monitor) team.monitors++;
  }

  // Cada quien va al equipo con menos personas de su sexo; si empatan, al más
  // chico, y si siguen empatados, al azar
  for (const gender of ["M", "F", "Otro"]) {
    for (const person of shuffle(pending.filter((p) => p.gender === gender))) {
      const [team] = shuffle([...teams]).sort(
        (a, b) => a[gender] - b[gender] || a.total - b.total,
      );
      team[gender]++;
      team.total++;
      team.added.push(person.id);
      person.next = team.id;
    }
  }

  console.table(
    Object.fromEntries(
      teams.map((t) => [
        t.id,
        {
          monitores: t.monitors,
          sorteados: t.added.length,
          hombres: t.M,
          mujeres: t.F,
          ...(t.Otro > 0 && { otro: t.Otro }),
          total: t.total,
        },
      ]),
    ),
  );
  console.log(`En el sorteo: ${pending.length}`);
  const moved = pending.filter((p) => p.previous && p.previous !== p.next);
  if (reshuffle) {
    const seen = moved.filter((p) => p.checked_in_at).length;
    console.log(`Cambian de equipo: ${moved.length}`);
    // El equipo se revela al hacer check-in
    if (seen > 0) console.log(`⚠️  De ellos, ${seen} ya habían visto el suyo.`);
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

    for (const team of teams) {
      if (team.added.length === 0) continue;
      await client.query(
        `WITH previous AS (
           SELECT id, team FROM users WHERE id = ANY($2::uuid[])
         ), moved AS (
           UPDATE users SET team = $1::team
           FROM previous
           WHERE users.id = previous.id AND previous.team IS DISTINCT FROM $1::team
           RETURNING users.id, previous.team AS from_team
         )
         INSERT INTO admin_audit_log (admin_id, user_id, entity, entity_id, action, changes)
         SELECT $3::uuid, id, 'user', id::text, 'update',
           jsonb_build_object('team', jsonb_build_object('from', from_team, 'to', $1::text))
         FROM moved`,
        [team.id, team.added, admin.id],
      );
    }
    await client.query("COMMIT");
    console.log("\nAsignación guardada.");
  }
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  await client.end();
}
