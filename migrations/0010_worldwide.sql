ALTER TABLE "activity_events" ADD COLUMN "country" text;--> statement-breakpoint
ALTER TABLE "shops" ADD COLUMN "country" text;--> statement-breakpoint
ALTER TABLE "shops" ADD COLUMN "currency" text;--> statement-breakpoint
ALTER TABLE "shops" ADD COLUMN "lat" double precision;--> statement-breakpoint
ALTER TABLE "shops" ADD COLUMN "lng" double precision;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "country" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "locale" text;