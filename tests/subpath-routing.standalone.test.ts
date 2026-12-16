// 子路径（/rugged-intel）路由、双前缀兼容、压缩静态资源、安全头与前端路径助手自动化测试。
import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { after, before, test } from "node:test";
import {
  APP_BASE_PATH,
  APP_BASE_SLASH,
  canonicalizeBasePath,
  hasBasePath,
  rewriteRootPathsInHtml,
  stripBasePath,
  withBasePath,
  withBasePathInSrcSet,
} from "../apps/web/app/lib/base-path.ts";
import { buildVocUrlSearch } from "../modules/voc/web/url-filters.ts";
import { startWebServer, type WebServer } from "../apps/web/tests/web-server.ts";

const EMPTY_TIMELINE = {
  filters: { channel: "all", category: null, tag: null },
  cards: [],
  nextCursor: null,
  hot: null,
  dayCounts: {},
};

const MOCK_VOC_OVERVIEW = {
  summary: { totalMentions: 10, uniqueModels: 2, positivePct: 60, negativePct: 20 },
  filters: { brands: ["Ulefone"], models: [], countries: ["US"], channels: ["Reddit"] },
  mentionsByCategories: [],
};

let web: WebServer;
const seenApiPaths: string[] = [];

const api = createServer((req, res) => {
  const url = req.url ?? "/";
  seenApiPaths.push(url);
  if (url.startsWith("/api/health")) {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ ok: true, release: "test-subpath" }));
  }
  if (url.startsWith("/api/hub/status")) {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ ok: true, source: "mock" }));
  }
  if (url.startsWith("/api/site/meta")) {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ changelogVersion: "2026-12-16T09:50" }));
  }
  if (url.startsWith("/api/site/timeline")) {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(EMPTY_TIMELINE));
  }
  if (url.startsWith("/api/voc/overview")) {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(MOCK_VOC_OVERVIEW));
  }
  if (url.startsWith("/api/auth/login")) {
    res.writeHead(302, { Location: "/admin/login?return=%2Fadmin" });
    return res.end();
  }
  if (url.startsWith("/api/admin/me")) {
    res.writeHead(401, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ code: "unauthorized" }));
  }
  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ code: "not_found", url }));
});

before(async () => {
  web = await startWebServer(api);
});

after(async () => {
  await web?.stop();
});

test("base-path 路径助手与 VoC URL 筛选前缀保持", () => {
  assert.equal(APP_BASE_PATH, "/rugged-intel");
  assert.equal(APP_BASE_SLASH, "/rugged-intel/");
  assert.equal(hasBasePath("/rugged-intel"), true);
  assert.equal(hasBasePath("/rugged-intel/voc"), true);
  assert.equal(hasBasePath("/voc"), false);

  assert.equal(withBasePath("/"), "/rugged-intel/");
  assert.equal(withBasePath("/api/health"), "/rugged-intel/api/health");
  assert.equal(withBasePath("/rugged-intel/api/health"), "/rugged-intel/api/health");
  assert.equal(withBasePath("https://example.com/a"), "https://example.com/a");
  assert.equal(withBasePath("//cdn.example.com/a.js"), "//cdn.example.com/a.js");

  assert.equal(stripBasePath("/rugged-intel"), "/");
  assert.equal(stripBasePath("/rugged-intel/"), "/");
  assert.equal(stripBasePath("/rugged-intel/voc"), "/voc");
  assert.equal(stripBasePath("/voc"), "/voc");

  assert.equal(canonicalizeBasePath("/rugged-intel"), "/rugged-intel/");
  assert.equal(canonicalizeBasePath("/rugged-intel/"), null);
  assert.equal(canonicalizeBasePath("/rugged-intel/voc"), null);
  assert.equal(canonicalizeBasePath("/rugged-intel//"), "/rugged-intel/");
  assert.equal(canonicalizeBasePath("/rugged-intel//voc"), "/rugged-intel/voc");
  assert.equal(canonicalizeBasePath("/rugged-intel/rugged-intel"), "/rugged-intel/");
  assert.equal(canonicalizeBasePath("/rugged-intel/rugged-intel/"), "/rugged-intel/");
  assert.equal(canonicalizeBasePath("/rugged-intel/rugged-intel/voc"), "/rugged-intel/voc");
  assert.equal(canonicalizeBasePath("/rugged-intel/rugged-intel/rugged-intel/seller-launches"), "/rugged-intel/seller-launches");
  assert.equal(canonicalizeBasePath("/voc"), null);

  assert.equal(
    withBasePathInSrcSet("/api/img-proxy?u=1 320w, /rugged-intel/api/img-proxy?u=2 640w"),
    "/rugged-intel/api/img-proxy?u=1 320w, /rugged-intel/api/img-proxy?u=2 640w",
  );
  assert.equal(
    rewriteRootPathsInHtml('<img src="/api/img-proxy?u=1" srcset="/api/img-proxy?u=1 320w"><a href="/items/1">x</a>'),
    '<img src="/rugged-intel/api/img-proxy?u=1" srcset="/rugged-intel/api/img-proxy?u=1 320w"><a href="/rugged-intel/items/1">x</a>',
  );

  // VoC URL 筛选同步时保持 `/rugged-intel/voc` 前缀
  const nextSearch = buildVocUrlSearch(
    { brand: "Ulefone", modelId: "", country: "US", channel: "", granularity: "week" },
    "?embed=hub&theme=light",
  );
  const nextUrl = `${withBasePath(stripBasePath("/rugged-intel/voc"))}${nextSearch}`;
  assert.match(nextUrl, /^\/rugged-intel\/voc\?/);
  assert.match(nextUrl, /embed=hub/);
  assert.match(nextUrl, /brand=Ulefone/);
});

