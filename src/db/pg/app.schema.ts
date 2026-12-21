import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  index,
  integer,
  pgTable,
  real,
  serial,
  text,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { organization, user } from "./better-auth-schema";

// Timestamps are stored as *text* (same column shape as the SQLite schema).
// Postgres `timestamptz` would be parsed back into a JS Date by postgres-js
// (even with drizzle `mode:"string"`), silently breaking the lexicographic
// string comparisons the app does on timestamps. `isoNow` matches the format of
// `new Date().toISOString()`, so within a Postgres deployment DB-defaulted and
// app-written values sort together.
//
// NOTE: this is NOT byte-for-byte equal to the SQLite default, which uses
// `current_timestamp` (`YYYY-MM-DD HH:MM:SS`, space-separated, no millis/Z).
// Each backend is internally consistent, but a one-time D1→Postgres data
// migration MUST rewrite legacy timestamp text into this ISO format (tracked as
// the deferred timestamp backfill).
const isoNow = sql`to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
const timestampColumn = (name: string) => text(name);

export const userOnboardingAnswers = pgTable(
  "user_onboarding_answers",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    interestedFeatures: text("interested_features").notNull().default("[]"),
    workFor: text("work_for"),
    clientWebsiteCount: text("client_website_count"),
    foundVia: text("found_via"),
    mcpSetupIntent: text("mcp_setup_intent"),
    completedAt: timestampColumn("completed_at"),
    // Set when the user dismisses (or acts on) the one-time "connect Search
    // Console" nudge shown to people who finished onboarding before the GSC
    // step existed. Null = never shown/dismissed.
    gscNudgeDismissedAt: timestampColumn("gsc_nudge_dismissed_at"),
    createdAt: timestampColumn("created_at").notNull().default(isoNow),
    updatedAt: timestampColumn("updated_at").notNull().default(isoNow),
  },
  (table) => [
    index("user_onboarding_answers_organization_idx").on(table.organizationId),
  ],
);

// Projects for keyword research
export const projects = pgTable(
  "projects",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    domain: text("domain"),
    // Default DataForSEO location/language for the project, set during
    // onboarding and reused by every project-scoped data call.
    locationCode: integer("location_code").notNull().default(2840),
    languageCode: text("language_code").notNull().default("en"),
    createdAt: timestampColumn("created_at").notNull().default(isoNow),
    // Soft delete: archived projects are hidden everywhere but their data
    // (keywords, rank tracking, audits) is preserved.
    archivedAt: timestampColumn("archived_at"),
  },
  (table) => [
    // Only the auto-created Default/null-domain project is a singleton. This
    // guards the get-or-create race when several requests enter a new
    // organization at once (mirrors the SQLite schema). `tryCreateDefaultProject`
    // relies on this partial unique index for its onConflictDoNothing().
    uniqueIndex("projects_one_default_per_organization_idx")
      .on(table.organizationId)
      .where(
        sql`${table.name} = 'Default' AND ${table.domain} IS NULL AND ${table.archivedAt} IS NULL`,
      ),
    // Every project listing filters by organization; the partial-unique index
    // above only covers the Default-project row, so without this the org-scoped
    // list queries seq-scan. Per-org row counts are small, so the archived/
    // created_at ordering sorts cheaply on top of this single-column lookup.
    index("projects_organization_id_idx").on(table.organizationId),
  ],
);

// User-saved keywords within a project. This is the canonical saved list.
export const savedKeywords = pgTable(
  "saved_keywords",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    keyword: text("keyword").notNull(),
    locationCode: integer("location_code").notNull().default(2840),
    languageCode: text("language_code").notNull().default("en"),
    createdAt: timestampColumn("created_at").notNull().default(isoNow),
  },
  (table) => [
    uniqueIndex("saved_keywords_unique_project_keyword_location_language").on(
      table.projectId,
      table.keyword,
      table.locationCode,
      table.languageCode,
    ),
    index("saved_keywords_project_created_idx").on(
      table.projectId,
      table.createdAt,
    ),
  ],
);

export const savedKeywordTags = pgTable(
  "saved_keyword_tags",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    normalizedName: text("normalized_name").notNull(),
    // Palette key (e.g. "blue", "rose"). Null = derive a stable color from the
    // tag id at render time. See src/shared/tag-colors.ts.
    color: text("color"),
    createdAt: timestampColumn("created_at").notNull().default(isoNow),
  },
  (table) => [
    uniqueIndex("saved_keyword_tags_project_normalized_name_idx").on(
      table.projectId,
      table.normalizedName,
    ),
    index("saved_keyword_tags_project_name_idx").on(
      table.projectId,
      table.name,
    ),
  ],
);

export const savedKeywordTagAssignments = pgTable(
  "saved_keyword_tag_assignments",
  {
    savedKeywordId: text("saved_keyword_id")
      .notNull()
      .references(() => savedKeywords.id, { onDelete: "cascade" }),
    tagId: text("tag_id")
      .notNull()
      .references(() => savedKeywordTags.id, { onDelete: "cascade" }),
    createdAt: timestampColumn("created_at").notNull().default(isoNow),
  },
  (table) => [
    uniqueIndex("saved_keyword_tag_assignments_unique_idx").on(
      table.savedKeywordId,
      table.tagId,
    ),
    // No standalone index on savedKeywordId — the unique index above has it as
    // its leftmost column, so it already serves savedKeywordId lookups.
    index("saved_keyword_tag_assignments_tag_idx").on(table.tagId),
  ],
);

// Latest cached metrics for a keyword within a project.
// This is joined onto savedKeywords when rendering the saved keyword list.
export const keywordMetrics = pgTable(
  "keyword_metrics",
  {
    id: serial("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    keyword: text("keyword").notNull(),
    locationCode: integer("location_code").notNull(),
    languageCode: text("language_code").notNull().default("en"),
    searchVolume: integer("search_volume"),
    cpc: real("cpc"),
    competition: real("competition"),
    keywordDifficulty: integer("keyword_difficulty"),
    intent: text("intent"),
    monthlySearches: text("monthly_searches"),
    fetchedAt: timestampColumn("fetched_at").notNull().default(isoNow),
  },
  (table) => [
    uniqueIndex("keyword_metrics_unique_project_keyword_location_language").on(
      table.projectId,
      table.keyword,
      table.locationCode,
      table.languageCode,
    ),
    index("keyword_metrics_lookup_idx").on(
      table.projectId,
      table.keyword,
      table.locationCode,
      table.languageCode,
      table.fetchedAt,
    ),
  ],
);

// ============================================================================
// Rank Tracking tables
// ============================================================================

// One configuration per project+domain — defines what domain to track and how
export const rankTrackingConfigs = pgTable(
  "rank_tracking_configs",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    domain: text("domain").notNull(),
    locationCode: integer("location_code").notNull().default(2840),
    languageCode: text("language_code").notNull().default("en"),
    devices: text("devices", {
      enum: ["both", "desktop", "mobile"],
    })
      .notNull()
      .default("both"),
    serpDepth: integer("serp_depth").notNull(),
    /**
     * Restrict the match to one exact hostname, e.g. "www.example.com".
     * Null keeps the default: the domain plus every one of its subdomains.
     */
    hostFilter: text("host_filter"),
    /**
     * Comma-separated keyword language allowlist. "en" (default) accepts only
     * English queries; "en,zh-TW" adds Traditional Chinese. Everything else
     * (Simplified Chinese, Japanese, German, ...) is blocked either way.
     */
    keywordLanguages: text("keyword_languages").notNull().default("en"),
    /**
     * How many times a keyword is sampled when the target domain is not in
     * the first result set. Google returns different SERP variants for the
     * same query, so a single snapshot misses the target's real position
     * most of the time. The best position across the samples is kept.
     */
    sampleCount: integer("sample_count").notNull().default(1),
    scheduleInterval: text("schedule_interval", {
      enum: ["daily", "weekly", "monthly", "manual"],
    })
      .notNull()
      .default("weekly"),
    locationName: text("location_name"),
    isActive: boolean("is_active").notNull().default(true),
    lastCheckedAt: timestampColumn("last_checked_at"),
    nextCheckAt: timestampColumn("next_check_at"),
    lastSkipReason: text("last_skip_reason"),
    createdAt: timestampColumn("created_at").notNull().default(isoNow),
  },
  (table) => [
    index("rank_tracking_configs_project_active_created_idx").on(
      table.projectId,
      table.isActive,
      table.createdAt,
    ),
    uniqueIndex("rank_tracking_configs_national_idx")
      .on(table.projectId, table.domain, table.locationCode)
      .where(sql`${table.locationName} IS NULL`),
    uniqueIndex("rank_tracking_configs_local_idx")
      .on(table.projectId, table.domain, table.locationCode, table.locationName)
      .where(sql`${table.locationName} IS NOT NULL`),
  ],
);

/**
 * One row per completed rank check: what it cost and what it covered.
 * The hosted build meters through Autumn instead, but the self-hosted build
 * has no billing provider, so this is the only local spend ledger.
 */
export const rankCheckSpends = pgTable(
  "rank_check_spends",
  {
    id: text("id").primaryKey(),
    runId: text("run_id").notNull(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    configId: text("config_id").notNull(),
    domain: text("domain").notNull(),
    keywordCount: integer("keyword_count").notNull(),
    devices: text("devices", {
      enum: ["both", "desktop", "mobile"],
    })
      .notNull()
      .default("desktop"),
    serpDepth: integer("serp_depth").notNull(),
    method: text("method", { enum: ["live", "queued"] })
      .notNull()
      .default("live"),
    costUsd: real("cost_usd").notNull().default(0),
    costCredits: integer("cost_credits").notNull().default(0),
    createdAt: timestampColumn("created_at").notNull().default(isoNow),
  },
  (table) => [
    uniqueIndex("rank_check_spends_run_idx").on(table.runId),
    index("rank_check_spends_project_created_idx").on(
      table.projectId,
      table.createdAt,
    ),
  ],
);

// Keywords tracked per domain config
export const rankTrackingKeywords = pgTable(
  "rank_tracking_keywords",
  {
    id: text("id").primaryKey(),
    configId: text("config_id")
      .notNull()
      .references(() => rankTrackingConfigs.id, { onDelete: "cascade" }),
    keyword: text("keyword").notNull(),
    searchVolume: integer("search_volume"),
    keywordDifficulty: integer("keyword_difficulty"),
    cpc: real("cpc"),
    metricsFetchedAt: timestampColumn("metrics_fetched_at"),
    createdAt: timestampColumn("created_at").notNull().default(isoNow),
  },
  (table) => [
    uniqueIndex("rank_tracking_keywords_config_keyword_idx").on(
      table.configId,
      table.keyword,
    ),
  ],
);

// One row per check execution (manual or scheduled).
// A partial unique index on `config_id WHERE status IN ('pending','running')`
// enforces at most one in-flight run per config at the DB level, which is how
// duplicate-trigger protection is implemented — INSERT of a second pending run
// for the same config fails with a unique-constraint violation.
export const rankCheckRuns = pgTable(
  "rank_check_runs",
  {
    id: text("id").primaryKey(),
    configId: text("config_id")
      .notNull()
      .references(() => rankTrackingConfigs.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    status: text("status", {
      enum: ["pending", "running", "completed", "failed"],
    })
      .notNull()
      .default("pending"),
    keywordsTotal: integer("keywords_total").notNull().default(0),
    keywordsChecked: integer("keywords_checked").notNull().default(0),
    isSubsetRun: boolean("is_subset_run").notNull().default(false),
    errorMessage: text("error_message"),
    startedAt: timestampColumn("started_at").notNull().default(isoNow),
    completedAt: timestampColumn("completed_at"),
  },
  (table) => [
    index("rank_check_runs_config_idx").on(table.configId, table.startedAt),
    index("rank_check_runs_project_idx").on(table.projectId, table.startedAt),
    uniqueIndex("rank_check_runs_one_active_per_config_idx")
      .on(table.configId)
      .where(sql`${table.status} IN ('pending', 'running')`),
  ],
);

// One row per keyword per device per check run
export const rankSnapshots = pgTable(
  "rank_snapshots",
  {
    id: serial("id").primaryKey(),
    runId: text("run_id")
      .notNull()
      .references(() => rankCheckRuns.id, { onDelete: "cascade" }),
    // No FK to rankTrackingKeywords — intentional. Historical snapshots are
    // preserved after a keyword is removed from tracking so users can still
    // see past position data for deleted keywords.
    trackingKeywordId: text("tracking_keyword_id").notNull(),
    keyword: text("keyword").notNull(),
    device: text("device", { enum: ["desktop", "mobile"] }).notNull(),
    position: integer("position"), // null = not found in top 20
    url: text("url"),
    serpFeatures: text("serp_features"), // JSON array of feature type strings
    paaQuestions: text("paa_questions"), // JSON array of People Also Ask questions
    checkedAt: timestampColumn("checked_at").notNull().default(isoNow),
  },
  (table) => [
    // No standalone index on runId — the unique index below has it as its
    // leftmost column, so it already serves runId lookups.
    index("rank_snapshots_keyword_device_idx").on(
      table.trackingKeywordId,
      table.device,
      table.checkedAt,
    ),
    uniqueIndex("rank_snapshots_run_keyword_device_idx").on(
      table.runId,
      table.trackingKeywordId,
      table.device,
    ),
  ],
);

// Dashboard activation milestones. Organization-scoped: MCP OAuth grants are
// user-level, so any member connecting an external MCP client satisfies the
// milestone for the whole organization. Timestamps are first-occurrence only
// and never move once set.
export const organizationActivationState = pgTable(
  "organization_activation_state",
  {
    organizationId: text("organization_id")
      .primaryKey()
      .references(() => organization.id, { onDelete: "cascade" }),
    firstMcpAuthorizedAt: timestampColumn("first_mcp_authorized_at"),
    firstMcpToolCallAt: timestampColumn("first_mcp_tool_call_at"),
    updatedAt: timestampColumn("updated_at").notNull().default(isoNow),
  },
);

// Per-project state for the dashboard's onboarding checklist. Most steps
// complete via real product state (projects.domain, gsc_connections, MCP
// activation); the competitor step completes on click-through.
export const projectActivationState = pgTable("project_activation_state", {
  projectId: text("project_id")
    .primaryKey()
    .references(() => projects.id, { onDelete: "cascade" }),
  competitorStepClickedAt: timestampColumn("competitor_step_clicked_at"),
  // "I already connected" on the MCP card: hides the card for this project
  // without faking the org-level first-tool-call milestone, which stays
  // truthful and self-heals when a real external call lands.
  mcpCardDismissedAt: timestampColumn("mcp_card_dismissed_at"),
  // Optional integration pitch: hiding it from the dashboard does not remove
  // the GA4 connection controls from Project Settings.
  ga4CardDismissedAt: timestampColumn("ga4_card_dismissed_at"),
  updatedAt: timestampColumn("updated_at").notNull().default(isoNow),
});

// Point-in-time backlink profile summaries for the project's own domain,
// written by the dashboard's visit-triggered refresh. DataForSEO's summary
// already carries new/lost counts, so one snapshot renders a full card;
// rows accumulate into history for future trend views. The domain is stored
// per row so a later project-domain change doesn't rewrite history.
export const backlinkSnapshots = pgTable(
  "backlink_snapshots",
  {
    id: serial("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    domain: text("domain").notNull(),
    rank: integer("rank"),
    backlinks: bigint("backlinks", { mode: "number" }),
    referringDomains: bigint("referring_domains", { mode: "number" }),
    brokenBacklinks: bigint("broken_backlinks", { mode: "number" }),
    newBacklinks: bigint("new_backlinks", { mode: "number" }),
    lostBacklinks: bigint("lost_backlinks", { mode: "number" }),
    newReferringDomains: bigint("new_referring_domains", { mode: "number" }),
    lostReferringDomains: bigint("lost_referring_domains", { mode: "number" }),
    capturedAt: timestampColumn("captured_at").notNull().default(isoNow),
  },
  (table) => [
    index("backlink_snapshots_project_captured_idx").on(
      table.projectId,
      table.capturedAt,
    ),
  ],
);
/**
 * IndexNow push targets.
 *
 * One row per site that gets "your content changed" notifications pushed to
 * the IndexNow-participating search engines (Bing, Yandex, ...). The key is
 * owned by the site and published as `/{key}.txt` at the site's root; the
 * row only records it so the push can name the key and verify it later.
 */
export const indexNowSites = pgTable(
  "indexnow_sites",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    /** Bare host, e.g. "example.com" — IndexNow wants the host, not a URL. */
    host: text("host").notNull(),
    /** Display name carried over from the imported indexnow-console site. */
    name: text("name"),
    /** IndexNow key: 8-128 chars of a-z A-Z 0-9 and "-". */
    key: text("key"),
    /** Sitemap that was found to work; null until one is detected. */
    sitemapUrl: text("sitemap_url"),
    /**
     * Who gets the push: "all" notifies every IndexNow participant,
     * "bing" only Bing. Bing is the main consumer, but the shared endpoint
     * is free and covers the others too.
     */
    target: text("target", { enum: ["all", "bing"] })
      .notNull()
      .default("all"),
    scheduleInterval: text("schedule_interval", {
      enum: ["manual", "hourly", "daily", "weekly"],
    })
      .notNull()
      .default("manual"),
    isActive: boolean("is_active").notNull().default(true),
    lastPushedAt: text("last_pushed_at"),
    lastPushUrlCount: integer("last_push_url_count"),
    lastPushSuccess: boolean("last_push_success"),
    lastPushMessage: text("last_push_message"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(current_timestamp)`),
  },
  (table) => [
    uniqueIndex("indexnow_sites_project_host_idx").on(
      table.projectId,
      table.host,
    ),
    index("indexnow_sites_active_idx").on(table.isActive),
  ],
);

