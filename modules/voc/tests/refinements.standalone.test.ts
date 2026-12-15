import assert from "node:assert/strict";
import test from "node:test";
import { computeTransparentReach, mediaGroupForChannel, normalizeChannelFilter } from "../ingest/types.ts";
import { parseRedditListing } from "../ingest/l1-adapters.ts";
import { parseLemmySearch } from "../ingest/lemmy-adapter.ts";
import { parseGsmArenaUserOpinions } from "../ingest/gsmarena-reviews.ts";
import {
  isExpectationGap,
  selectRepresentativeQuote,
  sortQ5GapItems,
  type Q5GapRow,
} from "../aggregate/questions.ts";
import { buildVocUrlSearch, parseVocUrlFilters } from "../web/url-filters.ts";

test("defect 1: Reddit and community/forum channels are strictly separated and both remain social", () => {
  const redditItems = parseRedditListing({
    data: {
      children: [
        {
          kind: "t3",
          data: {
            id: "r1",
            title: "Ulefone Armor 24 battery impressions",
            selftext: "My Ulefone Armor 24 lasts almost five days of heavy outdoor GPS use.",
            permalink: "/r/ruggedphones/comments/r1/armor24/",
            author: "hiker1",
            created_utc: 1760000000,
            score: 12,
            num_comments: 4,
          },
        },
      ],
    },
  });
  assert.equal(redditItems.length, 1);
  assert.equal(redditItems[0]!.channelCategory, "Reddit");
  assert.equal(mediaGroupForChannel(redditItems[0]!.channelCategory), "social");

  const lemmyItems = parseLemmySearch({
    posts: [
      {
        post: {
          id: 101,
          ap_id: "https://lemmy.world/post/101",
          name: "Oukitel WP35 battery test",
          body: "Oukitel WP35 gives me four days of battery life on hiking trips.",
          published: "2026-12-10T10:00:00Z",
        },
        creator: { name: "trail_user" },
        counts: { score: 8, comments: 3 },
      },
    ],
  });
  assert.equal(lemmyItems.length, 1);
  assert.equal(lemmyItems[0]!.channelCategory, "海外社区/论坛");
  assert.equal(mediaGroupForChannel(lemmyItems[0]!.channelCategory), "social");
  assert.ok(!lemmyItems[0]!.channelCategory.includes("Reddit"));

  const gsmItems = parseGsmArenaUserOpinions(
    `<div class="user-thread" id="c1"><li class="uname2">Bob</li><time>10 Dec 2026</time><p class="uopin">Doogee V40 Pro thermal camera works great for inspecting electrical panels.</p></div>`,
    { pageUrl: "https://www.gsmarena.com/doogee_v40_pro-reviews-1.php", brand: "doogee", modelTitle: "Doogee V40 Pro" },
  );
  assert.equal(gsmItems.length, 1);
  assert.equal(gsmItems[0]!.channelCategory, "海外社区/论坛");
  assert.equal(mediaGroupForChannel(gsmItems[0]!.channelCategory), "social");

  assert.equal(normalizeChannelFilter("community"), "海外社区/论坛");
  assert.equal(normalizeChannelFilter("reddit"), "Reddit");
  assert.equal(computeTransparentReach("海外社区/论坛", { score: 10, numComments: 2, isMainPost: true }).reachBasis, "engagement_est");
  assert.equal(computeTransparentReach("Reddit", { score: 10, numComments: 2, isMainPost: true }).reachBasis, "engagement_est");
});

test("defect 2a: Q1 representative quote filters short/noise quotes and prefers substantive product quotes", () => {
  const picked = selectRepresentativeQuote([
    "Bootloops.",
    "I somehow skipped over the title.",
    "Ulefone Armor 24 Pro battery lasts five days, but the firmware updates are slow and bloatware is annoying.",
  ]);
  assert.equal(
    picked,
    "Ulefone Armor 24 Pro battery lasts five days, but the firmware updates are slow and bloatware is annoying.",
  );

  const pickedChinese = selectRepresentativeQuote([
    "I adore mine.",
    "夜视和热成像在夜间巡检很清晰，但机身重量偏沉放口袋坠手。",
  ]);
  assert.equal(pickedChinese, "夜视和热成像在夜间巡检很清晰，但机身重量偏沉放口袋坠手。");
});

