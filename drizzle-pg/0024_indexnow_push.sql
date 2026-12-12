CREATE TABLE "indexnow_push_history" (
	"id" text PRIMARY KEY NOT NULL,
	"site_id" text NOT NULL,
	"pushed_at" text NOT NULL,
	"mode" text NOT NULL,
	"url_count" integer DEFAULT 0 NOT NULL,
	"success" boolean DEFAULT false NOT NULL,
	"http_code" integer,
	"message" text
);
--> statement-breakpoint
CREATE TABLE "indexnow_sites" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"host" text NOT NULL,
	"key" text,
	"sitemap_url" text,
	"schedule_interval" text DEFAULT 'manual' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"last_pushed_at" text,
	"last_push_url_count" integer,
	"last_push_success" boolean,
	"last_push_message" text,
	"created_at" text DEFAULT (current_timestamp) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "indexnow_url_state" (
	"id" serial PRIMARY KEY NOT NULL,
	"site_id" text NOT NULL,
	"url" text NOT NULL,
	"lastmod_hash" text,
	"last_pushed_at" text,
	"push_count" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "indexnow_push_history" ADD CONSTRAINT "indexnow_push_history_site_id_indexnow_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."indexnow_sites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "indexnow_sites" ADD CONSTRAINT "indexnow_sites_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "indexnow_url_state" ADD CONSTRAINT "indexnow_url_state_site_id_indexnow_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."indexnow_sites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "indexnow_push_history_site_pushed_idx" ON "indexnow_push_history" USING btree ("site_id","pushed_at");--> statement-breakpoint
CREATE UNIQUE INDEX "indexnow_sites_project_host_idx" ON "indexnow_sites" USING btree ("project_id","host");--> statement-breakpoint
CREATE INDEX "indexnow_sites_active_idx" ON "indexnow_sites" USING btree ("is_active");--> statement-breakpoint
CREATE UNIQUE INDEX "indexnow_url_state_site_url_idx" ON "indexnow_url_state" USING btree ("site_id","url");--> statement-breakpoint
CREATE INDEX "indexnow_url_state_site_idx" ON "indexnow_url_state" USING btree ("site_id");