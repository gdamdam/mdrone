/**
 * mdrone share Worker — short-URL service for scene share links.
 *
 * Routes (host: s.mdrone.org):
 *   GET  /health           → { ok, v }
 *   POST /shorten          → create / dedupe a short id for a scene URL
 *   POST /track            → bump the share counter for a short id
 *   GET  /<id>             → 302 to the stored long URL (bumps play counter)
 *   GET  /?z=<payload>     → 302 to the app preserving the payload
 *   GET  /?b=<payload>     → same, plain-b64 fallback
 *   GET  /                 → 302 to the app
 *   GET  /stats            → JSON share counts (basic-auth)
 *   GET  /mddashboard      → HTML dashboard (basic-auth)
 *
 * Per-scene OG cards (talisman/sigil/tarot/tessera) were removed in
 * 1.20.32 alongside the in-app talisman UI. Sharing is a utility now —
 * the link unfurls without a per-scene preview image; the recipient
 * still lands in the same drone landscape on the app side.
 */

import pkg from "../package.json" with { type: "json" };

const APP_ORIGIN = "https://mdrone.org";
const VERSION = pkg.version;

interface Env {
  SHORT: KVNamespace;
  DASHBOARD_USER?: string;
  DASHBOARD_PASS?: string;
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const ID_RE = /^[a-z0-9]{6}$/;

// Max accepted `target` length for POST /shorten, in UTF-8 bytes.
//
// The stored value is a full `https://s.mdrone.org/?z=<payload>` URL. A heavy
// but legitimate share (full scene + a multi-minute gesture recording, whose
// `motion` array is a flat [t_ms, paramId, value, …] tuple list, + a custom
// tuning table) deflates+base64s to a few KB at the high end. 32 KB leaves
// ~8–16x headroom over the worst realistic case while bounding KB-scale abuse,
// and stays far under Cloudflare KV's per-value limit.
const MAX_TARGET_BYTES = 32 * 1024;

// Best-effort per-IP throttle for the write endpoints (/shorten, /track).
// Counters live in KV keyed per-IP per fixed time window with a short TTL;
// races are tolerable since the counts are cosmetic abuse-dampers, not a
// security boundary. Window resets every RATE_WINDOW_SEC.
const RATE_LIMIT_MAX = 30; // requests per window per IP
const RATE_WINDOW_SEC = 60;

/**
 * Returns a 429 Response if this IP has exceeded RATE_LIMIT_MAX requests in the
 * current RATE_WINDOW_SEC window, otherwise null (and bumps the counter).
 * Best-effort: missing IP or KV errors fail open so legitimate traffic is never
 * blocked by the limiter itself.
 */
async function rateLimited(request: Request, env: Env, ctx: ExecutionContext): Promise<Response | null> {
  const ip = request.headers.get("cf-connecting-ip");
  if (!ip) return null; // can't key it — fail open
  const window = Math.floor(Date.now() / 1000 / RATE_WINDOW_SEC);
  const key = `rl:${ip}:${window}`;
  try {
    const cur = parseInt((await env.SHORT.get(key)) || "0", 10);
    if (cur >= RATE_LIMIT_MAX) {
      return new Response(JSON.stringify({ error: "Too many requests" }), {
        status: 429, headers: { "Content-Type": "application/json", "Retry-After": String(RATE_WINDOW_SEC), ...CORS },
      });
    }
    ctx.waitUntil(env.SHORT.put(key, String(cur + 1), { expirationTtl: RATE_WINDOW_SEC * 2 }));
  } catch {
    return null; // KV hiccup — fail open
  }
  return null;
}

// User-agents we treat as link-preview crawlers — excluded from play counts
// so a Slack/Signal/iMessage unfurl doesn't inflate `pc:`.
const BOT_RE = /bot|crawl|spider|preview|fetch|slack|discord|telegram|whatsapp|facebook|twitter|linkedin|signal|mastodon|bluesky|cardyb|okhttp|cfnetwork/i;

function genId(): string {
  const bytes = new Uint8Array(5);
  crypto.getRandomValues(bytes);
  let n = 0;
  for (const b of bytes) n = n * 256 + b;
  return n.toString(36).padStart(6, "0").slice(-6);
}

async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/* ─── HTML escape (used by dashboard) ─────────────────────────────────── */

function esc(s: string): string {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/* ─── share counters ──────────────────────────────────────────────────── */

/**
 * Counter scheme:
 *   sc:{id} — share count, bumped by client POST /track when a user copies
 *             the short link or invokes the native share sheet.
 *   pc:{id} — play count, bumped server-side when a non-bot UA loads the
 *             short URL (skipped if `?nc` is present, e.g. dashboard links).
 *
 * The count is stored twice: as the value, and as `n` in the key's metadata.
 * KV list() returns metadata, so stats can read 1000 counters per operation
 * instead of one — Workers cap KV operations per request (1000), which a
 * get() per counter would hit at ~500 links.
 */

interface ShortKey { name: string; metadata?: { createdAt?: number; n?: number } | null }

function putCounter(env: Env, key: string, n: number): Promise<void> {
  return env.SHORT.put(key, String(n), { metadata: { n } });
}

async function listShortKeys(env: Env, prefix: string): Promise<ShortKey[]> {
  const out: ShortKey[] = [];
  let cursor: string | undefined;
  do {
    const page: { keys: ShortKey[]; list_complete: boolean; cursor?: string } =
      await env.SHORT.list({ prefix, cursor, limit: 1000 });
    out.push(...page.keys);
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return out;
}

async function handleTrack(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  try {
    const body = await request.json<{ id?: unknown }>();
    const id = typeof body.id === "string" ? body.id : "";
    if (!id || !ID_RE.test(id)) {
      return new Response(JSON.stringify({ error: "Invalid id" }), {
        status: 400, headers: { "Content-Type": "application/json", ...CORS },
      });
    }
    const key = `sc:${id}`;
    const cur = parseInt((await env.SHORT.get(key)) || "0", 10);
    ctx.waitUntil(putCounter(env, key, cur + 1));
    return new Response(JSON.stringify({ ok: true }), {
      headers: { "Content-Type": "application/json", ...CORS },
    });
  } catch {
    return new Response(JSON.stringify({ error: "Bad request" }), {
      status: 400, headers: { "Content-Type": "application/json", ...CORS },
    });
  }
}

interface StatRow { id: string; shares: number; plays: number; createdAt: number | null; }
interface StatsPayload {
  rows: StatRow[];
  totals: { shares: number; plays: number };
  count: number;
  /** Old-format counters not read this time (shown as 0). Reaches 0 after
   *  a few loads, as each load converts a batch. */
  pendingCounters: number;
}

// Counters written before `n` was kept in metadata need a get() each. Both
// caps together stay well inside the 1000 operations/request limit; the write
// cap also spares the daily KV write quota that /shorten depends on.
const LEGACY_READ_MAX = 600;
const LEGACY_CONVERT_MAX = 100;

async function collectStats(env: Env, ctx: ExecutionContext): Promise<StatsPayload> {
  const [links, shareKeys, playKeys] = await Promise.all([
    listShortKeys(env, "u:"),
    listShortKeys(env, "sc:"),
    listShortKeys(env, "pc:"),
  ]);

  const ids = new Set(links.map((k) => k.name.slice(2)));
  const counts = new Map<string, number>();
  const legacy: string[] = [];
  for (const k of [...shareKeys, ...playKeys]) {
    if (!ids.has(k.name.slice(3))) continue; // /track accepts unknown ids
    const n = k.metadata?.n;
    if (typeof n === "number") counts.set(k.name, n);
    else legacy.push(k.name);
  }
  await Promise.all(legacy.slice(0, LEGACY_READ_MAX).map(async (key, i) => {
    const n = parseInt((await env.SHORT.get(key)) || "0", 10) || 0;
    counts.set(key, n);
    if (i < LEGACY_CONVERT_MAX) ctx.waitUntil(putCounter(env, key, n));
  }));

  const rows = links.map((k) => {
    const id = k.name.slice(2);
    const ts = k.metadata?.createdAt;
    return {
      id,
      shares: counts.get(`sc:${id}`) ?? 0,
      plays: counts.get(`pc:${id}`) ?? 0,
      createdAt: typeof ts === "number" ? ts : null,
    };
  });
  rows.sort((a, b) => (b.shares + b.plays) - (a.shares + a.plays));
  const totals = rows.reduce(
    (t, r) => ({ shares: t.shares + r.shares, plays: t.plays + r.plays }),
    { shares: 0, plays: 0 },
  );
  return { rows, totals, count: rows.length, pendingCounters: Math.max(0, legacy.length - LEGACY_READ_MAX) };
}

function requireBasicAuth(request: Request, env: Env): Response | null {
  const user = env.DASHBOARD_USER;
  const pass = env.DASHBOARD_PASS;
  if (!user || !pass) {
    return new Response("Dashboard auth not configured", { status: 503 });
  }
  const header = request.headers.get("Authorization") ?? "";
  if (header.startsWith("Basic ")) {
    try {
      // RFC 7617: only the first colon separates user from password —
      // the password itself may contain colons.
      const decoded = atob(header.slice(6));
      const sep = decoded.indexOf(":");
      if (sep >= 0 && decoded.slice(0, sep) === user && decoded.slice(sep + 1) === pass) return null;
    } catch {
      // fall through to 401
    }
  }
  return new Response("Authentication required", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="mddashboard", charset="UTF-8"' },
  });
}

async function handleStats(env: Env, ctx: ExecutionContext): Promise<Response> {
  try {
    const data = await collectStats(env, ctx);
    return new Response(JSON.stringify(data, null, 2), {
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...CORS },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "unknown";
    return new Response(JSON.stringify({ error: msg }), {
      status: 500, headers: { "Content-Type": "application/json", ...CORS },
    });
  }
}

const DASHBOARD_STYLE = `
  *{margin:0;padding:0;box-sizing:border-box}
  body{font-family:-apple-system,system-ui,sans-serif;background:#0a0a0a;color:#e0e0e0;padding:24px}
  h1{font-size:20px;margin-bottom:8px;color:#fff}
  .sub{font-size:12px;color:#555;margin-bottom:20px}
  .cards{display:flex;gap:16px;margin-bottom:24px;flex-wrap:wrap}
  .card{background:#1a1a2e;border-radius:12px;padding:20px 24px;min-width:120px}
  .card .num{font-size:32px;font-weight:700;color:#6c5ce7}
  .card .label{font-size:12px;color:#888;margin-top:4px;text-transform:uppercase;letter-spacing:1px}
  .toolbar{display:flex;gap:10px;align-items:center;margin-bottom:14px}
  .search{background:#1a1a2e;border:1px solid #333;border-radius:6px;color:#e0e0e0;padding:6px 12px;font-size:13px;width:240px;outline:none}
  .search:focus{border-color:#6c5ce7}
  table{width:100%;border-collapse:collapse;font-size:13px}
  th[data-col]{cursor:pointer;user-select:none}
  th[data-col]:hover{color:#ccc}
  th{text-align:left;padding:8px 12px;border-bottom:1px solid #333;color:#888;font-weight:500;text-transform:uppercase;font-size:11px;letter-spacing:1px;white-space:nowrap}
  th.sorted-asc::after{content:' ▲'}
  th.sorted-desc::after{content:' ▼'}
  td{padding:8px 12px;border-bottom:1px solid #1a1a2e;max-width:280px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  tr:hover{background:#1a1a2e}
  a{color:#6c5ce7;text-decoration:none}
  a:hover{text-decoration:underline}
  .empty{color:#555;font-size:14px;padding:32px 0}
  .updated{color:#333;font-size:11px;margin-top:24px}
`;

const DASHBOARD_SCRIPT = `<script>
(function(){
  var t=document.getElementById('data-table');if(!t)return;
  var tb=t.querySelector('tbody'),ths=t.querySelectorAll('th[data-col]');
  var sc=-1,sa=true;
  function gv(r,c){var td=r.cells[c];return td?(td.dataset.val||td.textContent.trim()):'';}
  function sort(c){
    if(sc===c)sa=!sa;else{sc=c;sa=true;}
    var rows=Array.prototype.slice.call(tb.querySelectorAll('tr:not([style*="none"])'));
    rows.sort(function(a,b){var va=gv(a,c),vb=gv(b,c);var na=parseFloat(va),nb=parseFloat(vb);
      var cmp=(!isNaN(na)&&!isNaN(nb))?na-nb:va.localeCompare(vb);return sa?cmp:-cmp;});
    rows.forEach(function(r){tb.appendChild(r);});
    ths.forEach(function(th){th.classList.remove('sorted-asc','sorted-desc');});
    var a=t.querySelector('th[data-col="'+c+'"]');if(a)a.classList.add(sa?'sorted-asc':'sorted-desc');
  }
  ths.forEach(function(th){th.addEventListener('click',function(){sort(+th.dataset.col);});});
  var s=document.getElementById('search');if(s){s.addEventListener('input',function(){
    var q=this.value.toLowerCase();
    tb.querySelectorAll('tr').forEach(function(r){r.style.display=r.textContent.toLowerCase().includes(q)?'':'none';});
  });}
})();
</script>`;

async function handleDashboard(env: Env, ctx: ExecutionContext): Promise<Response> {
  let data: StatsPayload;
  try {
    data = await collectStats(env, ctx);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "unknown";
    return new Response(`Stats error: ${esc(msg)}`, { status: 500 });
  }

  const rows = data.rows.map((r) => {
    const total = r.shares + r.plays;
    const createdLabel = r.createdAt
      ? new Date(r.createdAt).toISOString().slice(0, 10)
      : "—";
    const createdVal = r.createdAt ?? 0;
    return `<tr>
      <td><a href="https://s.mdrone.org/${esc(r.id)}?nc" target="_blank" rel="noopener">${esc(r.id)}</a></td>
      <td data-val="${createdVal}">${createdLabel}</td>
      <td data-val="${r.plays}">${r.plays}</td>
      <td data-val="${r.shares}">${r.shares}</td>
      <td data-val="${total}">${total}</td>
    </tr>`;
  }).join("");

  const html = `<!DOCTYPE html>
<html><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>mdrone share stats</title>
<style>${DASHBOARD_STYLE}</style>
</head><body>
<h1>mdrone share stats</h1>
<p class="sub">v${VERSION} · counters from KV namespace SHORT</p>
${data.pendingCounters > 0
  ? `<p class="sub">${data.pendingCounters} older counters not read yet and shown as 0 — reload to convert more.</p>`
  : ""}
<div class="cards">
  <div class="card"><div class="num">${data.count}</div><div class="label">Shared</div></div>
  <div class="card"><div class="num">${data.totals.plays}</div><div class="label">Plays</div></div>
  <div class="card"><div class="num">${data.totals.shares}</div><div class="label">Shares</div></div>
</div>
${data.count === 0
  ? '<p class="empty">No short links yet.</p>'
  : `<div class="toolbar"><input id="search" class="search" placeholder="search ID…"></div>
<table id="data-table">
  <thead><tr>
    <th data-col="0">ID</th>
    <th data-col="1">Created</th>
    <th data-col="2">Plays</th>
    <th data-col="3">Shares</th>
    <th data-col="4">Total</th>
  </tr></thead>
  <tbody>${rows}</tbody>
</table>`}
<p class="updated">Updated ${new Date().toISOString().slice(0, 19)} UTC</p>
${DASHBOARD_SCRIPT}
</body></html>`;

  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" },
  });
}

/* ─── shorten endpoint ────────────────────────────────────────────────── */

/**
 * POST /shorten — create a short URL for a scene share link.
 * Dedupes by SHA-256 of the submitted URL. Scoped to s.mdrone.org so
 * short IDs can only redirect to our own short-link origin.
 */
async function handleShorten(request: Request, env: Env): Promise<Response> {
  try {
    const body = await request.json<{ url?: unknown }>();
    const target = typeof body.url === "string" ? body.url : "";
    if (!target) {
      return new Response(JSON.stringify({ error: "Missing url" }), {
        status: 400, headers: { "Content-Type": "application/json", ...CORS },
      });
    }
    let parsed: URL;
    try { parsed = new URL(target); } catch {
      return new Response(JSON.stringify({ error: "Invalid url" }), {
        status: 400, headers: { "Content-Type": "application/json", ...CORS },
      });
    }
    if (parsed.host !== "s.mdrone.org") {
      return new Response(JSON.stringify({ error: "Host not allowed" }), {
        status: 400, headers: { "Content-Type": "application/json", ...CORS },
      });
    }
    // Cap stored target size (see MAX_TARGET_BYTES). Measured in UTF-8 bytes
    // so multi-byte payloads can't slip past a char-count check.
    if (new TextEncoder().encode(target).length > MAX_TARGET_BYTES) {
      return new Response(JSON.stringify({ error: "URL too large" }), {
        status: 413, headers: { "Content-Type": "application/json", ...CORS },
      });
    }

    const hashHex = await sha256Hex(target);
    const existing = await env.SHORT.get(`h:${hashHex}`);
    if (existing) {
      return new Response(
        JSON.stringify({ id: existing, short: `https://s.mdrone.org/${existing}` }),
        { headers: { "Content-Type": "application/json", ...CORS } },
      );
    }

    // Generate a non-colliding ID. Three attempts is ample at 6 base36 chars.
    let id = "";
    for (let i = 0; i < 3; i++) {
      const candidate = genId();
      if (!(await env.SHORT.get(`u:${candidate}`))) { id = candidate; break; }
    }
    if (!id) {
      return new Response(JSON.stringify({ error: "ID allocation failed" }), {
        status: 500, headers: { "Content-Type": "application/json", ...CORS },
      });
    }

    await Promise.all([
      env.SHORT.put(`u:${id}`, target, { metadata: { createdAt: Date.now() } }),
      env.SHORT.put(`h:${hashHex}`, id),
    ]);
    return new Response(
      JSON.stringify({ id, short: `https://s.mdrone.org/${id}` }),
      { headers: { "Content-Type": "application/json", ...CORS } },
    );
  } catch {
    return new Response(JSON.stringify({ error: "Bad request" }), {
      status: 400, headers: { "Content-Type": "application/json", ...CORS },
    });
  }
}

/* ─── routes ──────────────────────────────────────────────────────────── */

async function handleRequest(
  url: URL,
  request: Request,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS });
  }

  if (url.pathname === "/health") {
    return new Response(JSON.stringify({ ok: true, v: VERSION }), {
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...CORS },
    });
  }

  if (url.pathname === "/shorten" && request.method === "POST") {
    const limited = await rateLimited(request, env, ctx);
    if (limited) return limited;
    return handleShorten(request, env);
  }

  if (url.pathname === "/track" && request.method === "POST") {
    const limited = await rateLimited(request, env, ctx);
    if (limited) return limited;
    return handleTrack(request, env, ctx);
  }

  if (url.pathname === "/stats" && request.method === "GET") {
    const unauthorized = requireBasicAuth(request, env);
    if (unauthorized) return unauthorized;
    return handleStats(env, ctx);
  }

  if (url.pathname === "/mddashboard" && request.method === "GET") {
    const unauthorized = requireBasicAuth(request, env);
    if (unauthorized) return unauthorized;
    return handleDashboard(env, ctx);
  }

  // Short-URL lookup — must come before the `/` + no-payload root handler
  // so a short ID isn't swallowed as a root redirect. 6 base36 chars.
  const firstSegment = url.pathname.slice(1);
  if (ID_RE.test(firstSegment)) {
    const dest = await env.SHORT.get(`u:${firstSegment}`);
    if (dest) {
      // Bump play counter for non-bot loads. `?nc` opts out (used by the
      // dashboard's own links so reviewing stats doesn't perturb them).
      const ua = request.headers.get("user-agent") || "";
      if (!BOT_RE.test(ua) && !url.searchParams.has("nc")) {
        const key = `pc:${firstSegment}`;
        const cur = parseInt((await env.SHORT.get(key)) || "0", 10);
        ctx.waitUntil(putCounter(env, key, cur + 1));
      }
      return Response.redirect(dest, 302);
    }
    return new Response("Not found", { status: 404, headers: CORS });
  }

  if (url.pathname === "/" || url.pathname === "") {
    // Long-form share URLs ?z=… or ?b=… used to render an OG HTML stub
    // here. With the talisman card system removed, we just bounce the
    // payload to the app — the recipient's browser opens the same scene.
    const z = url.searchParams.get("z");
    const b = url.searchParams.get("b");
    if (z) return Response.redirect(`${APP_ORIGIN}/?z=${z}`, 302);
    if (b) return Response.redirect(`${APP_ORIGIN}/?b=${b}`, 302);
    return Response.redirect(APP_ORIGIN, 302);
  }

  return new Response("Not found", { status: 404 });
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    try {
      return await handleRequest(new URL(request.url), request, env, ctx);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "unknown";
      return new Response(`Error: ${msg}`, { status: 500 });
    }
  },
};
