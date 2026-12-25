import { existsSync, lstatSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import {
  generateSidecarFromDb,
  archiveNode,
  backfillEmbeddings,
  dbPathFor,
  deleteGitSidecars,
  deleteNode,
  describeDbFailure,
  dbFingerprint,
  exportGraph,
  getActiveCwd,
  getOpenWorkspaceDb,
  importGraph,
  insertNode,
  listNodes,
  listOpenWorkspaces,
  mergeNodes,
  openWorkspaceDb,
  openWorkspaceDbReadOnly,
  planImportGraph,
  updateNode,
} from "./store.js";
import { embeddingPublicStatus } from "./embed.js";
import { databaseDimension } from "./database-dimensions.js";
import { assertWorkspaceUpgradeIdle, needsWorkspaceKernelMarker, verifyPreparedLibrary } from "./upgrade-state.js";
import { chipsEnabledOf, configPanelOpenOf, gitSidecarEnabledOf, listedWorkspaces, pluginLocaleOf, recallModeOf, toolRecoveryOf, turnBudgetOf, writeUiSettings } from "./settings.js";
import { pendingSummary } from "./extract.js";
import { reviewPending, reviewPendingBatch } from "./pending-review.js";
import { adoptSidecarFile, sidecarConflictPreview } from "./sidecar.js";
import { noteHostBaseUrl, publishHostDiscovery } from "./host-discovery.js";
import { archiveHandoff, handoffReviewSummary, reviewHandoff } from "./handoff.js";
import { assertHandoffLocation } from "./handoff-state.js";
import { EVIDENCE_PAGE_SIZE, evidenceDocuments,getEvidenceDocument,saveEvidenceDocument,attachDocumentEvidence,reviewDocumentEvidence,
  documentEvidenceStatus,searchEvidenceFragments,searchEvidenceSources,groupDocumentEvidenceLinks,
  previewEvidenceDirectory,importEvidenceDirectory } from './document-evidence.js';
import { assertTaskCheckpointStorage, listTaskCheckpoints, previewTaskChanges, resumeTask, saveTaskCheckpoint } from './task-changes.js';
import { checkRevisionIntegrity } from "./integrity.js";
import { correctionSessions, turnSessions } from "./turn-ledger.js";
import { discoverExternalFiles, exportMarkdown, importExternal } from "./markdown.js";
import { checkNpmUpdate, installedVersion } from "./update.js";
import { sanitizeForWrite, writeGateMessage } from "./hygiene.js";
import { CHANGE_LABELS, CHANGE_REASONS, noteChanges, readChanges } from "./change-log.js";
import { applyPinsUpdate, addChipsFromText, batchChipAction, listChips, readSessionPins } from "./pins.js";
import {
  historyOf,
  nodeDetail,
  REVISION_CODES,
  revisionMessage,
  revokeSupersession,
  supersede,
  withWorkspaceQueue,
} from "./revisions.js";
import {
  confirmProposal,
  finalizeConfirmed,
  listSupersedeProposals,
  rejectSupersede,
  supersedeBlockedByProposal,
} from "./supersede-review.js";
import { provenanceOf } from "./provenance.js";
import { getTrace, listTraces, listTracesForCwd } from "./recall-trace.js";
import { recallPreview } from "./recall-preview.js";
import { sidecarHealth } from "./sidecar.js";
import { withWorkspaceLock } from "./workspace-lock.js";
import { createReadApi } from "./read-api.js";
import { configureEmbedding } from "./embed.js";

export { readUiSettings, writeUiSettings } from "./settings.js";
const DOCUMENT_DIRECTORY_API = '/api/dsh-trivium/document-evidence/directory';
const DOCUMENT_SOURCE_SEARCH_API = '/api/dsh-trivium/document-evidence/search-sources';
const TASK_CHANGES_API = '/api/dsh-trivium/task-changes';
const TASK_RESUME_API = '/api/dsh-trivium/task-resume';

function isLoopback(req) {
  const ra = req.socket && req.socket.remoteAddress;
  return ra === "127.0.0.1" || ra === "::1" || ra === "::ffff:127.0.0.1";
}

function isAllowedOrigin(req) {
  const origin = req.headers?.origin;
  if (!origin) return true;
  try {
    const u = new URL(origin);
    const h = u.hostname;
    return h === "127.0.0.1" || h === "localhost" || h === "::1";
  } catch {
    return false;
  }
}

function isKnownCwd(cwd) {
  if (!cwd) return false;
  const r = resolve(cwd);
  if (listOpenWorkspaces().some((c) => resolve(c.cwd) === r)) return true;
  if (listedWorkspaces().some((c) => resolve(c) === r)) return true;
  return false;
}

/**
 * Every workspace the host knows, not just the ones this process has opened.
 * Only the selected closed library has a count from the read-only probe.
 */
function knownWorkspaces(selectedCwd, selectedCount) {
  const open = listOpenWorkspaces();
  const seen = new Set(open.map((w) => resolve(w.cwd)));
  const out = open.map((w) => ({ cwd: w.cwd, path: w.path, nodeCount: w.nodeCount, open: true }));
  for (const cwd of listedWorkspaces()) {
    const key = resolve(cwd);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ cwd, path: dbPathFor(cwd), nodeCount: key === selectedCwd ? selectedCount : null, open: false });
  }
  return out;
}

function unavailableDbHealth(error) {
  const detail = String(error?.message || error).slice(0, 400);
  if (error?.code === "TDB_MIGRATION_REQUIRED") return { state: "migrationRequired", code: error.code, detail };
  if (error?.code === "TDB_UNSUPPORTED_DATABASE_VERSION") return { state: "newerFormat", code: error.code, detail };
  if (error?.code === "WORKSPACE_RELOCATION_REQUIRED") return { state: "relocationRequired", code: error.code, detail };
  if (error?.code === "WORKSPACE_RELOCATION_PENDING") return { state: "relocationPending", code: error.code, detail };
  if (error?.code === "WORKSPACE_UPGRADE_PREPARE_REQUIRED") return { state: "prepareRequired", code: error.code, detail };
  if (["WORKSPACE_UPGRADE_IN_PROGRESS", "WORKSPACE_UPGRADE_UNREADABLE", "UPGRADE_DATA_CHANGED"].includes(error?.code))
    return { state: "upgradePending", code: error.code, detail };
  if (describeDbFailure(error)) return { state: "locked", code: "DB_LOCKED", detail };
  if (["TDB_CORRUPTED_FILE", "UPGRADE_INVALID_HEADER"].includes(error?.code) || /corrupted file|文件损坏/i.test(detail)) {
    return { state: "corrupt", code: "DB_CORRUPTED", detail };
  }
  return { state: "unavailable", code: "DB_UNAVAILABLE", detail };
}

// Polling status must not select a workspace, initialize files, synchronize
// sidecars, or keep a native handle alive. A readable pre-upgrade library can
// supply counts while the panel still blocks its normal writable open.
async function inspectWorkspace(cwd, read) {
  const upgrade = assertWorkspaceUpgradeIdle(cwd);
  assertHandoffLocation(cwd);
  const live = getOpenWorkspaceDb(cwd);
  let dbHealth = { state: "ready" };
  if (live) return { dbHealth, ...read(live) };
  try {
    if (needsWorkspaceKernelMarker(cwd, upgrade) && upgrade) {
      await verifyPreparedLibrary(cwd, upgrade);
      assertWorkspaceUpgradeIdle(cwd);
      const opened = getOpenWorkspaceDb(cwd);
      if (opened) return { dbHealth, ...read(opened) };
    }
  } catch (error) {
    if (!["WORKSPACE_UPGRADE_PREPARE_REQUIRED", "UPGRADE_DATA_CHANGED"].includes(error.code)) throw error;
    dbHealth = unavailableDbHealth(error);
  }
  const file = dbPathFor(cwd);
  if (!existsSync(file)) {
    if (statSync(cwd, { throwIfNoEntry: false })?.isDirectory()) return { dbHealth: { state: "uninitialized" } };
    return { dbHealth: { state: "missing", code: "DB_MISSING", detail: "Workspace or library is missing." } };
  }
  if (!lstatSync(file + ".lock", { throwIfNoEntry: false })?.isFile()) {
    return { dbHealth: { state: "missingLock", code: "DB_LOCK_FILE_MISSING", detail: "The database coordination file is missing or invalid." } };
  }
  const db = openWorkspaceDbReadOnly(cwd);
  try { return { dbHealth, ...read(db) }; }
  finally { db.close(); }
}