test("GET /rugged-intel/ 返回 200，HTML 资源与链接带 /rugged-intel 前缀且无 iframe 冲突头", async () => {
  const res = await fetch(`${web.origin}/rugged-intel/?embed=hub&theme=light`, { redirect: "manual" });
  assert.equal(res.status, 200);
  const xfo = res.headers.get("x-frame-options");
  assert.ok(!xfo || !/deny/i.test(xfo), `unexpected X-Frame-Options: ${xfo}`);
  const csp = res.headers.get("content-security-policy");
  assert.ok(!csp || !/frame-ancestors\s+'none'/i.test(csp), `unexpected CSP: ${csp}`);

  const html = await res.text();
  assert.match(html, /\/rugged-intel\/assets\//);
  assert.match(html, /href="\/rugged-intel\/favicon\.ico"/);
  assert.match(html, /href="\/rugged-intel\/manifest\.webmanifest"/);
  assert.match(html, /href="\/rugged-intel\/feed\.xml"/);
});

test("/rugged-intel/assets/* 返回 200 且正确支持 Brotli 与 Gzip 压缩", async () => {
  const assetsDir = path.resolve(import.meta.dirname, "../apps/web/build/client/assets");
  const files = await readdir(assetsDir);
  const jsAsset = files.find((f) => f.startsWith("root-") && f.endsWith(".js"));
  const cssAsset = files.find((f) => f.startsWith("root-") && f.endsWith(".css"));
  assert.ok(jsAsset && cssAsset, "expected built root JS and CSS assets");

  for (const asset of [jsAsset, cssAsset]) {
    const brRes = await fetch(`${web.origin}/rugged-intel/assets/${asset}`, {
      headers: { "accept-encoding": "br, gzip" },
    });
    assert.equal(brRes.status, 200, asset);
    assert.equal(brRes.headers.get("content-encoding"), "br", asset);
    assert.match(brRes.headers.get("cache-control") ?? "", /immutable/);

    const gzRes = await fetch(`${web.origin}/rugged-intel/assets/${asset}`, {
      headers: { "accept-encoding": "gzip" },
    });
    assert.equal(gzRes.status, 200, asset);
    assert.equal(gzRes.headers.get("content-encoding"), "gzip", asset);

    // 旧缓存兜底路径 `/assets/*` 仍可访问
    const legacyRes = await fetch(`${web.origin}/assets/${asset}`, {
      headers: { "accept-encoding": "br" },
    });
    assert.equal(legacyRes.status, 200, `legacy ${asset}`);
  }
});

test("React Router single-fetch /rugged-intel/_.data 返回 200", async () => {
  const res = await fetch(`${web.origin}/rugged-intel/_.data`, { redirect: "manual" });
  assert.equal(res.status, 200);
});

test("API 代理双前缀兼容：/rugged-intel/api/* 与 /api/* 均返回 200，且 3xx Location 留在子路径内", async () => {
  for (const p of [
    "/rugged-intel/api/health",
    "/api/health",
    "/rugged-intel/api/hub/status",
    "/api/hub/status",
    "/rugged-intel/api/voc/overview",
    "/api/voc/overview",
  ]) {
    const res = await fetch(`${web.origin}${p}`, { redirect: "manual" });
    assert.equal(res.status, 200, p);
  }

  // `/rugged-intel/api/auth/login` 上游返回 302 `/admin/login?...`，代理层重写为 `/rugged-intel/admin/login?...`
  const authRes = await fetch(`${web.origin}/rugged-intel/api/auth/login?return=%2Fadmin`, { redirect: "manual" });
  assert.equal(authRes.status, 302);
  assert.equal(authRes.headers.get("location"), "/rugged-intel/admin/login?return=%2Fadmin");

  // `/rugged-intel/admin` 未登录时经 React Router redirect 自动补单层 `/rugged-intel` 前缀，不出现双拼
  const adminRes = await fetch(`${web.origin}/rugged-intel/admin`, { redirect: "manual" });
  assert.equal(adminRes.status, 302);
  assert.equal(adminRes.headers.get("location"), "/rugged-intel/api/auth/login?return=%2Fadmin");
});

test("向下兼容 302 跳转：保留 query string 且无重定向循环", async () => {
  const cases: Array<[string, string]> = [
    ["/?embed=hub&theme=light", "/rugged-intel/?embed=hub&theme=light"],
    ["/rugged-intel?embed=hub&theme=light", "/rugged-intel/?embed=hub&theme=light"],
    ["/voc?brand=Ulefone", "/rugged-intel/voc?brand=Ulefone"],
    ["/specs?embed=hub&theme=dark", "/rugged-intel/specs?embed=hub&theme=dark"],
    ["/seller-launches?embed=hub", "/rugged-intel/seller-launches?embed=hub"],
  ];

  for (const [from, expectedLocation] of cases) {
    const res = await fetch(`${web.origin}${from}`, { redirect: "manual" });
    assert.equal(res.status, 302, from);
    assert.equal(res.headers.get("location"), expectedLocation, from);
    // 确保目标地址不再 302 回自身（无循环）
    assert.ok(expectedLocation.startsWith("/rugged-intel/"), from);
  }
});

test("重复前缀与多余斜杠 302 规范化重定向并保留 query string，跟随后返回 200", async () => {
  const cases: Array<[string, string]> = [
    ["/rugged-intel/rugged-intel", "/rugged-intel/"],
    ["/rugged-intel/rugged-intel/?embed=hub&theme=light&palette=a", "/rugged-intel/?embed=hub&theme=light&palette=a"],
    ["/rugged-intel/rugged-intel/voc?brand=Ulefone&embed=hub", "/rugged-intel/voc?brand=Ulefone&embed=hub"],
    ["/rugged-intel/rugged-intel/rugged-intel/seller-launches?embed=hub", "/rugged-intel/seller-launches?embed=hub"],
    ["/rugged-intel//?embed=hub&theme=light", "/rugged-intel/?embed=hub&theme=light"],
    ["/rugged-intel//voc?embed=hub", "/rugged-intel/voc?embed=hub"],
  ];

  for (const [from, expectedLocation] of cases) {
    const res = await fetch(`${web.origin}${from}`, { redirect: "manual" });
    assert.equal(res.status, 302, from);
    assert.equal(res.headers.get("location"), expectedLocation, from);
    assert.equal(canonicalizeBasePath(expectedLocation.split("?")[0]!), null, `idempotent ${expectedLocation}`);
  }

  // 跟随重定向后应直达首页 200，而不是 404
  const followed = await fetch(`${web.origin}/rugged-intel/rugged-intel/?embed=hub&theme=light&palette=a`);
  assert.equal(followed.status, 200);
  const html = await followed.text();
  assert.match(html, /sameOriginHub/);
  assert.match(html, /query\.get\('palette'\)/);
});

test("真实 404 兜底页仍注入中台同源 embed 主题引导脚本", async () => {
  const res = await fetch(`${web.origin}/rugged-intel/not-a-real-route-xyz?embed=hub&theme=light&palette=a`, { redirect: "manual" });
  assert.equal(res.status, 404);
  const html = await res.text();
  assert.match(html, /找不到这个页面/);
  assert.match(html, /sameOriginHub/);
  assert.match(html, /query\.get\('palette'\)/);
});
