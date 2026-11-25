// Turns the site's OpenAI-style chat calls into the request shape the local hy4 gateways accept
// (model, reasoning_effort, receipt_key and one system + one user text message, nothing else).
import http from "node:http";
import { randomInt, timingSafeEqual } from "node:crypto";

const PORT = Number(process.env.PORT ?? 8080);
const TOKEN = Buffer.from(process.env.SHIM_TOKEN ?? "");
const LIMIT = Math.max(1, Number(process.env.SHIM_CONCURRENCY ?? 5));
const EFFORT = "high";
const UPSTREAMS = [
  { model: "workbuddy-global/hy4flash-free", url: process.env.HY4_GLOBAL_URL, key: process.env.HY4_GLOBAL_KEY },
  { model: "workbuddy-cn/hy4flash-free", url: process.env.HY4_CN_URL, key: process.env.HY4_CN_KEY },
].filter((u) => u.url && u.key);
// The news site's receipts are numbered around 2e5; this range keeps the two sites' ledgers apart.
const KEY_MIN = 1_000_000_000_000;
const KEY_MAX = 9_000_000_000_000;
// Gateway refusals that happen before anything is sent upstream, so the other region may take the call.
const BEFORE_SEND = new Set(["gateway_busy", "gateway_draining", "provider_wait"]);

if (TOKEN.length < 16 || UPSTREAMS.length === 0) {
  console.error(JSON.stringify({ code: "SHIM_NOT_CONFIGURED", upstreams: UPSTREAMS.length }));
  process.exit(1);
}

let active = 0;
const waiting = [];
const acquire = () => (active < LIMIT ? (active++, Promise.resolve()) : new Promise((r) => waiting.push(r)));
const release = () => { const next = waiting.shift(); if (next) next(); else active--; };

const send = (res, status, body) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
};
const fail = (res, status, code, message) => send(res, status, { error: { code, message } });

function authorized(req) {
  const got = Buffer.from(/^Bearer (.+)$/.exec(req.headers.authorization ?? "")?.[1] ?? "");
  return got.length === TOKEN.length && timingSafeEqual(got, TOKEN);
}

function messagesOf(body) {
  if (!Array.isArray(body?.messages)) return null;
  const system = body.messages.filter((m) => m?.role === "system");
  const user = body.messages.filter((m) => m?.role === "user");
  if (system.length > 1 || user.length !== 1 || system.length + user.length !== body.messages.length) return null;
  const out = [...system, ...user].map((m) => ({ role: m.role, content: m.content }));
  return out.every((m) => typeof m.content === "string" && m.content.trim().length > 0) ? out : null;
}

async function forward(messages) {
  let last;
  for (const u of UPSTREAMS) {
    const receipt_key = `receipt:${randomInt(KEY_MIN, KEY_MAX)}:attempt:1`;
    const r = await fetch(u.url, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${u.key}` },
      body: JSON.stringify({ model: u.model, reasoning_effort: EFFORT, receipt_key, messages }),
    });
    const text = await r.text();
    last = { status: r.status, text };
    if (r.ok) return last;
    let code;
    try { code = JSON.parse(text)?.error?.code; } catch {}
    if (!BEFORE_SEND.has(code)) return last;
  }
  return last;
}

http.createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/health") return send(res, 200, { ok: true, active, waiting: waiting.length, limit: LIMIT });
  if (!authorized(req)) return fail(res, 401, "unauthorized", "bad token");
  if (req.method === "GET" && req.url === "/v1/models") {
    return send(res, 200, { object: "list", data: [{ id: "hy4flash-free", object: "model" }] });
  }
  if (req.method !== "POST" || req.url !== "/v1/chat/completions") return fail(res, 404, "not_found", "not found");
  let body;
  try {
    const chunks = [];
    let n = 0;
    for await (const c of req) { n += c.length; if (n > 2 * 1024 * 1024) throw new Error("too large"); chunks.push(c); }
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return fail(res, 400, "invalid_request", "body must be JSON under 2 MB");
  }
  const messages = messagesOf(body);
  if (!messages) return fail(res, 400, "invalid_request", "one optional system and one user message, text only");
  await acquire();
  try {
    const r = await forward(messages);
    res.writeHead(r.status, { "content-type": "application/json" });
    res.end(r.text);
  } catch (e) {
    fail(res, 502, "gateway_unreachable", String(e?.cause?.code ?? e?.message ?? e).slice(0, 200));
  } finally {
    release();
  }
}).listen(PORT, "0.0.0.0", () => console.log(JSON.stringify({ listening: PORT, upstreams: UPSTREAMS.map((u) => u.model), limit: LIMIT })));
