import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { parseGsmArenaBrandModels, parseGsmArenaUserOpinions } from "../ingest/gsmarena-reviews.ts";
import { parseLemmySearch } from "../ingest/lemmy-adapter.ts";
import { fetchRedditOAuthListing } from "../ingest/reddit-oauth.ts";

test("GSMArena brand model list and user-thread opinions parse cleanly as UGC without fabricating reach", () => {
  const brandHtml = `
    <div class="makers"><ul>
      <li><a href="ulefone_armor_28_ultra-13705.php"><img src="x.jpg"><strong><span>Ulefone Armor 28 Ultra</span></strong></a></li>
      <li><a href="ulefone-phones-124.php"><span>All</span></a></li>
    </ul></div>`;
  const models = parseGsmArenaBrandModels(brandHtml, 5);
  assert.equal(models.length, 1);
  assert.equal(models[0]!.reviewUrl, "https://www.gsmarena.com/ulefone_armor_28_ultra-reviews-13705.php");

  const reviewHtml = `
    <div class="user-thread" id="c12345">
      <ul><li class="uname"><b>OutdoorMax</b></li><li class="upost"><time>10 Dec 2026</time></li></ul>
      <p class="uopin"><span class="uinreply">Quote ignored</span>Ulefone Armor 28 Ultra battery lasts 4 days easily but is quite heavy in pocket.</p>
    </div>`;
  const opinions = parseGsmArenaUserOpinions(reviewHtml, {
    pageUrl: "https://www.gsmarena.com/ulefone_armor_28_ultra-reviews-13705.php",
    brand: "ulefone",
    modelTitle: "Ulefone Armor 28 Ultra",
  });
  assert.equal(opinions.length, 1);
  assert.equal(opinions[0]!.contentOrigin, "ugc");
  assert.equal(opinions[0]!.reachMetrics, null);
  assert.match(opinions[0]!.bodyOriginal, /battery lasts 4 days/);
});

test("Lemmy public search parses posts and comments as UGC", () => {
  const items = parseLemmySearch({
    comments: [
      {
        comment: {
          id: 901,
          ap_id: "https://lemmy.world/comment/901",
          content: "My Blackview BV9300 Pro survived falling onto concrete twice without damage.",
          published: "2026-12-12T08:00:00Z",
        },
        creator: { name: "rugged_fan" },
        post: { name: "Best rugged phones 2026" },
        counts: { score: 8, child_count: 2 },
      },
    ],
  });
  assert.equal(items.length, 1);
  assert.equal(items[0]!.platform, "Lemmy");
  assert.equal(items[0]!.contentOrigin, "ugc");
  assert.equal(items[0]!.mediaGroup, "social");
});

test("Reddit OAuth returns missing_credential cleanly when unset and authenticates via client_credentials when configured", async () => {
  const missing = await fetchRedditOAuthListing({ path: "/r/ulefone/new", config: null });
  assert.equal(missing.status, "missing_credential");

  let sawAuthHeader = "";
  const srv = createServer((req, res) => {
    if (req.url === "/api/v1/access_token" && req.method === "POST") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ access_token: "mock_token_xyz", token_type: "bearer" }));
      return;
    }
    sawAuthHeader = String(req.headers.authorization ?? "");
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({
      data: {
        children: [
          {
            kind: "t3",
            data: {
              id: "rd1",
              title: "Ulefone Armor 28 Ultra review",
              selftext: "Great battery life on Ulefone Armor 28 Ultra after a week.",
              permalink: "/r/ulefone/comments/rd1/review/",
              author: "alice",
              created_utc: 1765700000,
              score: 12,
              num_comments: 4,
            },
          },
        ],
      },
    }));
  });
  await new Promise<void>((resolve) => srv.listen(0, "127.0.0.1", resolve));
  const { port } = srv.address() as AddressInfo;

  try {
    const res = await fetchRedditOAuthListing({
      path: "/r/ulefone/new?limit=10",
      config: { clientId: "cid", clientSecret: "csec", userAgent: "test-agent/1.0" },
      tokenUrl: `http://127.0.0.1:${port}/api/v1/access_token`,
      apiBaseUrl: `http://127.0.0.1:${port}`,
    });
    assert.equal(res.status, "ok");
    if (res.status === "ok") {
      assert.equal(res.items.length, 1);
      assert.equal(sawAuthHeader, "Bearer mock_token_xyz");
    }
  } finally {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
});
