ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "detected_amount" numeric;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "receipt_scanned_at" timestamp;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "checked_in_at" timestamp;