ALTER TABLE "bookings" ADD COLUMN "claim_code" text;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "claimed_at" timestamp;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_claim_code_unique" UNIQUE("claim_code");