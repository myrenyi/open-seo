/* eslint-disable no-console */
// Live MCP + DataForSEO smoke test for OpenSEO self-hosted.
//
// Prerequisites:
//   1. pnpm install has run.
//   2. pnpm run db:migrate:local has run.
//   3. pnpm dev is running on http://localhost:3001 (or set MCP_BASE_URL).
//   4. .env.local has AUTH_MODE=local_noauth and a real DATAFORSEO_API_KEY
//      (base64-encoded "login:password").
//
// What this exercises:
//   - MCP initialize handshake
//   - whoami / list_projects (no DataForSEO cost)
//   - get_keyword_metrics - cheapest Labs endpoint (~$0.0001 per call)
//   - get_domain_overview - confirms Labs path
//   - get_backlinks_overview - confirms Backlinks path; uses a URL with a
//     path so the MCP tool picks subfolder scope (no referring-domains page,
//     which is what blew the 60s default for huge domains like example.com)
//   - For the canonical free balance check, run: pnpm billing:usage
//
// Env:
//   MCP_BASE_URL           default http://localhost:3001/mcp
//   MCP_DEFAULT_PROJECT_ID default local-noauth "Default" project id
//   MCP_TIMEOUT_MS         default 30000 (per-call client timeout)
//   MCP_SKIP_BILLABLE=1    skip the three billable DataForSEO calls
//
// Run:                    node scripts/mcp-dataforseo-smoke.mjs
// Skip paid:              MCP_SKIP_BILLABLE=1 node scripts/mcp-dataforseo-smoke.mjs
// Tune timeout:           MCP_TIMEOUT_MS=15000 node scripts/mcp-dataforseo-smoke.mjs

import process from "node:process";

const MCP_BASE_URL = process.env.MCP_BASE_URL ?? "http://localhost:3001/mcp";
const MCP_TIMEOUT_MS = Number(process.env.MCP_TIMEOUT_MS ?? 30000);
const DEFAULT_PROJECT_ID =
  process.env.MCP_DEFAULT_PROJECT_ID ??
  "df6c1c93-1bc4-48eb-b997-e95e9ba9d3db";

async function rpc({ id, method, params }) {
  const controller = new AbortController();
  const timer = setTimeout(function () { controller.abort(); }, MCP_TIMEOUT_MS);
  let res;
  try {
    res = await fetch(MCP_BASE_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: id,
        method: method,
        ...(params ? { params: params } : {}),
      }),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
  const text = await res.text();
  // JSON-RPC notifications return empty 202 bodies.
  if (!text) return null;
  if (!res.ok) throw new Error("HTTP " + res.status + ": " + text.slice(0, 500));
  if (controller.signal.aborted) {
    throw new Error("Aborted after " + MCP_TIMEOUT_MS + "ms timeout");
  }
  try { return JSON.parse(text); }
  catch { throw new Error("Non-JSON response: " + text.slice(0, 500)); }
}

const results = [];
function record(name, ok, detail) {
  results.push({ name: name, ok: ok, detail: detail });
  console.log("[" + (ok ? "PASS" : "FAIL") + "] " + name);
  if (detail) console.log("       " + detail);
}

async function callTool(id, name, args) {
  args = args || {};
  const resp = await rpc({
    id: id,
    method: "tools/call",
    params: { name: name, arguments: args },
  });
  if (resp.error) throw new Error("JSON-RPC error: " + JSON.stringify(resp.error));
  const result = resp.result || {};
  const text = (result.content || [])
    .filter(function (c) { return c.type === "text"; })
    .map(function (c) { return c.text; })
    .join("\n");
  return {
    text: text,
    isError: Boolean(result.isError),
    structuredContent: result.structuredContent,
    creditsCharged: result._meta && result._meta.creditsCharged,
  };
}

