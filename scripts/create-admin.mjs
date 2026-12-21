// Creates an admin (or promotes the account already using that phone number).
// Usage: node --env-file=.env.local scripts/create-admin.mjs
// With --user it creates a regular test user instead.
// With --reset it sets a new password for an existing account (any role).
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { neon, neonConfig } from "@neondatabase/serverless";
import bcrypt from "bcryptjs";

if (!process.env.DATABASE_URL) {
  console.error("Falta DATABASE_URL");
  process.exit(1);
}
if (new URL(process.env.DATABASE_URL).hostname === "db.localtest.me") {
  neonConfig.fetchEndpoint = "http://db.localtest.me:4444/sql";
}
const sql = neon(process.env.DATABASE_URL);

const role = process.argv.includes("--user") ? "user" : "admin";
const reset = process.argv.includes("--reset");

let hidden = false;
const output = new Writable({
  write(chunk, _encoding, done) {
    if (!hidden) process.stdout.write(chunk);
    done();
  },
});
const rl = createInterface({ input: process.stdin, output, terminal: true });

async function askPassword() {
  process.stdout.write("Contraseña: ");
  hidden = true;
  const password = await rl.question("");
  hidden = false;
  process.stdout.write("\n");
  return password;
}

const phone = (await rl.question("Teléfono: ")).replace(/[^0-9+]/g, "");
const [existing] =
  await sql`SELECT first_name, last_name, role FROM users WHERE phone = ${phone}`;

if (!phone) {
  console.error("El teléfono es obligatorio");
  process.exitCode = 1;
} else if (reset) {
  if (!existing) {
    console.error("No existe una cuenta con ese teléfono.");
    process.exitCode = 1;
  } else {
    const name = `${existing.first_name} ${existing.last_name}`.trim();
    console.log(`Cuenta: ${name} (${existing.role})`);
    const password = await askPassword();
    if (!password) {
      console.error("La contraseña es obligatoria");
      process.exitCode = 1;
    } else {
      // Clearing the flag: you chose this password, so no forced change at login
      await sql`
        UPDATE users
        SET password = ${await bcrypt.hash(password, 10)}, password_reset_required = false
        WHERE phone = ${phone}`;
      console.log("Contraseña actualizada.");
    }
  }
} else if (existing && role === "user") {
  console.error("Ese teléfono ya está en uso. Usa otro.");
  process.exitCode = 1;
} else if (existing) {
  const name = `${existing.first_name} ${existing.last_name}`.trim();
  const answer = await rl.question(
    `Ya existe ${name} (${existing.role}). ¿Hacerlo admin? (s/n): `,
  );
  if (answer.trim().toLowerCase() === "s") {
    await sql`UPDATE users SET role = 'admin' WHERE phone = ${phone}`;
    console.log("Listo. Su contraseña no cambió.");
  } else {
    console.log("Sin cambios.");
  }
} else {
  const firstName = (await rl.question("Nombre: ")).trim();
  const password = await askPassword();

  if (!firstName || !password) {
    console.error("Nombre y contraseña son obligatorios");
    process.exitCode = 1;
  } else {
    // Placeholder values; the admin ones match createAdmin in actions/admin.ts
    const age = role === "admin" ? 0 : 20;
    const status = role === "admin" ? "completado" : "pendiente";
    await sql`
      INSERT INTO users (
        first_name, last_name, phone, password, role,
        age, gender, shirt_size, country, state, locality, registration_status
      ) VALUES (
        ${firstName}, '', ${phone}, ${await bcrypt.hash(password, 10)}, ${role},
        ${age}, 'M', 'N/A', 'N/A', 'N/A', 'N/A', ${status}
      )`;
    console.log(role === "admin" ? "Administrador creado." : "Usuario creado.");
  }
}

rl.close();