function documentPageCursor(params, name) {
  const raw = params.get(name);
  if (raw === null) return 0;
  const id = Number(raw);
  if (!/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(id)) {
    throw Object.assign(new Error("Invalid evidence page cursor."), {status: 400, code: "DOCUMENT_PAGE_INVALID"});
  }
  return id;
}

function addCitationMembership(page) {
  page.citationGroups = groupDocumentEvidenceLinks(page.links || []).map(group => ({
    key: group.identity === null ? 'link:' + group.links[0].evidenceId : createHash('sha256').update(group.identity).digest('hex'),
    evidenceIds: group.links.map(link => link.evidenceId),
  }));
  return page;
}

function readEvidencePage(db, params) {
  const sourceId = params.get("sourceId") ?? undefined;
  const factId = params.has("factId") ? Number(params.get("factId")) : undefined;
  const sourcesOnly = params.get('sourcesOnly') === '1';
  const documentAfter = documentPageCursor(params, "documentAfter");
  const evidenceAfter = documentPageCursor(params, "evidenceAfter");
  if (documentAfter && (evidenceAfter || sourceId !== undefined || factId !== undefined)) {
    throw Object.assign(new Error("A source-list cursor is for the unfiltered source list."), {status: 400, code: "DOCUMENT_PAGE_INVALID"});
  }
  const page = {ok: true};
  if (sourcesOnly && (sourceId !== undefined || factId !== undefined || evidenceAfter)) {
    throw Object.assign(new Error('The source picker lists unfiltered sources only.'), {status:400,code:'DOCUMENT_PAGE_INVALID'});
  }
  if (!documentAfter && !sourcesOnly) {
    Object.assign(page, documentEvidenceStatus(db, {factId, sourceId, afterId: evidenceAfter, limit: EVIDENCE_PAGE_SIZE}));
    if (params.get('groupCitations') === '1') addCitationMembership(page);
  }
  if (!evidenceAfter) {
    const documents = sourceId !== undefined
      ? evidenceDocuments(db, {sourceId, limit: 1})
      : factId === undefined ? evidenceDocuments(db, {afterId: documentAfter, limit: EVIDENCE_PAGE_SIZE + 1}) : [];
    page.documents = documents.slice(0, EVIDENCE_PAGE_SIZE);
    page.nextDocumentAfter = documents.length > EVIDENCE_PAGE_SIZE ? Number(page.documents.at(-1).documentId) : null;
    page.document = sourceId !== undefined && documents.length ? getEvidenceDocument(db, documents[0].documentId) : null;
  }
  return page;
}

function sendText(res, status, body, contentType) {
  const data = Buffer.from(String(body || ""), "utf8");
  res.writeHead(status, {
    "content-type": contentType || "text/plain; charset=utf-8",
    "cache-control": "no-store",
    "content-length": String(data.length),
  });
  res.end(data);
}

function sendJson(res, status, body, maxBytes = Infinity) {
  const data = Buffer.from(JSON.stringify(body), "utf8");
  if (data.length > maxBytes) {
    throw Object.assign(new Error("The query response exceeds its byte budget."), {
      status: 413, code: "READ_QUERY_RESPONSE_TOO_LARGE",
    });
  }
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "content-length": String(data.length),
  });
  res.end(data);
}

