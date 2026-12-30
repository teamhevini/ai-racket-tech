ALTER TABLE "discount_codes" DROP CONSTRAINT "discount_codes_user_id_unique";--> statement-breakpoint
ALTER TABLE "discount_codes" ADD COLUMN "kind" text DEFAULT 'welcome' NOT NULL;--> statement-breakpoint
ALTER TABLE "discount_codes" ADD COLUMN "shopify_job_id" text;--> statement-breakpoint
ALTER TABLE "discount_codes" ADD COLUMN "shopify_id" text;--> statement-breakpoint
ALTER TABLE "discount_codes" ADD COLUMN "live_at" timestamp;--> statement-breakpoint
ALTER TABLE "discount_codes" ADD COLUMN "revoked_at" timestamp;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "plan_interval" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "paid_since" timestamp;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "plan_status" text;--> statement-breakpoint
CREATE UNIQUE INDEX "discount_codes_active_idx" ON "discount_codes" USING btree ("user_id","kind") WHERE "discount_codes"."status" in ('pending', 'live', 'failed');