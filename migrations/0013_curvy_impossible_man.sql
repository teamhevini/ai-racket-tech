CREATE TABLE "site_page_views" (
	"id" serial PRIMARY KEY NOT NULL,
	"visit_id" integer NOT NULL,
	"page" text NOT NULL,
	"created_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "site_visits" (
	"id" serial PRIMARY KEY NOT NULL,
	"visitor_key" text NOT NULL,
	"started_at" timestamp NOT NULL,
	"last_seen_at" timestamp NOT NULL,
	"source_type" text NOT NULL,
	"source" text NOT NULL,
	"source_detail" text,
	"country" text,
	"device" text NOT NULL,
	"browser" text NOT NULL,
	"landing_page" text NOT NULL,
	"exit_page" text NOT NULL,
	"page_views" integer DEFAULT 1 NOT NULL,
	"seconds" integer DEFAULT 0 NOT NULL,
	"signed_in" boolean DEFAULT false NOT NULL,
	"setup_started" boolean DEFAULT false NOT NULL,
	"setup_done" boolean DEFAULT false NOT NULL,
	"signed_up" boolean DEFAULT false NOT NULL,
	"excluded" text
);
--> statement-breakpoint
CREATE TABLE "visit_salts" (
	"day" text PRIMARY KEY NOT NULL,
	"salt" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "signup_visit" jsonb;--> statement-breakpoint
ALTER TABLE "site_page_views" ADD CONSTRAINT "site_page_views_visit_id_site_visits_id_fk" FOREIGN KEY ("visit_id") REFERENCES "public"."site_visits"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "site_page_views_visit_idx" ON "site_page_views" USING btree ("visit_id");--> statement-breakpoint
CREATE INDEX "site_visits_started_idx" ON "site_visits" USING btree ("started_at");--> statement-breakpoint
CREATE INDEX "site_visits_key_idx" ON "site_visits" USING btree ("visitor_key","last_seen_at");