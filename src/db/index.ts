import { neon, neonConfig } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not defined in .env file");
}

// Local environment (docker-compose.yml): queries go to the HTTP proxy.
if (new URL(process.env.DATABASE_URL).hostname === "db.localtest.me") {
  neonConfig.fetchEndpoint = "http://db.localtest.me:4444/sql";
}

const sql = neon(process.env.DATABASE_URL);
export const db = drizzle(sql, { schema });
