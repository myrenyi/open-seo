/* eslint-disable no-console */
// Stateful MCP tool tests for OpenSEO self-hosted.
//
// Tests tools that create Durable Objects / Workflows / scheduled jobs and
// therefore need multi-step flows where step N passes IDs from step N-1.
//
// What this exercises:
//   Rank tracker lifecycle:
//     1. create_rank_tracker  (writes to DB; no DataForSEO call)
//     2. get_rank_tracker     (no trackerId -> list)
//     3. add_rank_tracking_keywords
//     4. get_rank_tracker     (with trackerId)
//     5. estimate_rank_tracker_cost  (purely local; no DataForSEO call)
//     6. run_rank_tracker     (queues a rank-check Workflow; billable)
//
//   Site audit lifecycle:
//     7. run_site_audit       (creates AuditScratchpad DO + Workflow)
//     8. get_audit_status     (poll until "completed")
//     9. get_audit_issues
//    10. get_audit_pages
//
// Env:
//   MCP_BASE_URL           default http://localhost:3001/mcp
//   MCP_DEFAULT_PROJECT_ID default local-noauth Default project id
//   MCP_TIMEOUT_MS         default 30000 (per-call)
//   MCP_AUDIT_TIMEOUT_MS   default 300000 (5 min; site crawl can be slow)
//   MCP_SKIP_BILLABLE=1    skip run_rank_tracker (the one billable rank call)
//   MCP_SKIP_AUDIT=1       skip the entire site_audit block (saves minutes)
//
// Run:        node scripts/mcp-stateful-test.mjs

import process from "node:process";

const MCP_BASE_URL = process.env.MCP_BASE_URL ?? "http://localhost:3001/mcp";
const MCP_TIMEOUT_MS = Number(process.env.MCP_TIMEOUT_MS ?? 30000);
const MCP_AUDIT_TIMEOUT_MS = Number(process.env.MCP_AUDIT_TIMEOUT_MS ?? 300000);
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

async function callTool(id, name, args, timeoutMs) {
  args = args || {};
  const localController = new AbortController();
  const localTimer = setTimeout(function () { localController.abort(); }, timeoutMs ?? MCP_TIMEOUT_MS);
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
        method: "tools/call",
        params: { name: name, arguments: args },
      }),
      signal: localController.signal,
    });
  } finally {
    clearTimeout(localTimer);
  }
  const text = await res.text();
  if (controller_signal_aborted(localController)) {
    throw new Error("Aborted after " + (timeoutMs ?? MCP_TIMEOUT_MS) + "ms timeout");
  }
  if (!text) throw new Error("Empty response");
  let resp;
  try { resp = JSON.parse(text); }
  catch { throw new Error("Non-JSON: " + text.slice(0, 500)); }
  if (resp.error) throw new Error("JSON-RPC error: " + JSON.stringify(resp.error));
  const result = resp.result || {};
  const out = (result.content || [])
    .filter(function (c) { return c.type === "text"; })
    .map(function (c) { return c.text; })
    .join("\n");
  return {
    text: out,
    isError: Boolean(result.isError),
    structuredContent: result.structuredContent,
    creditsCharged: result._meta && result._meta.creditsCharged,
  };
}

function controller_signal_aborted(c) {
  return c && c.signal && c.signal.aborted;
}

