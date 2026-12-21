// Downloads every user's profile photo from R2 into a folder.
// Usage: node --env-file=.env scripts/download-profile-photos.mjs [carpeta]
// Local:  node --env-file=.env.local scripts/download-profile-photos.mjs
// Files are named "Nombre Apellido - telefono.ext" (default folder: ./fotos-perfil).
import { mkdir, writeFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { neon, neonConfig } from "@neondatabase/serverless";

if (!process.env.DATABASE_URL) {
  console.error("Falta DATABASE_URL");
  process.exit(1);
}
if (new URL(process.env.DATABASE_URL).hostname === "db.localtest.me") {
  neonConfig.fetchEndpoint = "http://db.localtest.me:4444/sql";
}
const sql = neon(process.env.DATABASE_URL);

// Same client settings as src/lib/storage.ts
const r2 = new S3Client({
  region: "auto",
  endpoint:
    process.env.R2_ENDPOINT ||
    `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  forcePathStyle: !!process.env.R2_ENDPOINT,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID || "",
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || "",
  },
});

const outDir = process.argv[2] || "fotos-perfil";
await mkdir(outDir, { recursive: true });

// The stored URL is <public domain>/<key>; also tolerate /files/<key>
function keyFromUrl(url) {
  const path = decodeURIComponent(new URL(url).pathname).replace(/^\/+/, "");
  return path.replace(/^files\//, "");
}

const safe = (s) => s.replace(/[\\/:*?"<>|]/g, "").replace(/\s+/g, " ").trim();

const users = await sql`
  SELECT first_name, last_name, phone, profile_photo_url
  FROM users
  WHERE profile_photo_url IS NOT NULL AND profile_photo_url <> ''
  ORDER BY first_name, last_name`;

console.log(`${users.length} fotos de perfil a descargar en ${outDir}/`);

const used = new Set();
let ok = 0;
const failed = [];

async function download(user) {
  const key = keyFromUrl(user.profile_photo_url);
  const res = await r2.send(
    new GetObjectCommand({ Bucket: process.env.R2_BUCKET_NAME, Key: key }),
  );
  const body = Buffer.from(await res.Body.transformToByteArray());
  const ext = extname(key) || ".jpg";
  const base =
    safe(`${user.first_name} ${user.last_name} - ${user.phone}`) || "sin-nombre";
  let name = `${base}${ext}`;
  for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base} (${i})${ext}`;
  used.add(name.toLowerCase());
  await writeFile(join(outDir, name), body);
}

// Small pool so we don't hammer R2
const queue = [...users];
await Promise.all(
  Array.from({ length: 5 }, async () => {
    for (let user = queue.shift(); user; user = queue.shift()) {
      try {
        await download(user);
        ok++;
      } catch (error) {
        failed.push(`${user.first_name} ${user.last_name}: ${error.message}`);
      }
    }
  }),
);

console.log(`Descargadas: ${ok}`);
if (failed.length) {
  console.error(`Fallaron ${failed.length}:`);
  for (const line of failed) console.error(`  - ${line}`);
  process.exitCode = 1;
}
