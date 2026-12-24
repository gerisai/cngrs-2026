// De un solo uso: reparte al azar entre los equipos a los asistentes con pago
// completado que aún no tienen equipo, equilibrando hombres y mujeres. A quien
// ya tiene equipo (p. ej. los monitores) no se le mueve, pero sí cuenta.
//
//   node --env-file=.env scripts/assign-teams.mjs           solo muestra el plan
//   node --env-file=.env scripts/assign-teams.mjs --apply   lo guarda
//
// Cada ejecución sortea de nuevo: los nombres cambian entre el plan y lo que se
// guarda, el equilibrio no.
import { randomInt } from "node:crypto";
import pg from "pg";

const apply = process.argv.includes("--apply");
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

  const { rows: members } = await client.query(
    `SELECT team::text, gender::text, is_team_monitor FROM users
     WHERE role = 'user' AND team IS NOT NULL`,
  );
  for (const m of members) {
    const team = byId.get(m.team);
    team[m.gender]++;
    team.total++;
    if (m.is_team_monitor) team.monitors++;
  }

  const { rows: pending } = await client.query(
    `SELECT id, gender::text FROM users
     WHERE role = 'user' AND team IS NULL AND registration_status = 'completado'`,
  );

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
    }
  }

  console.table(
    Object.fromEntries(
      teams.map((t) => [
        t.id,
        {
          monitores: t.monitors,
          nuevos: t.added.length,
          hombres: t.M,
          mujeres: t.F,
          ...(t.Otro > 0 && { otro: t.Otro }),
          total: t.total,
        },
      ]),
    ),
  );
  console.log(`Por asignar: ${pending.length}`);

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
        `WITH moved AS (
           UPDATE users SET team = $1::team
           WHERE id = ANY($2::uuid[]) AND team IS NULL
           RETURNING id
         )
         INSERT INTO admin_audit_log (admin_id, user_id, entity, entity_id, action, changes)
         SELECT $3::uuid, id, 'user', id::text, 'update',
           jsonb_build_object('team', jsonb_build_object('from', NULL, 'to', $1::text))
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