function readBody(req, maxBytes = Infinity) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let bytes = 0;
    req.on("data", (c) => {
      bytes += c.length;
      if (bytes > maxBytes) { reject(Object.assign(new Error('Request body is too large.'), {status:413,code:'PENDING_REVIEW_BODY_LIMIT'})); return; }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function requestWorkspace(url) {
  const paramCwd = url.searchParams.get("cwd");
  return paramCwd ? (isKnownCwd(paramCwd) ? paramCwd : "") : getActiveCwd();
}

function requireWorkspaceDirectory(cwd) {
  if (!statSync(cwd, { throwIfNoEntry: false })?.isDirectory())
    throw Object.assign(new Error("The selected workspace no longer exists. Check its location."), { status: 409, code: "DB_MISSING" });
}

async function dbForRequest(url) {
  const cwd = requestWorkspace(url);
  if (!cwd) return { cwd: null, db: null };
  requireWorkspaceDirectory(cwd);
  return { cwd, db: await openWorkspaceDb(cwd) };
}

export function registerMemoryApi(ctx, { liveOptions, status }) {
  const handleReadApi = createReadApi(sendJson, { prepareEntitySearch: () => configureEmbedding(liveOptions()) });
  const dispose = ctx.webServer.register({
    kind: "prefix",
    path: "/api/dsh-trivium",
    handler: async (req, res) => {
      if (!isLoopback(req)) {
        res.writeHead(403);
        res.end("forbidden");
        return;
      }
      if (typeof req.headers?.host === "string" && req.headers.host.trim()) {
        try {
          const observed = noteHostBaseUrl(`http://${req.headers.host.trim()}`);
          if (observed) {
            for (const ws of listOpenWorkspaces()) publishHostDiscovery(ws.cwd, { baseUrl: observed });
          }
        } catch {
          // Ignore unusual Host headers; loopback check above already enforced transport locality.
        }
      }
      const m = req.method || "GET";
      if (m !== "GET" && m !== "HEAD" && !isAllowedOrigin(req)) {
        res.writeHead(403);
        res.end("forbidden origin");
        return;
      }
      try {
        // Import must acquire the same lock as extraction before opening the
        // engine. A competing process may already hold the native writer even
        // after its operation lock is released; the catch below reports that
        // separate condition as DB_LOCKED.
        const url = new URL(req.url || "/", "http://127.0.0.1");
        const pathname = url.pathname.replace(/\/$/, "") || "/";
        if (await handleReadApi(req, res, url)) return;
        /*
         * F87-02: the workspace lock used to cover the three import routes only.
         * Every write below takes the same lock, so a second process either waits
         * behind the engine or gets an explicit 409 — it does not write over a
         * locked workspace while the panel reports success.
         */
        const lockedWrite = m === "POST" && (
          ["/api/dsh-trivium/import", "/api/dsh-trivium/import-external"].includes(pathname)
          || /^\/api\/dsh-trivium\/nodes\/\d+\/supersede$/.test(pathname)
          || /^\/api\/dsh-trivium\/nodes\/\d+\/supersession\/revoke$/.test(pathname)
          || /^\/api\/dsh-trivium\/supersede-proposals\/\d+\/(confirm|reject)$/.test(pathname)
          /*
           * The remaining interactive fact edits (rename/retune, merge, archive,
           * delete) mutate the same store and used to bypass the lock: the panel
           * could report a successful edit while another process was mid-write.
           * Long admin jobs (map backfill/cut, embed backfill) deliberately stay
           * outside — they rewrite large parts of the library and holding the
           * interactive lock for minutes would stall extraction.
           */
          || /^\/api\/dsh-trivium\/nodes\/\d+$/.test(pathname)
          || /^\/api\/dsh-trivium\/nodes\/\d+\/(merge|archive|delete)$/.test(pathname)
          || ["/api/dsh-trivium/nodes", "/api/dsh-trivium/chips", "/api/dsh-trivium/chips/batch", "/api/dsh-trivium/pending/review", "/api/dsh-trivium/pending/review-batch", "/api/dsh-trivium/sidecar/adopt", "/api/dsh-trivium/document-evidence", DOCUMENT_DIRECTORY_API].includes(pathname)
        );
        if (lockedWrite) {
          const cwd = requestWorkspace(url);
          if (cwd) {
            requireWorkspaceDirectory(cwd);
            const result = await withWorkspaceLock(cwd, () => handle(req, res, { liveOptions, status }));
            if (result.locked) sendJson(res, 409, { ok: false, code: result.code || "WORKSPACE_WRITE_BUSY",
              message: result.code ? result.message : "工作区正在写入，请稍后重试。" });
            return;
          }
        }
        await handle(req, res, { liveOptions, status });
      } catch (err) {
        if (["TDB_MIGRATION_REQUIRED", "WORKSPACE_UPGRADE_PREPARE_REQUIRED", "WORKSPACE_UPGRADE_IN_PROGRESS", "WORKSPACE_UPGRADE_UNREADABLE",
          "WORKSPACE_RELOCATION_REQUIRED", "WORKSPACE_RELOCATION_PENDING", "DB_MISSING", "DOCUMENT_NODE_PROTECTED"].includes(err?.code)) {
          sendJson(res, 409, { ok: false, code: err.code, message: err.message });
          return;
        }
        const lock = describeDbFailure(err);
        if (lock) {
          sendJson(res, lock.status, {
            ok: false,
            code: lock.code,
            message: lock.message,
            detail: lock.detail,
          });
          return;
        }
        sendJson(res, 500, { ok: false, message: String(err.message || err) });
      }
    },
  });
  return dispose;
}

async function handle(req, res, { liveOptions, status }) {
  const url = new URL(req.url || "/", "http://127.0.0.1");
  const path = url.pathname.replace(/\/$/, "") || "/";
  const method = req.method || "GET";

  if (path === "/api/dsh-trivium/status" && method === "GET") {
    const opts = liveOptions();
    const cwd = requestWorkspace(url);
    const dbPath = cwd ? dbPathFor(cwd) : "";
    let inspection = { dbHealth: { state: "unselected" } };
    if (cwd) {
      try {
        inspection = await inspectWorkspace(cwd, db => ({
          nodeCount: db.nodeCount(),
          databaseDimensions: databaseDimension(db),
          proposalCount: listSupersedeProposals(db, { cwd }).length,
        }));
      } catch (error) {
        inspection = { dbHealth: unavailableDbHealth(error) };
      }
    }
    const { dbHealth, nodeCount = dbHealth.code ? null : 0, databaseDimensions = null, proposalCount = 0 } = inspection;
    let pendingReviewCount = 0;
    if (cwd) {
      try {
        const ps = pendingSummary(cwd);
        pendingReviewCount = (ps.windows || []).reduce(
          (sum, win) => sum + (Array.isArray(win.unverified) ? win.unverified.length : 0),
          0,
        );
      } catch {
        pendingReviewCount = 0;
      }
    }
    const mode = recallModeOf(opts);
    const diagnostic = status.byWorkspace instanceof Map
      ? status.byWorkspace.get(cwd ? resolve(cwd) : "") || {}
      : status;
    sendJson(res, 200, {
      ok: true,
      cwd: cwd || "",
      dbPath,
      dbExists: dbPath ? existsSync(dbPath) : false,
      nodeCount,
      proposalCount,
      pendingReviewCount,
      databaseDimensions,
      dbHealth,
      diagnosticsScope: "workspace",
      lastInjectTokens: diagnostic.lastInjectTokens || 0,
      lastInjectAt: diagnostic.lastInjectAt || null,
      // B3: what the last map refresh did (full / diff / skip) and why. The
      // counts are session-local, like every other diagnostic here.
      lastMapInjection: diagnostic.lastMapInjection || null,
      mapInjections: diagnostic.mapInjections || null,
      lastExtract: diagnostic.lastExtract || null,
    // What the last window screened out (audit F2, second round): in-memory, three rows.
    lastScreen: diagnostic.lastScreen || null,
      // Turns that finished without any text. Process-local, like recovery: it
      // is only meaningful for a host that is still running (review R-06).
      emptyAnswer: diagnostic.emptyAnswer || null,
      // Process-local state only. Null means this process has not observed a
      // replay; it must not be interpreted as a successful recovery.
      recovery: diagnostic.recovery || null,
      // B5: the last stuck condition this session recorded, and the last one it
      // cleared. `stuck.open` lists every kind still open (seeded from the log
      // on start), so a reader never has to infer it from the change log.
      stuck: diagnostic.stuck || null,
      recovered: diagnostic.recovered || null,
      audit: { incomplete: !!diagnostic.lastAuditError, lastErrorAt: diagnostic.lastAuditError?.at || null, scope: "process" },
      pendingPersistence: { incomplete: !!diagnostic.lastPendingError, lastErrorAt: diagnostic.lastPendingError?.at || null, scope: "process" },
      // Estimates, not model tokens: the UI must label them as such.
      mapTokenBudget: opts.mapTokenBudget || 400,
      turnTokenBudget: turnBudgetOf(opts),
      lastContextPlan: diagnostic.lastContextPlan
        ? {
            at: diagnostic.lastContextPlan.at,
            tokens: diagnostic.lastContextPlan.tokens,
            budget: diagnostic.lastContextPlan.budget,
            records: diagnostic.lastContextPlan.records,
            deferred: diagnostic.lastContextPlan.deferred,
          }
        : null,
      preStep: diagnostic.preStep || null,
      lastTrace: diagnostic.lastTrace
        ? { traceId: diagnostic.lastTrace.traceId, at: diagnostic.lastTrace.at, tokens: diagnostic.lastTrace.tokens }
        : null,
      version: installedVersion(),
      recallMode: mode,
      autoRecall: mode === "auto",
      extractEnabled: opts.extractEnabled !== false,
      toolRecovery: toolRecoveryOf(opts),
      chipsEnabled: chipsEnabledOf(opts),
      gitSidecarEnabled: gitSidecarEnabledOf(opts),
      pluginLocale: pluginLocaleOf(opts),
      configPanelOpen: configPanelOpenOf(opts),
      writeApproval: !!opts.writeApproval,
      workspaces: knownWorkspaces(cwd && resolve(cwd), nodeCount),
      // The graph is authoritative; the JSONL file is derived. Report its state
      // instead of pretending the two files are one atomic unit.
      derived: { sidecar: sidecarHealth(cwd || "") },
      ...embeddingPublicStatus(),
    });
    return;
  }

  if (path === "/api/dsh-trivium/corrections" && method === "GET") {
    const opts = liveOptions();
    const paramCwd = url.searchParams.get("cwd");
    const cwd = paramCwd || getActiveCwd();
    if (paramCwd && !isKnownCwd(cwd)) {
      sendJson(res, 400, { ok: false, message: "unknown workspace" });
      return;
    }
    sendJson(res, 200, {
      ok: true,
      cwd: cwd || "",
      sessions: correctionSessions(cwd || "", { injectionEnabled: chipsEnabledOf(opts) || recallModeOf(opts) !== "off" }),
    });
    return;
  }

  if (path === "/api/dsh-trivium/changes" && method === "GET") {
    const paramCwd = url.searchParams.get("cwd");
    const cwd = paramCwd || getActiveCwd() || "";
    if (paramCwd && !isKnownCwd(cwd)) {
      sendJson(res, 400, { ok: false, message: "unknown workspace" });
      return;
    }
    const limit = Number(url.searchParams.get("limit") || 50);
    // Bounded, redacted, and one workspace at a time: the log never leaks across
    // workspaces and never travels into model context.
    const data = cwd ? readChanges(cwd, { limit }) : { ok: true, entries: [], trimmed: 0, total: 0 };
    if (!data.ok) {
      // Do not present an unreadable log as an empty history, and do not expose
      // operating-system paths from the underlying filesystem exception.
      sendJson(res, 500, { ok: false, message: "change log unavailable" });
      return;
    }
    sendJson(res, 200, {
      ok: true,
      cwd,
      limit: data.limit || limit,
      trimmed: data.trimmed || 0,
      total: data.total || 0,
      incomplete: data.incomplete === true,
      entries: data.entries || [],
      labels: CHANGE_LABELS,
    });
    return;
  }

  if (path === "/api/dsh-trivium/turn" && method === "GET") {
    const opts = liveOptions();
    const paramCwd = url.searchParams.get("cwd");
    const cwd = paramCwd || getActiveCwd() || "";
    if (paramCwd && !isKnownCwd(cwd)) {
      sendJson(res, 400, { ok: false, message: "unknown workspace" });
      return;
    }
    const diagnostic = status.byWorkspace instanceof Map
      ? status.byWorkspace.get(cwd ? resolve(cwd) : "") || {}
      : status;
    sendJson(res, 200, {
      ok: true,
      cwd,
      // Estimates, not model tokens; the panel has to label them as such.
      budget: turnBudgetOf(opts),
      mapTokenBudget: opts.mapTokenBudget || 400,
      sessions: turnSessions(cwd),
      plan: diagnostic.lastContextPlan || null,
      preStep: diagnostic.preStep || null,
      // Nothing is written to disk: a restart legitimately returns no sessions.
      retained: "process",
    });
    return;
  }

  if ((path === TASK_CHANGES_API && ['GET', 'POST'].includes(method)) || (path === TASK_RESUME_API && method === 'POST')) {
    const cwd = url.searchParams.get('cwd');
    if (!cwd || !isKnownCwd(cwd)) { sendJson(res, 400, {ok:false,code:'WORKSPACE_REQUIRED',message:'Choose an explicit known workspace.'}); return; }
    try {
      const db = getOpenWorkspaceDb(cwd);
      if (!db) { sendJson(res, 409, {ok:false,code:'WORKSPACE_NOT_OPEN',message:'Open the selected workspace first.'}); return; }
      const isCurrent = () => getOpenWorkspaceDb(cwd) === db;
      let result;
      if (method === 'GET') {
        const entityId = url.searchParams.get('entityId') || '';
        if (!url.searchParams.has('entityId')) result = listTaskCheckpoints(cwd);
        else {
          if (!/^[1-9]\d*$/.test(entityId)) { sendJson(res, 400, {ok:false,code:'TASK_CHANGES_INVALID',message:'Choose a positive entity ID.'}); return; }
          result = await previewTaskChanges(cwd, db, Number(entityId), { isCurrent });
        }
      } else {
        let body;
        try { body = JSON.parse(await readBody(req, path === TASK_RESUME_API ? 32768 : 4096)); }
        catch (error) { if (error.status) throw error; throw Object.assign(new Error('Invalid JSON.'),{status:400,code:'TASK_CHANGES_INVALID'}); }
        if (path === TASK_RESUME_API) {
          const resume = await resumeTask(cwd, db, body, { isCurrent });
          sendJson(res, 200, { ...resume, cwd }, 1024 * 1024);
          return;
        }
        assertTaskCheckpointStorage(cwd); // Check the directory before obtaining the write lock in it.
        const locked = await withWorkspaceLock(cwd, () => saveTaskCheckpoint(cwd, db, body, { isCurrent }));
        if (locked.locked) {
          sendJson(res, 409, {ok:false,code:locked.code || 'WORKSPACE_WRITE_BUSY',message:locked.message || 'The workspace is busy. Try again.'});
          return;
        }
        result = locked.value;
      }
      sendJson(res, 200, {...result, cwd}, 512 * 1024);
    } catch (error) {
      if (!error.status) throw error;
      sendJson(res, error.status, {ok:false,code:error.code,message:error.message,
        ...(error.choices ? {choices:error.choices,choiceCount:error.choiceCount} : {})});
    }
    return;
  }

  if (path === DOCUMENT_SOURCE_SEARCH_API && method === 'POST') {
    const cwd = url.searchParams.get('cwd');
    if (!cwd || !isKnownCwd(cwd)) { sendJson(res, 400, {ok:false,code:'WORKSPACE_REQUIRED',message:'Choose an explicit known workspace.'}); return; }
    try {
      let body;
      try { body = JSON.parse(await readBody(req, 16384)); }
      catch (error) { if (error.status) throw error; throw Object.assign(new Error('Invalid JSON.'),{status:400,code:'DOCUMENT_INVALID'}); }
      const db = getOpenWorkspaceDb(cwd);
      if (!db) { sendJson(res, 409, {ok:false,code:'WORKSPACE_NOT_OPEN',message:'Open the selected workspace first.'}); return; }
      sendJson(res, 200, {cwd, ...searchEvidenceSources(db, body)}, 128 * 1024);
    } catch (error) { if (!error.status) throw error; sendJson(res, error.status, {ok:false,code:error.code,message:error.message}); }
    return;
  }

  if(path===DOCUMENT_DIRECTORY_API&&['GET','POST'].includes(method)) {
    const cwd=url.searchParams.get('cwd');
    if(!cwd||!isKnownCwd(cwd)){sendJson(res,400,{ok:false,code:'WORKSPACE_REQUIRED',message:'Choose an explicit known workspace.'});return;}
    try {
      let request={dir:url.searchParams.get('dir')};
      if(method==='POST') {
        try{request=JSON.parse(await readBody(req,8192));}
        catch(error){if(error.status)throw error;request=null;}
        if(!request||Array.isArray(request)||typeof request!=='object'||Object.keys(request).some(key=>!['dir','previewId'].includes(key))
          ||typeof request.previewId!=='string'||!/^[a-f0-9]{64}$/.test(request.previewId)) {
          sendJson(res,400,{ok:false,code:'DOCUMENT_DIRECTORY_PREVIEW_REQUIRED',message:'Preview this directory before confirming the import.'});return;
        }
      }
      const db=getOpenWorkspaceDb(cwd);
      if(!db){sendJson(res,409,{ok:false,code:'WORKSPACE_NOT_OPEN',message:'Open the workspace before importing documents.'});return;}
      const options={...request,workspace:cwd};
      const result=method==='GET'?previewEvidenceDirectory(db,options):importEvidenceDirectory(db,options);
      sendJson(res,200,{cwd,...result},1024*1024);
    }catch(error){if(!error.status)throw error;sendJson(res,error.status,{ok:false,code:error.code,message:error.message});}
    return;
  }

  if(path==='/api/dsh-trivium/document-evidence'&&['GET','POST'].includes(method)) {
    const cwd=url.searchParams.get('cwd');
    if(!cwd||!isKnownCwd(cwd)){sendJson(res,400,{ok:false,code:'WORKSPACE_REQUIRED',message:'Choose an explicit known workspace.'});return;}
    try {
      const picker = method === 'GET' && url.searchParams.get('sourcesOnly') === '1';
      const db = picker ? getOpenWorkspaceDb(cwd) : await openWorkspaceDb(cwd);
      if (!db) { sendJson(res,409,{ok:false,code:'WORKSPACE_NOT_OPEN',message:'Open the selected workspace first.'});return; }
      if(method==='GET') {
        if(url.searchParams.has('query') && !picker) {
          const result=searchEvidenceFragments(db,{documentId:Number(url.searchParams.get('documentId')),revision:url.searchParams.get('revision'),
            query:url.searchParams.get('query'),limit:Number(url.searchParams.get('limit')??4),budgetTokens:Number(url.searchParams.get('budgetTokens')??300)});
          sendJson(res,200,{cwd,...result},64*1024);return;
        }
        sendJson(res,200,{cwd,...readEvidencePage(db,url.searchParams)},512*1024);
      } else {
        let body;try{body=JSON.parse(await readBody(req,192*1024));}catch(error){if(error.status)throw error;throw Object.assign(new Error('Invalid JSON.'),{status:400,code:'DOCUMENT_INVALID'});}
        if(!body||Array.isArray(body)||!['save','attach','resolve','reopen'].includes(body.action))throw Object.assign(new Error('Choose a document or review action.'),{status:400,code:'DOCUMENT_INVALID'});
        const {action,...request}=body;
        const result=action==='save'?saveEvidenceDocument(db,request)
          :action==='attach'?attachDocumentEvidence(db,request):reviewDocumentEvidence(db,body);
        try{
          result.review=documentEvidenceStatus(db,{limit:EVIDENCE_PAGE_SIZE,...(action==='save'?{sourceId:request.sourceId}:{factId:request.factId ?? result.factId})});
          if(url.searchParams.get('groupCitations')==='1')addCitationMembership(result.review);
        }
        catch{result.reviewUnavailable=true;result.warning='The operation was saved, but review status is unavailable. Reload before relying on old status.';}
        sendJson(res,200,{cwd,...result},512*1024);
      }
    }catch(error){if(!error.status)throw error;sendJson(res,error.status,{ok:false,code:error.code,message:error.message});}
    return;
  }

  /*
   * What is waiting to be written. A window is deferred when extraction lost the
   * lock, failed, or was interrupted; today that state is invisible, and an
   * invisible deferral is indistinguishable from a lost fact.
   */
  if (path === "/api/dsh-trivium/pending" && method === "GET") {
    const paramCwd = url.searchParams.get("cwd");
    const cwd = paramCwd || getActiveCwd() || "";
    if (paramCwd && !isKnownCwd(cwd)) {
      sendJson(res, 400, { ok: false, message: "unknown workspace" });
      return;
    }
    const reviewOffset=Number(url.searchParams.get('reviewOffset') ?? 0),reviewLimit=Number(url.searchParams.get('reviewLimit') ?? 20);
    const handoffOffset=Number(url.searchParams.get('handoffOffset') ?? 0);
    if(!Number.isSafeInteger(reviewOffset)||reviewOffset<0||!Number.isSafeInteger(reviewLimit)||reviewLimit<1||reviewLimit>50
      || !Number.isSafeInteger(handoffOffset) || handoffOffset<0) {
      sendJson(res,400,{ok:false,code:'PENDING_REVIEW_PAGE_INVALID',message:'Invalid review pagination.'});return;
    }
    let handoff;
    if (cwd) {
      try { handoff = handoffReviewSummary(cwd,handoffOffset); }
      catch { handoff = {error:'HANDOFF_UNREADABLE'}; }
    }
    const summary = pendingSummary(cwd,{reviewOffset,reviewLimit,handoff});
    /*
     * F86-02 (external review, 2026-11-06): a corrupt file used to answer
     * `{ ok: true, reason: "unreadable", windows: 0 }`. The client only treats
     * `ok === false` as a failure, so "cannot read" was rendered as "nothing is
     * waiting" — the one state that must never be silently claimed. A read
     * failure is a failure, with the parse error attached for the caller.
     */
    if (summary.reason === "unreadable") {
      sendJson(res, 500, {
        ok: false,
        cwd,
        message: "待补写状态不可读，不能当作空队列",
        ...summary,
      });
      return;
    }
    sendJson(res, 200, { ok: true, cwd, ...summary });
    return;
  }

  if (path === '/api/dsh-trivium/handoff/archive' && method === 'POST') {
    const cwd = url.searchParams.get('cwd');
    if (!cwd || !isKnownCwd(cwd)) { sendJson(res,400,{ok:false,code:'WORKSPACE_REQUIRED',message:'Choose an explicit known workspace.'}); return; }
    try {
      const request = JSON.parse(await readBody(req,1024));
      if (!request || Object.keys(request).length !== 1 || !/^[a-f0-9]{64}$/.test(request.etag || '')) {
        sendJson(res,400,{ok:false,code:'HANDOFF_ARCHIVE_INVALID',message:'Supply the archive preview etag.'});
        return;
      }
      sendJson(res,200,{cwd,...await archiveHandoff(cwd,request)});
    } catch (err) {
      if (err instanceof SyntaxError) { sendJson(res,400,{ok:false,code:'HANDOFF_ARCHIVE_INVALID',message:'Invalid JSON.'}); return; }
      if (!err.status && err.code !== 'HANDOFF_BUSY') throw err;
      sendJson(res,err.status || 409,{ok:false,code:err.code,message:err.message});
    }
    return;
  }

  if (path === '/api/dsh-trivium/pending/review' && method === 'POST') {
    const cwd = url.searchParams.get('cwd');
    if (!cwd || !isKnownCwd(cwd)) { sendJson(res,400,{ok:false,code:'WORKSPACE_REQUIRED',message:'Choose an explicit known workspace.'}); return; }
    try {
      let request;
      try { request=JSON.parse(await readBody(req,16384)); }
      catch(err) { if(err.status) throw err; throw Object.assign(new Error('Invalid JSON.'),{status:400,code:'PENDING_REVIEW_INVALID'}); }
      const db=await openWorkspaceDb(cwd);
      let result;
      if (request?.origin === 'handoff') {
        const {origin,...review} = request;
        result = await reviewHandoff(cwd,db,review);
      } else {
        result = await reviewPending(cwd,db,request);
      }
      if(result.settled && !result.replayed) {
        try {
          const audit=noteChanges(cwd,[{action:'pending-reviewed',nodeId:result.nodeId,reason:CHANGE_REASONS.sourceReviewed,preview:'',detail:result.action,
            source:result.nodeId ? db.get(result.nodeId)?.payload?.source : undefined}]);
          if(audit?.ok === false) result.warning='Memory saved, but the audit receipt could not be written.';
        } catch { result.warning='Memory saved, but the audit receipt could not be written.'; }
      }
      sendJson(res,200,{cwd,...result});
    } catch(err) {
      if(!err.status) throw err;
      sendJson(res,err.status,{ok:false,code:err.code,message:err.message});
    }
    return;
  }

  if (path === '/api/dsh-trivium/pending/review-batch' && method === 'POST') {
    const cwd = url.searchParams.get('cwd');
    if (!cwd || !isKnownCwd(cwd)) { sendJson(res,400,{ok:false,code:'WORKSPACE_REQUIRED',message:'Choose an explicit known workspace.'}); return; }
    try {
      let request;
      try { request = JSON.parse(await readBody(req, 16384)); }
      catch (err) { if (err.status) throw err; throw Object.assign(new Error('Invalid JSON.'), { status: 400, code: 'PENDING_REVIEW_INVALID' }); }
      const db = await openWorkspaceDb(cwd);
      const result = await reviewPendingBatch(cwd, db, request);
      const rows = result.results
        .filter(item => item.settled && !item.replayed)
        .map(item => ({
          action: 'pending-reviewed',
          nodeId: item.nodeId,
          reason: CHANGE_REASONS.sourceReviewed,
          preview: '',
          detail: item.action,
          source: item.nodeId ? db.get(item.nodeId)?.payload?.source : undefined,
        }));
      if (rows.length) {
        try {
          const audit = noteChanges(cwd, rows);
          if (audit?.ok === false) result.warning = 'Memory saved, but the audit receipt could not be written.';
        } catch {
          result.warning = 'Memory saved, but the audit receipt could not be written.';
        }
      }
      sendJson(res, 200, { cwd, ...result });
    } catch (err) {
      if (!err.status) throw err;
      sendJson(res, err.status, { ok: false, code: err.code, message: err.message });
    }
    return;
  }

  if (method === "GET" && ["/api/dsh-trivium/integrity", "/api/dsh-trivium/supersede-proposals"].includes(path)) {
    const cwd = requestWorkspace(url);
    if (!cwd) {
      sendJson(res, 400, { ok: false, message: "no workspace" });
      return;
    }
    const { dbHealth, report } = await inspectWorkspace(cwd, db => ({
      report: path === "/api/dsh-trivium/integrity" ? checkRevisionIntegrity(db) : { proposals: listSupersedeProposals(db, { cwd }) },
    }));
    if (!report) {
      sendJson(res, 409, { ok: false, code: dbHealth.code || "DB_MISSING", message: dbHealth.detail || "No memory library yet." });
      return;
    }
    sendJson(res, 200, { ok: true, cwd, ...report });
    return;
  }

  if (path === "/api/dsh-trivium/settings" && method === "POST") {
    const body = JSON.parse((await readBody(req)) || "{}");
    try { writeUiSettings(body); }
    catch (error) {
      if (error.code === "SETTINGS_BUSY") {
        sendJson(res, 409, { ok: false, code: error.code, message: error.message });
        return;
      }
      if (error.code !== "DB_DIMENSION_INVALID") throw error;
      sendJson(res, 400, { ok: false, code: error.code, message: error.message });
      return;
    }
    const opts = liveOptions();
    sendJson(res, 200, {
      ok: true,
      ...opts,
      recallMode: recallModeOf(opts),
      ...embeddingPublicStatus(),
      embeddingApiKey: undefined,
    });
    return;
  }

  if (path === "/api/dsh-trivium/sidecar/conflict" && method === "GET") {
    const { cwd, db } = await dbForRequest(url);
    if (!db) {
      sendJson(res, 400, { ok: false, code: "WORKSPACE_REQUIRED", message: "no workspace" });
      return;
    }
    const preview = sidecarConflictPreview(cwd, db);
    sendJson(res, preview.ok ? 200 : 409, preview);
    return;
  }

  if (path === "/api/dsh-trivium/sidecar/adopt" && method === "POST") {
    const cwd = url.searchParams.get("cwd");
    if (!cwd || !isKnownCwd(cwd)) {
      sendJson(res, 400, { ok: false, code: "WORKSPACE_REQUIRED", message: "Choose an explicit known workspace." });
      return;
    }
    try {
      let body;
      try { body = JSON.parse(await readBody(req, 4096)); }
      catch (err) { if (err.status) throw err; throw Object.assign(new Error("Invalid JSON."), { status: 400, code: "SIDECAR_HASH_REQUIRED" }); }
      const db = await openWorkspaceDb(cwd);
      const adopted = await adoptSidecarFile(cwd, db, { expectedFileHash: body?.expectedFileHash });
      sendJson(res, 200, adopted);
    } catch (err) {
      if (!err.status) throw err;
      sendJson(res, err.status, { ok: false, code: err.code, message: err.message });
    }
    return;
  }

  if (path === "/api/dsh-trivium/sidecar/generate" && method === "POST") {
    if (!gitSidecarEnabledOf(liveOptions())) {
      sendJson(res, 400, { ok: false, message: "git sidecar off" });
      return;
    }
    const { cwd, db } = await dbForRequest(url);
    if (!db) {
      sendJson(res, 400, { ok: false, message: "no workspace" });
      return;
    }
    sendJson(res, 200, generateSidecarFromDb(cwd, db));
    return;
  }

  if (path === "/api/dsh-trivium/sidecar/delete" && method === "POST") {
    if (gitSidecarEnabledOf(liveOptions())) {
      sendJson(res, 400, { ok: false, message: "turn sidecar off first" });
      return;
    }
    sendJson(res, 200, deleteGitSidecars());
    return;
  }

  if (path === "/api/dsh-trivium/export" && method === "GET") {
    const { cwd, db } = await dbForRequest(url);
    if (!db) {
      sendJson(res, 400, { ok: false, message: "no workspace" });
      return;
    }
    sendJson(res, 200, { ok: true, cwd, graph: exportGraph(db, cwd) });
    return;
  }

  if (path === "/api/dsh-trivium/export.md" && method === "GET") {
    const { cwd, db } = await dbForRequest(url);
    if (!db) {
      sendJson(res, 400, { ok: false, message: "no workspace" });
      return;
    }
    sendText(res, 200, exportMarkdown(db, { cwd }), "text/markdown; charset=utf-8");
    return;
  }

  if (path === "/api/dsh-trivium/update" && method === "GET") {
    const force = url.searchParams.get("force") === "1";
    sendJson(res, 200, await checkNpmUpdate({ force }));
    return;
  }

  if (path === "/api/dsh-trivium/external" && method === "GET") {
    const cwd = url.searchParams.get("cwd") || getActiveCwd() || "";
    sendJson(res, 200, { ok: true, cwd, files: discoverExternalFiles(cwd) });
    return;
  }

  if (path === "/api/dsh-trivium/import-external" && method === "POST") {
    const { cwd, db } = await dbForRequest(url);
    if (!db) {
      sendJson(res, 400, { ok: false, message: "还没有打开工作区" });
      return;
    }
    const body = JSON.parse((await readBody(req)) || "{}");
    const ids = Array.isArray(body.ids) ? body.ids.filter((id) => typeof id === "string") : undefined;
    const result = importExternal(db, { cwd, ids });
    // A partial commit is a server-side failure, not a bad request (F86-03).
    sendJson(res, result.ok ? 200 : result.partial ? 500 : 400, result);
    return;
  }

  if (path === "/api/dsh-trivium/import" && method === "POST") {
    const { db } = await dbForRequest(url);
    if (!db) {
      sendJson(res, 400, { ok: false, message: "还没有打开工作区" });
      return;
    }
    const body = JSON.parse((await readBody(req)) || "{}");
    const graph = body.graph || body;
    if (body.preview === true) {
      /*
       * Dry run: the same plan the commit would use, with no write at all. No
       * node, edge, index, sidecar or settings touch — and no new workspace is
       * registered by merely previewing a file.
       */
      const planned = planImportGraph(db, graph);
      if (!planned.ok) {
        sendJson(res, planned.status || 400, planned);
        return;
      }
      sendJson(res, 200, {
        ok: true,
        dryRun: true,
        cwd: url.searchParams.get("cwd") || "",
        preview: planned.summary,
        fingerprint: dbFingerprint(db),
        version: planned.version,
      });
      return;
    }
    const result = importGraph(db, graph, { expectFingerprint: body.expectFingerprint });
    sendJson(res, result.ok ? 200 : result.status || 400, result);
    return;
  }

  if (path === "/api/dsh-trivium/embed-backfill" && method === "POST") {
    const { db } = await dbForRequest(url);
    if (!db) {
      sendJson(res, 400, { ok: false, message: "no workspace" });
      return;
    }
    liveOptions();
    const result = await backfillEmbeddings(db);
    sendJson(res, result.ok ? 200 : 400, result);
    return;
  }

  if (path === "/api/dsh-trivium/nodes" && method === "GET") {
    const { cwd, db } = await dbForRequest(url);
    if (!db) {
      sendJson(res, 200, { ok: true, cwd: "", nodes: [] });
      return;
    }
    const type = url.searchParams.get("type") || "";
    const q = url.searchParams.get("q") || "";
    const includeArchived = url.searchParams.get("archived") === "1";
    const includeStale = url.searchParams.get("stale") === "1";
    // "Show expired" and "show replaced" are separate switches.
    const includeSuperseded = url.searchParams.get("superseded") === "1";
    const about = url.searchParams.get("about") || "";
    sendJson(res, 200, {
      ok: true,
      cwd,
      nodeCount: db.nodeCount(),
      databaseDimensions: databaseDimension(db),
      nodes: listNodes(db, {
        type: type || undefined,
        q: q || undefined,
        includeArchived,
        includeStale,
        includeSuperseded,
        aboutId: about || undefined,
      }),
    });
    return;
  }

  if (path === "/api/dsh-trivium/nodes" && method === "POST") {
    const { cwd, db } = await dbForRequest(url);
    if (!db) {
      sendJson(res, 400, { ok: false, code: "WORKSPACE_REQUIRED", message: "no workspace" });
      return;
    }
    let body;
    try {
      body = JSON.parse((await readBody(req, 16384)) || "{}");
    } catch (err) {
      if (err?.status) {
        sendJson(res, err.status, { ok: false, code: err.code || "INVALID_BODY", message: err.message });
        return;
      }
      sendJson(res, 400, { ok: false, code: "INVALID_JSON", message: "请求体不是合法 JSON。" });
      return;
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      sendJson(res, 400, { ok: false, code: "INVALID_BODY", message: "请求体必须为对象。" });
      return;
    }
    const allowedTypes = ["preference", "decision", "entity", "experience"];
    const nodeType = String(body.type || "preference").trim();
    if (!allowedTypes.includes(nodeType)) {
      sendJson(res, 400, { ok: false, code: "INVALID_TYPE", message: "仅支持创建 preference、decision、entity 或 experience。" });
      return;
    }
    const name = String(body.name || "").trim();
    const rawText = String(body.text || "").trim();
    const text = rawText || (nodeType === "entity" ? name : "");
    if (!text) {
      sendJson(res, 400, { ok: false, code: "EMPTY_TEXT", message: "请填写记忆内容。" });
      return;
    }
    if (name.length > 160 || text.length > 2000) {
      sendJson(res, 400, { ok: false, code: "TEXT_TOO_LONG", message: "名称限 160 字，正文限 2000 字。" });
      return;
    }
    const gate = sanitizeForWrite([name, text].filter(Boolean).join("\n"));
    if (!gate.ok) {
      sendJson(res, 400, { ok: false, code: "DIRTY", message: writeGateMessage(gate.reason) });
      return;
    }
    const payload = {
      type: nodeType,
      text,
      source: { kind: "manual", via: "panel", capturedAt: new Date().toISOString() },
    };
    if (name) payload.name = name;
    if (nodeType === "entity" && body.aliases !== undefined) {
      const rawAliases = Array.isArray(body.aliases)
        ? body.aliases
        : String(body.aliases || "").split(/[,，]/);
      const aliases = [...new Set(rawAliases.map((s) => String(s || "").trim()).filter((s) => s && s !== name && s.length <= 80))].slice(0, 16);
      if (aliases.length) payload.aliases = aliases;
    }
    if (nodeType === "decision" && body.until !== undefined) {
      const until = String(body.until || "").trim();
      if (until.length > 80) {
        sendJson(res, 400, { ok: false, code: "INVALID_UNTIL", message: "期限说明限 80 字。" });
        return;
      }
      if (until) payload.until = until;
    }
    const id = insertNode(db, payload);
    const saved = db.get(id)?.payload || payload;
    try {
      noteChanges(cwd, [{
        reason: CHANGE_REASONS.written,
        nodeId: id,
        type: nodeType,
        preview: (name || text).slice(0, 80),
        source: payload.source,
      }]);
    } catch {
      // Audit log failure must not fail an already persisted write.
    }
    sendJson(res, 200, { ok: true, cwd, id, payload: saved, nodeCount: db.nodeCount() });
    return;
  }

  /*
   * Detail / provenance / history are read-on-demand surfaces. The detail
   * response is a header only; full quotes and full history bodies stay behind
   * their own endpoints so the list cannot accidentally pull all of it.
   */
  const detailMatch = path.match(/^\/api\/dsh-trivium\/nodes\/(\d+)\/detail$/);
  if (detailMatch && method === "GET") {
    const { cwd, db } = await dbForRequest(url);
    if (!db) {
      sendJson(res, 400, { ok: false, message: "no workspace" });
      return;
    }
    const detail = nodeDetail(db, detailMatch[1]);
    sendJson(res, detail ? 200 : 404, detail || { ok: false, message: "not found" });
    return;
  }

  const provenanceMatch = path.match(/^\/api\/dsh-trivium\/nodes\/(\d+)\/provenance$/);
  if (provenanceMatch && method === "GET") {
    const { db } = await dbForRequest(url);
    if (!db) {
      sendJson(res, 400, { ok: false, message: "no workspace" });
      return;
    }
    const prov = provenanceOf(db, provenanceMatch[1]);
    sendJson(res, prov ? 200 : 404, prov || { ok: false, message: "not found" });
    return;
  }

  const historyMatch = path.match(/^\/api\/dsh-trivium\/nodes\/(\d+)\/history$/);
  if (historyMatch && method === "GET") {
    const { cwd, db } = await dbForRequest(url);
    if (!db) {
      sendJson(res, 400, { ok: false, message: "no workspace" });
      return;
    }
    const result = historyOf(db, historyMatch[1], {
      limit: url.searchParams.get("limit") || 20,
      cursor: url.searchParams.get("cursor") || "",
    });
    if (!result.ok) {
      sendJson(res, 409, { ok: false, reason: result.reason, message: "version chain unresolved", ...result });
      return;
    }
    sendJson(res, 200, { ok: true, cwd, ...result });
    return;
  }

  if (path === "/api/dsh-trivium/recall-traces" && method === "GET") {
    const cwd = url.searchParams.get("cwd") || getActiveCwd() || "";
    if (url.searchParams.get("cwd") && !isKnownCwd(cwd)) {
      sendJson(res, 400, { ok: false, message: "unknown workspace" });
      return;
    }
    const sessionId = url.searchParams.get("session") || "";
    const limit = url.searchParams.get("limit") || undefined;
    sendJson(res, 200, {
      ok: true,
      cwd,
      sessionId,
      // No session filter means "every session of this workspace", which is
      // still one workspace boundary. A session filter narrows it further.
      traces: sessionId
        ? listTraces({ cwd, sessionId, limit })
        : listTracesForCwd({ cwd, limit }),
    });
    return;
  }

  const traceMatch = path.match(/^\/api\/dsh-trivium\/recall-traces\/([A-Za-z0-9-]+)$/);
  if (traceMatch && method === "GET") {
    const cwd = url.searchParams.get("cwd") || getActiveCwd() || "";
    const found = getTrace(traceMatch[1], { cwd, sessionId: url.searchParams.get("session") || "" });
    if (!found.ok) {
      // 410 for an expired id, 404 for another workspace/session: the caller
      // learns nothing about traces that are not theirs.
      sendJson(res, found.status, { ok: false, message: found.message });
      return;
    }
    sendJson(res, 200, { ok: true, cwd, trace: found.trace });
    return;
  }

  if (path === "/api/dsh-trivium/recall-preview" && method === "POST") {
    const { cwd, db } = await dbForRequest(url);
    if (!db) {
      sendJson(res, 400, { ok: false, message: "no workspace" });
      return;
    }
    const body = JSON.parse((await readBody(req)) || "{}");
    const sessionId = body.sessionId || url.searchParams.get("sessionId") || "";
    const opts = liveOptions();
    const result = recallPreview(db, {
      cwd,
      sessionId,
      query: body.query,
      mode: body.mode || recallModeOf(opts),
      budget: turnBudgetOf(opts),
    });
    sendJson(res, result.ok ? 200 : result.status || 400, { ...result, cwd, sessionId });
    return;
  }

  const mergeMatch = path.match(/^\/api\/dsh-trivium\/nodes\/(\d+)\/merge$/);
  if (mergeMatch && method === "POST") {
    const { db } = await dbForRequest(url);
    if (!db) {
      sendJson(res, 400, { ok: false, message: "no workspace" });
      return;
    }
    const body = JSON.parse((await readBody(req)) || "{}");
    const result = mergeNodes(db, mergeMatch[1], body.dropId);
    sendJson(res, result.status || (result.ok ? 200 : 400), result);
    return;
  }

  /*
   * Revision writes. Every one of them is validated server-side inside the
   * workspace queue: the client's hidden buttons and the prototype's demo
   * state are not trusted, and the second window always loses on a stale ETag.
   */
  const supersedeMatch = path.match(/^\/api\/dsh-trivium\/nodes\/(\d+)\/supersede$/);
  if (supersedeMatch && method === "POST") {
    const { cwd, db } = await dbForRequest(url);
    if (!db) {
      sendJson(res, 400, { ok: false, message: "no workspace" });
      return;
    }
    const body = JSON.parse((await readBody(req)) || "{}");
    /*
     * F87-01: this endpoint is the manual-edit path and stays usable for pairs
     * that were never a proposal. It must not become a second way to confirm a
     * replacement the panel already refused, so the tombstone blocks exactly that
     * pair instead of blocking manual edits in general.
     */
    const blocked = supersedeBlockedByProposal(db, {
      oldId: Number(supersedeMatch[1]),
      successorId: Number(body.successorId),
    });
    if (blocked) {
      sendJson(res, 409, { ...blocked, cwd, detail: blocked.message });
      return;
    }
    const result = await withWorkspaceQueue(cwd, () =>
      supersede(db, {
        oldId: supersedeMatch[1],
        successorId: body.successorId,
        reason: body.reason,
        expectedEtags: body.expectedEtags,
        operationId: body.operationId,
      }),
    );
    if (result.ok && body.successorId !== undefined) {
      // A manual supersede of a pending proposal still has to clear the mark;
      // a failure is reported, not swallowed (F87-03).
      const warning = finalizeConfirmed(db, { proposalId: Number(body.successorId), source: "http" });
      if (warning) result.warning = warning;
    }
    sendJson(res, result.ok ? 200 : result.status || 400, {
      ...result,
      cwd,
      detail: result.ok ? null : revisionMessage(result.code),
    });
    return;
  }

  /*
   * Confirmation is its own endpoint, not a flag on the generic revision route:
   * it has to re-check the proposal (still pending, target still listed and live,
   * ETag unchanged) inside the same lock that guards the write.
   */
  const confirmMatch = path.match(/^\/api\/dsh-trivium\/supersede-proposals\/(\d+)\/confirm$/);
  if (confirmMatch && method === "POST") {
    const { cwd, db } = await dbForRequest(url);
    if (!db) {
      sendJson(res, 400, { ok: false, message: "no workspace" });
      return;
    }
    const body = JSON.parse((await readBody(req)) || "{}");
    /*
     * The ETag is required here, not optional: the state check already refuses a
     * rejected pair, and the ETag is what refuses a page that went stale for any
     * *other* reason (a re-proposal, a rename, a second tab). One of the two
     * alone leaves a window.
     */
    if (!body.etag) {
      sendJson(res, 409, { ok: false, code: "proposal-missing-etag", message: "确认需要带上提案的 etag", cwd });
      return;
    }
    const result = await withWorkspaceQueue(cwd, () =>
      confirmProposal(db, {
        proposalId: Number(confirmMatch[1]),
        targetId: Number(body.targetId),
        expectedEtag: body.etag,
        source: "http",
        operationId: body.operationId,
        cwd,
      }),
    );
    /*
     * Record the confirmation itself, not just its side effects. The edge keeps a
     * timestamp and an operation id, but "a person confirmed this through the HTTP
     * surface at this time" is a fact about the decision, and the activity page is
     * where a reader looks for it. A failed write is reported, not swallowed.
     */
    if (result.ok) {
      const logged = noteChanges(cwd, [{
        reason: CHANGE_REASONS.supersedeConfirmed,
        opId: result.operationId || `${result.targetId}->${result.id}`,
        nodeId: Number(result.id),
        byId: Number(result.targetId),
        detail: `${result.targetId}->${result.id} via http`,
      }]);
      if (logged && logged.ok === false) result.warning = `audit-not-recorded: ${logged.code || "unknown"}`;
    }
    sendJson(res, result.ok ? 200 : 409, { ...result, cwd });
    return;
  }

  const rejectMatch = path.match(/^\/api\/dsh-trivium\/supersede-proposals\/(\d+)\/reject$/);
  if (rejectMatch && method === "POST") {
    const { cwd, db } = await dbForRequest(url);
    if (!db) {
      sendJson(res, 400, { ok: false, message: "no workspace" });
      return;
    }
    const body = JSON.parse((await readBody(req)) || "{}");
    if (!body.etag) {
      sendJson(res, 409, { ok: false, code: "proposal-missing-etag", message: "拒绝需要带上提案的 etag", cwd });
      return;
    }
    const result = await withWorkspaceQueue(cwd, () =>
      rejectSupersede(db, Number(rejectMatch[1]), { source: "http", expectedEtag: body.etag, cwd }),
    );
    /*
     * A1: declining is a decision too. Without this row the activity page shows
     * confirmations and silently omits the times someone looked and said "keep
     * both", which is the more common outcome.
     */
    if (result.ok) {
      const logged = noteChanges(cwd, [{
        reason: CHANGE_REASONS.supersedeRejected,
        opId: result.operationId,
        nodeId: Number(result.id),
        detail: `kept both, ${(result.rejectedTargets || []).length} candidate(s): ${(result.rejectedTargets || []).join(",")} via http`,
      }]);
      if (logged && logged.ok === false) result.warning = `audit-not-recorded: ${logged.code || "unknown"}`;
    }
    sendJson(res, result.ok ? 200 : 409, { ...result, cwd });
    return;
  }

  const revokeMatch = path.match(/^\/api\/dsh-trivium\/nodes\/(\d+)\/supersession\/revoke$/);
  if (revokeMatch && method === "POST") {
    const { cwd, db } = await dbForRequest(url);
    if (!db) {
      sendJson(res, 400, { ok: false, message: "no workspace" });
      return;
    }
    const body = JSON.parse((await readBody(req)) || "{}");
    const result = await withWorkspaceQueue(cwd, () =>
      revokeSupersession(db, {
        oldId: revokeMatch[1],
        successorId: body.successorId,
        expectedEtags: body.expectedEtags,
        operationId: body.operationId,
      }),
    );
    sendJson(res, result.ok ? 200 : result.status || 400, {
      ...result,
      cwd,
      detail: result.ok ? null : revisionMessage(result.code),
    });
    return;
  }

  const patchMatch = path.match(/^\/api\/dsh-trivium\/nodes\/(\d+)$/);
  if (patchMatch && method === "POST") {
    const { db } = await dbForRequest(url);
    if (!db) {
      sendJson(res, 400, { ok: false, message: "no workspace" });
      return;
    }
    const body = JSON.parse((await readBody(req)) || "{}");
    try {
      const payload = updateNode(db, patchMatch[1], body);
      sendJson(res, payload ? 200 : 404, { ok: Boolean(payload), id: Number(patchMatch[1]), payload });
    } catch (err) {
      if (err?.code === "DIRTY") {
        sendJson(res, 400, { ok: false, message: writeGateMessage(err.message) });
        return;
      }
      throw err;
    }
    return;
  }

  const nodeMatch = path.match(/^\/api\/dsh-trivium\/nodes\/(\d+)\/(archive|delete)$/);
  if (nodeMatch && method === "POST") {
    const { db } = await dbForRequest(url);
    if (!db) {
      sendJson(res, 400, { ok: false, message: "no workspace" });
      return;
    }
    const id = Number(nodeMatch[1]);
    try {
      const ok = nodeMatch[2] === "archive" ? archiveNode(db, id) : deleteNode(db, id);
      sendJson(res, ok ? 200 : 404, { ok, id });
    } catch (err) {
      // A node inside a revision chain needs its relation handled first.
      if (err?.code === "REVISION_LINKED") {
        sendJson(res, 409, { ok: false, id, code: err.code, message: revisionMessage(REVISION_CODES.revisionLinked) });
        return;
      }
      throw err;
    }
    return;
  }

  if (path === "/api/dsh-trivium/chips" && method === "GET") {
    const { cwd, db } = await dbForRequest(url);
    const q = url.searchParams.get("q") || "";
    const sessionId = url.searchParams.get("sessionId") || "";
    if (!db) {
      sendJson(res, 200, { ok: true, cwd: cwd || "", sessionId, q, chips: [] });
      return;
    }
    sendJson(res, 200, { ok: true, cwd, sessionId, q, chips: listChips(db, { q, sessionId }) });
    return;
  }

  if (path === "/api/dsh-trivium/chips" && method === "POST") {
    const { cwd, db } = await dbForRequest(url);
    if (!db) {
      sendJson(res, 400, { ok: false, message: "no workspace" });
      return;
    }
    const body = JSON.parse((await readBody(req)) || "{}");
    const sessionId = body.sessionId || url.searchParams.get("sessionId") || "";
    const result = addChipsFromText(db, body.text, { sessionId, pin: body.pin !== false });
    const pin = readSessionPins(db, sessionId);
    sendJson(res, result.ok ? 200 : 400, {
      ...result,
      cwd,
      sessionId,
      chips: listChips(db, { sessionId }),
      pinIds: pin.ids,
      clipped: pin.clipped,
    });
    return;
  }

  if (path === "/api/dsh-trivium/chips/batch" && method === "POST") {
    const { cwd, db } = await dbForRequest(url);
    if (!db) {
      sendJson(res, 400, { ok: false, message: "no workspace" });
      return;
    }
    const body = JSON.parse((await readBody(req)) || "{}");
    const sessionId = body.sessionId || url.searchParams.get("sessionId") || "";
    const result = batchChipAction(db, {
      action: body.action,
      ids: body.ids,
      sessionId,
    });
    const pin = readSessionPins(db, sessionId);
    sendJson(res, result.ok ? 200 : 400, {
      ...result,
      cwd,
      sessionId,
      chips: listChips(db, { sessionId }),
      pinIds: pin.ids,
      clipped: pin.clipped,
    });
    return;
  }

  if (path === "/api/dsh-trivium/pins" && method === "GET") {
    const { cwd, db } = await dbForRequest(url);
    const sessionId = url.searchParams.get("sessionId") || "";
    if (!db) {
      sendJson(res, 200, { ok: true, cwd: cwd || "", sessionId, ids: [], clipped: false, tokens: 0 });
      return;
    }
    const pin = readSessionPins(db, sessionId);
    sendJson(res, 200, { ok: true, cwd, sessionId, ids: pin.ids, clipped: pin.clipped, tokens: pin.tokens });
    return;
  }

  if (path === "/api/dsh-trivium/pins" && method === "POST") {
    const { cwd, db } = await dbForRequest(url);
    if (!db) {
      sendJson(res, 400, { ok: false, message: "no workspace" });
      return;
    }
    const body = JSON.parse((await readBody(req)) || "{}");
    const sessionId = body.sessionId || url.searchParams.get("sessionId") || "";
    const pin = applyPinsUpdate(db, { ...body, sessionId });
    sendJson(res, 200, { ok: true, cwd, sessionId, ids: pin.ids, clipped: pin.clipped, tokens: pin.tokens });
    return;
  }

  sendJson(res, 404, { ok: false, message: "not found" });
}

export { handle as handleMemoryApi };