/**
 * Per-URL bookkeeping for incremental pushes.
 *
 * The hash of the URL's `lastmod` is what decides whether a URL changed
 * since the last push, so the row set doubles as the push history.
 */
export const indexNowUrlState = pgTable(
  "indexnow_url_state",
  {
    id: serial("id").primaryKey(),
    siteId: text("site_id")
      .notNull()
      .references(() => indexNowSites.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    lastmodHash: text("lastmod_hash"),
    lastPushedAt: text("last_pushed_at"),
    pushCount: integer("push_count").notNull().default(0),
  },
  (table) => [
    uniqueIndex("indexnow_url_state_site_url_idx").on(table.siteId, table.url),
    index("indexnow_url_state_site_idx").on(table.siteId),
  ],
);

/** One row per push attempt, newest first. */
export const indexNowPushHistory = pgTable(
  "indexnow_push_history",
  {
    id: text("id").primaryKey(),
    siteId: text("site_id")
      .notNull()
      .references(() => indexNowSites.id, { onDelete: "cascade" }),
    pushedAt: text("pushed_at").notNull(),
    mode: text("mode", { enum: ["incremental", "full"] }).notNull(),
    urlCount: integer("url_count").notNull().default(0),
    success: boolean("success").notNull().default(false),
    httpCode: integer("http_code"),
    message: text("message"),
  },
  (table) => [
    index("indexnow_push_history_site_pushed_idx").on(
      table.siteId,
      table.pushedAt,
    ),
  ],
);
