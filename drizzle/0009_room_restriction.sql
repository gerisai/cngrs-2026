CREATE TYPE "public"."room_restriction" AS ENUM('M', 'F');--> statement-breakpoint
ALTER TABLE "rooms" ADD COLUMN "restriction" "room_restriction";