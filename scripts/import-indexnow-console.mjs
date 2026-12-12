/**
 * Import a standalone indexnow-console installation into OpenSEO.
 *
 * The old tool kept its state in `sites.json` plus `data/state/<site>.json`
 * on disk. OpenSEO keeps the same three things in D1 (sites, per-URL
 * fingerprints, push history), so the import is a translation of those
 * files into rows.
 *
 *   node scripts/import-indexnow-console.mjs --from D:\Projects\indexnow-console
 *   node scripts/import-indexnow-console.mjs --from ... --remote   (hosted D1)
 *
 * What carries over:
 * - site host, display name, IndexNow key, resolved sitemap URL
 * - the per-URL `lastmod` fingerprints, so the first incremental push
 *   after the import only sends URLs that really changed
 * - the push history, and the "last pushed" timestamp taken from it
 *
 * What does not: the exact hour of the old cron. "0 3 * * *" becomes the
 * "daily" interval, which runs on the app's 5-minute tick.
 *
 * The script is idempotent — re-running it replaces the sites it imported
 * instead of piling up duplicates.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname as pathDirname, join as pathJoin } from "node:path";

const args = process.argv.slice(2);
const fromIndex = args.indexOf("--from");
const from = fromIndex >= 0 ? args[fromIndex + 1] : "D:/Projects/indexnow-console";
const useRemote = args.includes("--remote");
const targetFlag = useRemote ? "--remote" : "--local";

if (!existsSync(join(from, "sites.json"))) {
  console.error(`找不到 ${join(from, "sites.json")}`);
  process.exit(1);
}

const sites = JSON.parse(readFileSync(join(from, "sites.json"), "utf8"));
const stateDir = join(from, "data", "state");

/** Runs a query against the target D1 and returns the rows. */
function query(sql) {
  const repoRoot = pathDirname(dirname(fileURLToPath(import.meta.url)));
  const out = execFileSync(
    process.execPath,
    [
      pathJoin(repoRoot, "node_modules", "wrangler", "bin", "wrangler.js"),
      "d1",
      "execute",
      "DB",
      targetFlag,
      "--command",
      sql,
    ],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, cwd: repoRoot },
  );
  const start = out.indexOf("[");
  if (start < 0) return [];
  const parsed = JSON.parse(out.slice(start));
  return Array.isArray(parsed) ? parsed.flatMap((r) => r.results ?? []) : [];
}

/**
 * The old tool's cron strings mapped onto the app's intervals. Anything
 * coarser than "daily" becomes "weekly"; anything finer than "hourly"
 * becomes "hourly".
 */
function mapSchedule(cron) {
  const c = (cron || "").trim();
  if (!c) return "manual";
  const parts = c.split(/\s+/);
  if (parts.length < 5) return "manual";
  const [, hour, dom, month, dow] = parts;
  if (dom === "*" && month === "*" && dow === "*") {
    if (hour === "*") return "hourly";
    if (hour.includes("/")) return Number(hour.split("/")[1]) <= 1 ? "hourly" : "daily";
    return "daily";
  }
  if (dow !== "*") return "weekly";
  return "daily";
}

const esc = (value) =>
  value === null || value === undefined
    ? "NULL"
    : `'${String(value).replace(/'/g, "''")}'`;

const projects = query(
  "select id, name, domain, organization_id, archived_at from projects",
);
const organizationId = projects[0]?.organization_id;
if (!organizationId) {
  console.error("读不到 OpenSEO 的项目列表，先在应用里建一个项目。");
  process.exit(1);
}

const bare = (host) => String(host || "").toLowerCase().replace(/^www\./, "");
// A domain can have both an active project and an archived one that kept
// the www prefix. The active project is the one the user works in, so it
// wins the match.
const byDomain = new Map();
for (const project of projects) {
  const key = bare(project.domain);
  const existing = byDomain.get(key);
  if (!existing || (existing.archived_at && !project.archived_at)) {
    byDomain.set(key, project);
  }
}

const statements = [];
const summary = [];

