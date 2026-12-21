// Aplica las migraciones pendientes de drizzle/. Vercel lo corre al desplegar
// (ver vercel.json). Los previews no migran: podrían compartir la base de
// producción.
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

// "when" de 0003_nervous_stryfe en drizzle/meta/_journal.json
const BASELINE = 1792045837859;

// La base de producción se creó sin registrar migraciones: si el historial está
// vacío pero las tablas ya existen, se anota que 0000–0003 ya están aplicadas.
async function baseline(client) {
  await client.query("CREATE SCHEMA IF NOT EXISTS drizzle");
  await client.query(
    "CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint)",
  );
  const { rows } = await client.query(
    `SELECT EXISTS (SELECT 1 FROM drizzle.__drizzle_migrations) AS tracked,
       to_regclass('public.users') IS NOT NULL AS has_users,
       to_regclass('public.pending_registrations') IS NOT NULL
         AND to_regclass('public.admin_audit_log') IS NOT NULL AS complete`,
  );
  const { tracked, has_users, complete } = rows[0];
  if (tracked || !has_users) return;
  if (!complete) {
    throw new Error(
      "La base tiene tablas pero le faltan las de 0002/0003: revísala a mano.",
    );
  }
  await client.query(
    "INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ('baseline', $1)",
    [BASELINE],
  );
  console.log("Historial inicializado: 0000–0003 ya estaban aplicadas.");
}

const env = process.env.VERCEL_ENV;
if (env && env !== "production") {
  console.log(`Migraciones omitidas en el entorno ${env}.`);
} else {
  // Neon: las migraciones van por la conexión directa si está definida
  const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!url) throw new Error("Falta DATABASE_URL");

  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await baseline(client);
    await migrate(drizzle(client), { migrationsFolder: "drizzle" });
    console.log("Migraciones al día.");
  } finally {
    await client.end();
  }
}
