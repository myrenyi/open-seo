CREATE TABLE "rank_check_spends" (
	"id" text PRIMARY KEY NOT NULL,
	"run_id" text NOT NULL,
	"project_id" text NOT NULL,
	"config_id" text NOT NULL,
	"domain" text NOT NULL,
	"keyword_count" integer NOT NULL,
	"devices" text DEFAULT 'desktop' NOT NULL,
	"serp_depth" integer NOT NULL,
	"method" text DEFAULT 'live' NOT NULL,
	"cost_usd" real DEFAULT 0 NOT NULL,
	"cost_credits" integer DEFAULT 0 NOT NULL,
	"created_at" text DEFAULT to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') NOT NULL
);
--> statement-breakpoint
ALTER TABLE "rank_check_spends" ADD CONSTRAINT "rank_check_spends_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "rank_check_spends_run_idx" ON "rank_check_spends" USING btree ("run_id");--> statement-breakpoint
CREATE INDEX "rank_check_spends_project_created_idx" ON "rank_check_spends" USING btree ("project_id","created_at");