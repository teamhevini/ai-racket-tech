ALTER TABLE "stringer_invites" ALTER COLUMN "inviter_user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "stringer_invites" ALTER COLUMN "saved_stringer_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "shops" ADD COLUMN "place_id" text;--> statement-breakpoint
ALTER TABLE "stringer_invites" ADD COLUMN "place_id" text;--> statement-breakpoint
ALTER TABLE "stringer_invites" ADD COLUMN "place_name" text;--> statement-breakpoint
ALTER TABLE "stringer_invites" ADD COLUMN "place_address" text;--> statement-breakpoint
ALTER TABLE "stringer_invites" ADD COLUMN "join_emailed_at" timestamp;--> statement-breakpoint
ALTER TABLE "stringer_invites" ADD COLUMN "join_seen_at" timestamp;--> statement-breakpoint
CREATE UNIQUE INDEX "shops_place_id_idx" ON "shops" USING btree ("place_id");--> statement-breakpoint
CREATE INDEX "stringer_invites_place_idx" ON "stringer_invites" USING btree ("place_id");--> statement-breakpoint
CREATE UNIQUE INDEX "stringer_invites_inviter_place_idx" ON "stringer_invites" USING btree ("inviter_user_id","place_id");