async function main() {
  console.log("MCP base: " + MCP_BASE_URL);
  console.log("Timeout:  " + MCP_TIMEOUT_MS + "ms per call");
  console.log("Project:  " + DEFAULT_PROJECT_ID);
  console.log("");

  // 1. initialize
  const init = await rpc({
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "mcp-dataforseo-smoke", version: "0.0.2" },
    },
  });
  record(
    "initialize",
    Boolean(init.result && init.result.serverInfo && init.result.serverInfo.name),
    "server=" + init.result.serverInfo.name + " v" + init.result.serverInfo.version,
  );

  // 2. initialized notification (no response expected)
  await rpc({ method: "notifications/initialized" });

  // 3. whoami (no DataForSEO call)
  const who = await callTool(2, "whoami");
  record(
    "whoami",
    !who.isError && /Account:/i.test(who.text),
    who.text.replace(/\n/g, " | "),
  );

  // 4. list_projects (no DataForSEO call)
  const proj = await callTool(3, "list_projects");
  record(
    "list_projects",
    !proj.isError && Array.isArray(proj.structuredContent && proj.structuredContent.projects),
    ((proj.structuredContent && proj.structuredContent.projects) || []).length + " project(s)",
  );

  // 5-7 (existing): keyword metrics + domain overview + backlinks overview.
  const billable = [
    { id: 4, name: "get_keyword_metrics",   args: { projectId: DEFAULT_PROJECT_ID, keywords: ["seo tools"] } },
    { id: 5, name: "get_domain_overview",   args: { projectId: DEFAULT_PROJECT_ID, domain: "example.com" } },
    { id: 6, name: "get_backlinks_overview", args: { projectId: DEFAULT_PROJECT_ID, target: "https://example.com/" } },
  ];

  // 8-12 (new): diverse DataForSEO endpoints, all under ~$0.01 total.
  const extra = [
    // Labs: keyword_ideas from a seed.
    {
      id: 8,
      name: "research_keywords",
      args: { projectId: DEFAULT_PROJECT_ID, seeds: [{ seed: "seo tools" }], resultLimit: 150 },
    },
    // Labs: related keywords for a domain (top organic keywords it ranks for).
    {
      id: 9,
      name: "get_domain_keyword_suggestions",
      args: { projectId: DEFAULT_PROJECT_ID, domain: "example.com" },
    },
    // Serp: live Google SERP for a query.
    {
      id: 10,
      name: "get_serp_results",
      args: { projectId: DEFAULT_PROJECT_ID, queries: [{ keyword: "seo tools" }] },
    },
    // Labs: SERP competitor overview across many keywords.
    {
      id: 11,
      name: "find_serp_competitors",
      args: { projectId: DEFAULT_PROJECT_ID, keywords: ["seo tools", "keyword research"] },
    },
    // Business Data: live local listings search.
    {
      id: 12,
      name: "search_local_businesses",
      args: {
        projectId: DEFAULT_PROJECT_ID,
        query: "pizza",
        near: { latitude: 40.7128, longitude: -74.006, radiusKm: 5 },
      },
    },
  ];


  for (const b of billable) {
    if (process.env.MCP_SKIP_BILLABLE === "1") {
      record(b.name + " (skipped)", true, "MCP_SKIP_BILLABLE=1");
      continue;
    }
    try {
      const r = await callTool(b.id, b.name, b.args);
      const tail = r.creditsCharged != null ? "  [credits=" + r.creditsCharged + "]" : "";
      record(
        b.name,
        !r.isError,
        r.text.replace(/\n/g, " | ").slice(0, 240) + tail,
      );
    } catch (err) {
      record(b.name, false, err.message);
    }
  }

  for (const b of extra) {
    if (process.env.MCP_SKIP_BILLABLE === "1") {
      record(b.name + " (skipped)", true, "MCP_SKIP_BILLABLE=1");
      continue;
    }
    try {
      const r = await callTool(b.id, b.name, b.args);
      const tail = r.creditsCharged != null ? "  [credits=" + r.creditsCharged + "]" : "";
      record(
        b.name,
        !r.isError,
        r.text.replace(/\n/g, " | ").slice(0, 240) + tail,
      );
    } catch (err) {
      record(b.name, false, err.message);
    }
  }

  console.log("");
  const passed = results.filter(function (r) { return r.ok; }).length;
  console.log("Result: " + passed + "/" + results.length + " passed");
  if (passed < results.length) process.exitCode = 1;
}

await main();