async function main() {
  console.log("MCP base: " + MCP_BASE_URL);
  console.log("Timeout:  " + MCP_TIMEOUT_MS + "ms per call / " + MCP_AUDIT_TIMEOUT_MS + "ms audit total");
  console.log("Project:  " + DEFAULT_PROJECT_ID);
  console.log("");

  // MCP initialize (no state side effect)
  await rpc({
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "mcp-stateful-test", version: "0.0.1" },
    },
  });
  await rpc({ method: "notifications/initialized" });

  let trackerId = null;
  let auditId = null;

  // ===== Rank tracker lifecycle =====
  console.log("--- rank tracker ---");

  // 1. create_rank_tracker (writes to DB; no DataForSEO call)
  try {
    const r = await callTool(2, "create_rank_tracker", {
      projectId: DEFAULT_PROJECT_ID,
      domain: "example.com",
      devices: "mobile",
      scheduleInterval: "manual",
      serpDepth: 40,
    });
    record("create_rank_tracker", !r.isError, r.text.replace(/\n/g, " | ").slice(0, 200));
    if (r.structuredContent && r.structuredContent.id) trackerId = r.structuredContent.id;
    else if (r.structuredContent && r.structuredContent.trackerId) trackerId = r.structuredContent.trackerId;
  } catch (err) {
    record("create_rank_tracker", false, err.message);
  }

  // Reuse an existing tracker if create failed (e.g. already exists).
  if (!trackerId) {
    try {
      const list = await callTool(20, "get_rank_tracker", { projectId: DEFAULT_PROJECT_ID });
      const projects = list.structuredContent && (list.structuredContent.trackers || list.structuredContent.configs);
      if (Array.isArray(projects) && projects.length > 0) {
        trackerId = projects[0].id || projects[0].trackerId;
        record("create_rank_tracker (reused)", true, "reusing existing tracker " + trackerId);
      }
    } catch {}
  }

  // 2. get_rank_tracker (no trackerId -> list)
  try {
    const r = await callTool(3, "get_rank_tracker", { projectId: DEFAULT_PROJECT_ID });
    record("get_rank_tracker (list)", !r.isError, r.text.replace(/\n/g, " | ").slice(0, 200));
  } catch (err) {
    record("get_rank_tracker (list)", false, err.message);
  }

  // 3. add_rank_tracking_keywords
  if (trackerId) {
    try {
      const r = await callTool(4, "add_rank_tracking_keywords", {
        projectId: DEFAULT_PROJECT_ID,
        trackerId: trackerId,
        keywords: ["seo tools", "keyword research", "rank tracker"],
      });
      record("add_rank_tracking_keywords", !r.isError, r.text.replace(/\n/g, " | ").slice(0, 200));
    } catch (err) {
      record("add_rank_tracking_keywords", false, err.message);
    }
  } else {
    record("add_rank_tracking_keywords", false, "no trackerId from create step");
  }

  // 4. get_rank_tracker (with trackerId)
  if (trackerId) {
    try {
      const r = await callTool(5, "get_rank_tracker", { projectId: DEFAULT_PROJECT_ID, trackerId: trackerId });
      record("get_rank_tracker (detail)", !r.isError, r.text.replace(/\n/g, " | ").slice(0, 200));
    } catch (err) {
      record("get_rank_tracker (detail)", false, err.message);
    }
  }

  // 5. estimate_rank_tracker_cost (purely local; no DataForSEO call)
  if (trackerId) {
    try {
      const r = await callTool(6, "estimate_rank_tracker_cost", {
        projectId: DEFAULT_PROJECT_ID,
        trackerId: trackerId,
        additionalKeywordCount: 5,
      });
      record("estimate_rank_tracker_cost", !r.isError, r.text.replace(/\n/g, " | ").slice(0, 200));
    } catch (err) {
      record("estimate_rank_tracker_cost", false, err.message);
    }
  }

  // 6. run_rank_tracker (queues a Workflow; billable via SERP checks)
  if (trackerId) {
    if (process.env.MCP_SKIP_BILLABLE === "1") {
      record("run_rank_tracker (skipped)", true, "MCP_SKIP_BILLABLE=1");
    } else {
      try {
        const r = await callTool(7, "run_rank_tracker", { projectId: DEFAULT_PROJECT_ID, trackerId: trackerId, maxCostCredits: 100 });
        const tail = r.creditsCharged != null ? "  [credits=" + r.creditsCharged + "]" : "";
        record("run_rank_tracker", !r.isError, r.text.replace(/\n/g, " | ").slice(0, 200) + tail);
      } catch (err) {
        record("run_rank_tracker", false, err.message);
      }
    }
  }

  // ===== Site audit lifecycle =====
  if (process.env.MCP_SKIP_AUDIT === "1") {
    console.log("--- site audit --- (skipped)");
    record("run_site_audit (skipped)", true, "MCP_SKIP_AUDIT=1");
    record("get_audit_status (skipped)", true, "MCP_SKIP_AUDIT=1");
    record("get_audit_issues (skipped)", true, "MCP_SKIP_AUDIT=1");
    record("get_audit_pages (skipped)", true, "MCP_SKIP_AUDIT=1");
  } else {
    console.log("--- site audit ---");

    // 7. run_site_audit
    try {
      const r = await callTool(8, "run_site_audit", {
        projectId: DEFAULT_PROJECT_ID,
        url: "https://example.com/",
        maxPages: 10,
      });
      record("run_site_audit", !r.isError, r.text.replace(/\n/g, " | ").slice(0, 200));
      if (r.structuredContent && r.structuredContent.auditId) auditId = r.structuredContent.auditId;
      else if (r.structuredContent && r.structuredContent.id) auditId = r.structuredContent.id;
    } catch (err) {
      record("run_site_audit", false, err.message);
    }

    // 8. get_audit_status - poll until completed or timeout
    if (auditId) {
      const deadline = Date.now() + MCP_AUDIT_TIMEOUT_MS;
      let poll = 0;
      let completed = false;
      while (Date.now() < deadline) {
        poll++;
        try {
          const r = await callTool(9, "get_audit_status", { projectId: DEFAULT_PROJECT_ID, auditId: auditId });
          const statusObj = r.structuredContent && r.structuredContent.status;
          const status = typeof statusObj === "string" ? statusObj : (statusObj && statusObj.status);
          const tail = "  poll #" + poll + ", status=" + (status || "?");
          if (status === "completed" || status === "failed" || status === "partial") {
            record("get_audit_status", true, r.text.replace(/\n/g, " | ").slice(0, 200) + tail);
            completed = true;
            break;
          }
          await new Promise(function (resolve) { setTimeout(resolve, 5000); });
        } catch (err) {
          record("get_audit_status", false, "poll #" + poll + ": " + err.message);
          break;
        }
      }
      if (!completed) {
        record("get_audit_status", false, "timed out after " + MCP_AUDIT_TIMEOUT_MS + "ms");
      }
    }

    // 9. get_audit_issues
    if (auditId) {
      try {
        const r = await callTool(10, "get_audit_issues", { projectId: DEFAULT_PROJECT_ID, auditId: auditId });
        record("get_audit_issues", !r.isError, r.text.replace(/\n/g, " | ").slice(0, 240));
      } catch (err) {
        record("get_audit_issues", false, err.message);
      }
    }

    // 10. get_audit_pages
    if (auditId) {
      try {
        const r = await callTool(11, "get_audit_pages", { projectId: DEFAULT_PROJECT_ID, auditId: auditId });
        record("get_audit_pages", !r.isError, r.text.replace(/\n/g, " | ").slice(0, 240));
      } catch (err) {
        record("get_audit_pages", false, err.message);
      }
    }
  }

  // Summary
  console.log("");
  const passed = results.filter(function (r) { return r.ok; }).length;
  console.log("Result: " + passed + "/" + results.length + " passed");
  if (passed < results.length) process.exitCode = 1;
}

main().catch(function (err) {
  console.error("fatal:", err);
  process.exit(2);
});