test("defect 2b: Q5 sorts strictly P0 -> P1 -> P2 by count desc and sinks other_general to the bottom", () => {
  const mk = (topicKey: string, priority: "P0" | "P1" | "P2", total: number): Q5GapRow => ({
    topicKey,
    labelZh: topicKey,
    gapType: "competitor_unmet_need",
    priority,
    totalCompetitorMentions: total,
    denominator: 30,
    pct: Number(((total / 30) * 100).toFixed(1)),
    lowSample: true,
    byCompetitor: { blackview: 1, oukitel: total - 1, doogee: 0 },
    ownPositiveCount: 0,
    ownNegativeCount: 2,
    sampleQuote: "Sample substantive quote for battery and weight.",
  });

  const sorted = sortQ5GapItems([
    mk("battery_life", "P1", 8),
    mk("other_general", "P0", 12),
    mk("weight_bulk", "P0", 5),
    mk("bloatware_apps", "P0", 4),
    mk("display_screen", "P2", 2),
    mk("durability_rugged", "P1", 6),
  ]);

  assert.deepEqual(
    sorted.map((x) => `${x.priority}:${x.topicKey}`),
    [
      "P0:weight_bulk",
      "P0:bloatware_apps",
      "P1:battery_life",
      "P1:durability_rugged",
      "P2:display_screen",
      "P0:other_general",
    ],
  );
});

test("defect 2c: Q3 expectationGap requires postNegPct - preFocusPct >= 5pp or postNeg >= 2 with preFocus = 0", () => {
  // 购前 37.5% vs 购后负面 22.2% -> 购后负面更低，不应标预期落差
  assert.equal(isExpectationGap({ preCount: 3, preDenom: 8, postCount: 4, postDenom: 18 }), false);
  // 购前 12.5% vs 购后负面 27.8% -> 差值 +15.3pp >= 5pp，应标预期落差
  assert.equal(isExpectationGap({ preCount: 1, preDenom: 8, postCount: 5, postDenom: 18 }), true);
  // 购前 0 条、购后负面 2 条 -> 应标预期落差
  assert.equal(isExpectationGap({ preCount: 0, preDenom: 8, postCount: 2, postDenom: 18 }), true);
  // 购前 0 条、购后负面仅 1 条 -> 不标预期落差
  assert.equal(isExpectationGap({ preCount: 0, preDenom: 8, postCount: 1, postDenom: 18 }), false);
  // 购前 12.5% vs 购后负面 16.7% -> 差值 +4.2pp < 5pp，不标预期落差
  assert.equal(isExpectationGap({ preCount: 1, preDenom: 8, postCount: 3, postDenom: 18 }), false);
});

test("defect 3: /voc URL query filters parse and serialize cleanly without breaking sample=reddit", () => {
  const parsed = parseVocUrlFilters("?brand=Doogee&country=de&channel=community&granularity=weeks&modelId=doogee_v40_pro");
  assert.deepEqual(parsed, {
    brand: "doogee",
    modelId: "doogee_v40_pro",
    country: "DE",
    channel: "海外社区/论坛",
    granularity: "week",
  });

  const serialized = buildVocUrlSearch(parsed);
  assert.equal(serialized, "?brand=doogee&modelId=doogee_v40_pro&country=DE&channel=community&granularity=weeks");

  const roundTrip = parseVocUrlFilters(serialized);
  assert.deepEqual(roundTrip, parsed);

  // 保留 sample=reddit 且空筛选时清理过滤参数
  const keepSample = buildVocUrlSearch(
    { brand: "", modelId: "", country: "", channel: "", granularity: "day" },
    "?sample=reddit&brand=ulefone",
  );
  assert.equal(keepSample, "?sample=reddit");
});
