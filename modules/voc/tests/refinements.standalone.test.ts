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
import { bucketOf, bucketRangeUtc } from "../aggregate/query.ts";
import {
  aggregateActionDirections,
  aggregateModelBreakdown,
  inferActionDirection,
} from "../extract/directions.ts";
import { buildVocUrlSearch, parseVocUrlFilters } from "../web/url-filters.ts";
import {
  attributionLevelLabel,
  modelChipView,
  directionTone,
  shanghaiPeriod,
  channelDisplayLabel,
  contentOriginLabel,
  formatBucketAxisLabel,
  formatBucketFullDateZh,
  ingestModeLabel,
  pendingReasonLabel,
  priorityLabel,
  sentimentLabel,
} from "../web/types.ts";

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
    models: [],
    directions: [],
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

test("chinese-first display labels map standard channels and badges without breaking backend filter keys", () => {
  assert.equal(channelDisplayLabel("YouTube"), "视频平台 (YouTube)");
  assert.equal(channelDisplayLabel("News"), "科技媒体 (News)");
  assert.equal(channelDisplayLabel("Reddit"), "社区论坛 (Reddit)");
  assert.equal(channelDisplayLabel("Social media"), "社交媒体 (Social)");
  assert.equal(channelDisplayLabel("Social"), "社交媒体 (Social)");
  assert.equal(channelDisplayLabel("Blogs"), "科技博客 (Blogs)");
  assert.equal(channelDisplayLabel("Web"), "公开网页 (Web)");
  assert.equal(channelDisplayLabel("Videos"), "视频平台 (Videos)");
  assert.equal(channelDisplayLabel("海外社区/论坛"), "海外社区/论坛");
  // 大小写兼容与未知值透传
  assert.equal(channelDisplayLabel("youtube"), "视频平台 (YouTube)");
  assert.equal(channelDisplayLabel("GSMArena"), "GSMArena");

  // 后端过滤键与 URL 查询参数保持 100% 兼容
  assert.equal(normalizeChannelFilter("YouTube"), "YouTube");
  assert.equal(normalizeChannelFilter("News"), "News");
  assert.equal(normalizeChannelFilter("Reddit"), "Reddit");
  assert.equal(normalizeChannelFilter("海外社区/论坛"), "海外社区/论坛");

  // 优先级、情感、归属置信度、来源类型与后台导入标签
  assert.equal(priorityLabel("P0"), "P0 核心差距");
  assert.equal(priorityLabel("P1"), "P1 重点优化");
  assert.equal(priorityLabel("P2"), "P2 常规关注");
  assert.equal(sentimentLabel("positive", true), "正面 (Positive)");
  assert.equal(sentimentLabel("negative", true), "负面 (Negative)");
  assert.equal(sentimentLabel("neutral", true), "中性 (Neutral)");
  assert.equal(sentimentLabel("mixed", true), "混合 (Mixed)");
  assert.equal(attributionLevelLabel("model_exact"), "精确型号 (model_exact)");
  assert.equal(attributionLevelLabel("brand_only"), "品牌归属 (brand_only)");
  assert.equal(attributionLevelLabel("pending"), "待核 (pending)");
  assert.equal(contentOriginLabel("ugc"), "用户原声 (UGC)");
  assert.equal(contentOriginLabel("media_review"), "第三方媒体");
  assert.equal(contentOriginLabel("brand_official"), "品牌官方");
  assert.equal(ingestModeLabel("api"), "接口采集 (API)");
  assert.equal(pendingReasonLabel("mixed_listing"), "混评疑似 (mixed_listing)");
});

test("yearly granularity bucketing, URL round-trip, and year-aware X-axis/tooltip formatting", () => {
  assert.equal(bucketOf("2024-06-15", "year"), "2024");
  assert.equal(bucketOf("2026-12-16", "year"), "2026");
  assert.equal(bucketOf("2025-01-08", "month"), "2025-01");

  const yrRange = bucketRangeUtc("2025", "year");
  assert.deepEqual(yrRange, {
    start: "2025-01-01T00:00:00.000Z",
    end: "2026-01-01T00:00:00.000Z",
  });

  // URL 按年参数往返解析
  const parsedYear = parseVocUrlFilters("?granularity=years&brand=ulefone");
  assert.equal(parsedYear.granularity, "year");
  assert.equal(buildVocUrlSearch(parsedYear), "?brand=ulefone&granularity=years");

  // X 轴标签强制携带年份，消除跨年歧义
  assert.equal(formatBucketAxisLabel("2024-06", "month"), "2024-06");
  assert.equal(formatBucketAxisLabel("2025-01", "month"), "2025-01");
  assert.equal(formatBucketAxisLabel("2026", "year"), "2026年");
  assert.equal(formatBucketAxisLabel("2025-12-20", "day", { compactYear: true }), "25-12-20");
  assert.equal(formatBucketAxisLabel("2025-12-20", "day", { compactYear: false }), "2025-12-20");

  // Tooltip 完整中文日期含年份
  assert.equal(formatBucketFullDateZh("2026", "year"), "2026年");
  assert.equal(formatBucketFullDateZh("2025-01", "month"), "2025年1月");
  assert.equal(formatBucketFullDateZh("2026-12-14", "week"), "2026年12月14日 所在周");
  assert.equal(formatBucketFullDateZh("2026-12-16", "day"), "2026年12月16日");
});