for (const site of sites) {
  const statePath = join(stateDir, `${site.id}.json`);
  const state = existsSync(statePath)
    ? JSON.parse(readFileSync(statePath, "utf8"))
    : { urls: {}, history: [] };
  const urls = Object.entries(state.urls || {});
  const history = state.history || [];

  // The site belongs to the project for the same domain. Three of the old
  // sites have no project yet, so one is created for them.
  let project = byDomain.get(bare(site.host));
  let projectCreated = false;
  if (!project) {
    project = {
      id: randomUUID(),
      name: site.name || bare(site.host),
      domain: bare(site.host),
    };
    projectCreated = true;
    statements.push(
      `INSERT INTO projects (id, organization_id, name, domain, location_code, language_code, created_at)
       VALUES (${esc(project.id)}, ${esc(organizationId)}, ${esc(project.name)}, ${esc(project.domain)}, 2840, 'en', datetime('now'));`,
    );
  }

  // Re-running the import must not leave the old site behind: drop the
  // previous row first (its URL state and history cascade with it) so the
  // import is idempotent.
  statements.push(
    `DELETE FROM indexnow_sites WHERE project_id = ${esc(project.id)} AND host = ${esc(site.host)};`,
  );

  const siteId = randomUUID();
  // The old tool kept no "last pushed" timestamp on the site, only per-URL
  // ones and the history. Taking it from the newest history entry keeps the
  // scheduler from firing every imported site on its first tick.
  const lastPushedAt = history.reduce(
    (latest, entry) =>
      !latest || String(entry.pushed_at) > latest ? String(entry.pushed_at) : latest,
    "",
  );
  statements.push(
    `INSERT INTO indexnow_sites (id, project_id, host, name, key, sitemap_url, target, schedule_interval, is_active, last_pushed_at, last_push_url_count, last_push_success, last_push_message, created_at)
     VALUES (${esc(siteId)}, ${esc(project.id)}, ${esc(site.host)}, ${esc(site.name ?? null)}, ${esc(site.key ?? null)}, ${esc(site.sitemapUrl ?? null)}, 'bing', ${esc(mapSchedule(site.cronSchedule))}, ${site.enabled === false ? 0 : 1}, ${esc(lastPushedAt || null)}, ${history.reduce((n, e) => n + (Number(e.url_count) || 0), 0)}, ${history.length > 0 ? 1 : 0}, ${esc(history.length > 0 ? "从 indexnow-console 导入的历史" : null)}, datetime('now'));`,
  );

  for (const [url, record] of urls) {
    statements.push(
      `INSERT OR REPLACE INTO indexnow_url_state (site_id, url, lastmod_hash, last_pushed_at, push_count)
       VALUES (${esc(siteId)}, ${esc(url)}, ${esc(record.hash ?? null)}, ${esc(record.lastPushedAt ?? null)}, ${Number(record.pushCount ?? 0) || 0});`,
    );
  }

  for (const entry of history) {
    statements.push(
      `INSERT INTO indexnow_push_history (id, site_id, pushed_at, mode, url_count, success, http_code, message)
       VALUES (${esc(randomUUID())}, ${esc(siteId)}, ${esc(entry.pushed_at)}, 'incremental', ${Number(entry.url_count ?? 0) || 0}, ${entry.success ? 1 : 0}, ${Number(entry.http_code ?? 0) || 0}, ${esc(entry.message ?? null)});`,
    );
  }

  summary.push({
    host: site.host,
    project: project.name,
    projectCreated,
    key: site.key,
    schedule: mapSchedule(site.cronSchedule),
    urls: urls.length,
    history: history.length,
  });
}

const sqlPath = join(process.cwd(), "scripts", ".tmp-indexnow-import.sql");
mkdirSync(dirname(sqlPath), { recursive: true });
writeFileSync(sqlPath, statements.join("\n") + "\n");

console.log(`目标: ${useRemote ? "远端 D1" : "本地 D1"}`);
console.log(
  `生成 ${statements.length} 条语句 → ${sqlPath}\n站点 ${summary.length} 个，URL 状态 ${summary.reduce((n, s) => n + s.urls, 0)} 条，历史 ${summary.reduce((n, s) => n + s.history, 0)} 条`,
);
for (const s of summary) {
  console.log(
    `  ${s.host.padEnd(28)} -> ${String(s.project).padEnd(24)} ${s.projectCreated ? "[新建项目]" : "            "} key=${(s.key || "-").slice(0, 10)} ${s.schedule.padEnd(7)} urls=${String(s.urls).padStart(5)}`,
  );
}
console.log("\n应用：npx wrangler d1 execute DB --local --file scripts/.tmp-indexnow-import.sql");
