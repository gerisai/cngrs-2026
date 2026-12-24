-- Rol "superadmin". Se recrea el tipo en vez de usar ADD VALUE porque las
-- migraciones corren en una sola transacción, y ahí un valor recién agregado
-- todavía no se puede usar
ALTER TYPE "public"."role" RENAME TO "role_old";--> statement-breakpoint
CREATE TYPE "public"."role" AS ENUM('admin', 'user', 'superadmin');--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "role" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "role" TYPE "public"."role" USING "role"::text::"public"."role";--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "role" SET DEFAULT 'user';--> statement-breakpoint
DROP TYPE "public"."role_old";--> statement-breakpoint
-- Por ahora el único superadmin
UPDATE "users" SET "role" = 'superadmin'
WHERE "role" = 'admin'
  AND normalize(btrim(btrim("first_name") || ' ' || btrim("last_name")), NFC) = 'Isaí Díaz';