test("model breakdown chips distinguish model_exact vs brand_only without fabricating models", () => {
  const chips = aggregateModelBreakdown([
    { feedbackId: "f1", brand: "ulefone", brandLabel: "Ulefone", modelId: "ulefone_armor_24", modelName: "Armor 24" },
    { feedbackId: "f1", brand: "ulefone", brandLabel: "Ulefone", modelId: "ulefone_armor_24", modelName: "Armor 24" }, // 同条去重
    { feedbackId: "f2", brand: "ulefone", brandLabel: "Ulefone", modelId: "ulefone_armor_24", modelName: "Armor 24" },
    { feedbackId: "f3", brand: "oukitel", brandLabel: "Oukitel", modelId: "oukitel_wp30_pro", modelName: "WP30 Pro" },
    { feedbackId: "f4", brand: "ulefone", brandLabel: "Ulefone", modelId: null, modelName: null },
    { feedbackId: "f5", brand: "ulefone", brandLabel: "Ulefone", modelId: null, modelName: null },
  ]);

  assert.equal(chips.length, 3);
  assert.deepEqual(
    chips.map((c) => `${c.label}:${c.count}:${c.isBrandOnly ? "brand_only" : "exact"}`),
    [
      "Armor 24:2:exact",
      "WP30 Pro:1:exact",
      "品牌泛指 (Ulefone):2:brand_only",
    ],
  );
});

test("action direction engine derives actionable arrows from real evidence and never fabricates unspecified directions", () => {
  // weight_bulk: 准确区分「减轻重量/做薄」vs「接受厚重换大电池/防护」
  const lighter = inferActionDirection({
    topicKey: "weight_bulk",
    action: "improve",
    quote: "way too bulky for most people, PITA to carry around",
    summaryZh: "用户认为机身过于笨重，日常携带不便。",
  });
  assert.equal(lighter.arrow, "↓");
  assert.equal(lighter.labelZh, "减轻机身重量/做薄");

  const acceptHeavy = inferActionDirection({
    topicKey: "weight_bulk",
    polarity: "positive",
    quote: "It is heavy, but worth the weight for the massive battery and solid feel",
    summaryZh: "用户表示虽然偏重但为了大电池接受厚重，手感扎实。",
  });
  assert.equal(acceptHeavy.arrow, "↑");
  assert.equal(acceptHeavy.labelZh, "接受厚重换大电池/防护");

  // os_update_stability / bloatware_apps / battery_life
  const osUpdate = inferActionDirection({
    topicKey: "os_update_stability",
    action: "improve",
    quote: "they never update the OS and many of these devices will not get updates",
  });
  assert.equal(osUpdate.arrow, "↑");
  assert.equal(osUpdate.labelZh, "加快系统与安全补丁更新");

  const bloat = inferActionDirection({
    topicKey: "bloatware_apps",
    action: "remove",
    quote: "preinstalled malware on devices",
  });
  assert.equal(bloat.arrow, "↓");
  assert.equal(bloat.labelZh, "精简预装应用/移除广告与隐患");

  // 无明确方向线索时如实归入「未指明具体方向」，严禁虚构
  const unspec = inferActionDirection({
    topicKey: "other_general",
    quote: "I bought this last week.",
    summaryZh: "用户上周购入该设备。",
  });
  assert.equal(unspec.key, "unspecified");
  assert.equal(unspec.labelZh, "未指明具体方向");

  // 聚合排序：具体方向按计数降序，「未指明具体方向」沉底
  const agg = aggregateActionDirections([
    { topicKey: "weight_bulk", quote: "way too bulky" },
    { topicKey: "weight_bulk", quote: "Carrying the thing was a pain" },
    { topicKey: "weight_bulk", quote: "just mentioning it" },
    { topicKey: "weight_bulk", polarity: "positive", quote: "worth the weight for battery" },
  ]);
  assert.deepEqual(
    agg.map((d) => `${d.arrow}${d.labelZh}:${d.count}`),
    [
      "↓减轻机身重量/做薄:2",
      "↑接受厚重换大电池/防护:1",
      "•未指明具体方向:1",
    ],
  );
});

test("机型展开后展示完整原始分组，收起后仍可区分具体机型与品牌泛指", () => {
  const models = aggregateModelBreakdown(Array.from({ length: 7 }, (_, i) => ({
    feedbackId: String(i), brand: "ulefone", brandLabel: "Ulefone",
    modelId: i ? String(i) : null, modelName: i ? "型号 " + i : null,
  })));
  const collapsed = modelChipView(models, false);
  assert.equal(collapsed.visible.length, 5);
  assert.equal(collapsed.more, 2);
  assert.equal(collapsed.visible.every(chip => !chip.isBrandOnly), true);
  assert.deepEqual(modelChipView(models, true).visible, models);
  assert.equal(modelChipView(models, true).visible.at(-1)?.isBrandOnly, true);
  assert.equal(modelChipView(models.slice(0, 4), false).more, 0);
});

test("方向语义逐一对应原始箭头，不对未指明的反馈补作判断", () => {
  assert.equal(directionTone("↓"), "reduce");
  assert.equal(directionTone("↑"), "increase");
  assert.equal(directionTone("⚡"), "alert");
  assert.equal(directionTone("•"), "neutral");
});

test("趋势浮层以东八区展示真实统计区间，跨年和闰月不偏移", () => {
  assert.equal(shanghaiPeriod("2025-12-31", "day"), "2025-12-31 08:00 至 2026-01-01 08:00");
  assert.equal(shanghaiPeriod("2024-02", "month"), "2024-02-01 08:00 至 2024-03-01 08:00");
  assert.equal(shanghaiPeriod("2026", "year"), "2026-01-01 08:00 至 2027-01-01 08:00");
});
