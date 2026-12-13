// Relevance rewrites must keep every term mandatory across direct/body fields, retain the
// title and whole-company boosts, deduplicate company/text matches, and preserve filters,
// release scope, literal LIKE characters, tie ordering and empty-page totals.
import { tag } from "./setup.ts";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { closeDb, sql } from "@aihot/backend/db";
import { loadPool, publicMatchCondition, searchTerms } from "@aihot/backend/publication/pool";

const T = `relevance-${tag()}`;
const now = new Date("2026-01-01T12:00:00Z");
const id = (suffix: string) => `${T}-${suffix}`;
const query = (q: string) => ({ channel: "all" as const, category: null, tag: null, tab: "relevance" as const, q, now });
after(closeDb);
before(async () => {
  await sql`INSERT INTO sources (id, name, kind, tier) VALUES (${T}, ${T}, 'rss', 'T1')`;
});

async function add(suffix: string, direct: string, body: string, options: {
  title?: string; age?: number; channel?: "news" | "x"; category?: "new-devices" | "industry"; tags?: string[];
  visibility?: string; eligible?: boolean; future?: boolean; noSearchRow?: boolean;
} = {}) {
  const at = new Date(+now - (options.age ?? 60) * 1000);
  await sql`INSERT INTO articles (id, source_id, identity_key, url, title, discovered_at, timeline_at)
    VALUES (${id(suffix)}, ${T}, ${id(suffix)}, ${`https://example.org/${id(suffix)}`}, ${options.title ?? "neutral"}, ${at}, ${at})`;
  await sql`INSERT INTO publications (article_id, title, source_id, channel, category, tags, url, discovered_at, timeline_at, sort_at,
    selected, eligible, visibility, visible_after, search_text)
    VALUES (${id(suffix)}, ${options.title ?? "neutral"}, ${T}, ${options.channel ?? "news"}, ${options.category ?? "new-devices"}, ${options.tags ?? []},
      ${`https://example.org/${id(suffix)}`}, ${at}, ${at}, ${at}, ${options.future ?? false}, ${options.eligible ?? true},
      ${options.visibility ?? "public"}, ${options.future ? new Date(+now + 60_000) : at}, ${direct})`;
  if (!options.noSearchRow) await sql`INSERT INTO pool_search (article_id, direct, body) VALUES (${id(suffix)}, ${direct}, ${body})`;
}

test("short and multi-term relevance keep cross-field AND and deterministic score ties", async () => {
  await add("title", "zx qy", "zx qy", { title: "ZX QY", age: 100 });
  await add("cross-a", "zx", "qy", { age: 50 });
  await add("cross-z", "zx", "qy", { age: 50 });
  await add("body", "", "zx qy", { age: 1 });
  await add("partial", "zx", "zx", { age: 10 });
  await add("withdrawn", "zx qy", "zx qy", { visibility: "withdrawn" });
  await add("future", "zx qy", "zx qy", { future: true });
  await add("ineligible", "zx qy", "zx qy", { eligible: false });
  const multi = await loadPool(query("zx qy"));
  assert.deepEqual(multi.items.map(item => item.id), ["title", "cross-z", "cross-a", "body"].map(id));
  assert.equal(multi.total, 4);
  const single = await loadPool(query("zx"));
  assert.deepEqual(single.items.map(item => item.id), ["title", "partial", "cross-z", "cross-a", "body"].map(id));
  const beyond = await loadPool({ ...query("zx qy"), page: 2 });
  assert.deepEqual([beyond.items, beyond.total, beyond.pageCount], [[], 4, 1]);
});

test("company relevance retains tag-only candidates, boosts and unique totals", async () => {
  await add("company-both", "ulefone", "ulefone", { title: "Ulefone", tags: ["entity:ulefone"], age: 100 });
  await add("company-tag", "", "", { tags: ["entity:ulefone"], noSearchRow: true, age: 1 });
  await add("company-text", "ulefone qy", "ulefone", { title: "Ulefone", age: 60 });
  await add("company-low", "ulefone", "", { age: 1 });
  await add("company-withdrawn", "ulefone", "ulefone", { tags: ["entity:ulefone"], visibility: "withdrawn" });
  const company = await loadPool(query("Ulefone"));
  assert.deepEqual(company.items.map(item => item.id), ["company-both", "company-tag", "company-text", "company-low"].map(id));
  assert.equal(company.total, 4, "the text-and-tag candidate counts once");
  const multi = await loadPool(query("ulefone qy"));
  assert.deepEqual(multi.items.map(item => item.id), [id("company-text")], "only the whole company alias expands the candidates");
});

test("whole-brand searches find every tracked company without expanding model or product names", async () => {
  const brands: Record<string, string[]> = {
    ulefone: ["Ulefone", "优乐风", "欧乐风", "Ulefone(我方)"],
    rugone: ["RugOne", "Rug One", "ＲｕｇＯｎｅ", "RugOne（我方）"],
    doogee: ["Doogee", "道格", "ＤＯＯＧＥＥ"],
    blackview: ["Blackview", "Black View"],
    oukitel: ["OUKITEL", "欧奇", "Ouki Tel"],
    unihertz: ["Unihertz", "8849", "Unihertz/8849", "８８４９ ／ Unihertz", "8849/Unihertz"],
    agm: ["AGM", "AGM Mobile", "AGM　 MOBILE"],
    hotwav: ["HOTWAV", "Hot Wav"],
    cubot: ["Cubot", "ＣＵＢＯＴ"],
    iiif150: ["IIIF150", "IIIF 150"],
    fossibot: ["FossiBot", "Fossi Bot"],
  };
  for (const brand of Object.keys(brands)) {
    await add(brand, "", "", { tags: [T, `entity:${brand}`] });
  }
  await add("noisy", "one rugged phone", "", { tags: [T] });
  await add("mention", "fossibot in a review", "", { tags: [T] });
  await add("hidden", "agm mobile", "", { tags: [T, "entity:agm"], visibility: "withdrawn" });
  await add("brand-future", "", "", { tags: [T, "entity:agm"], future: true });
  await add("filtered-out", "", "", { tags: ["entity:agm"] });
  const mismatches: string[] = [];
  for (const tab of ["time", "relevance"] as const) {
    const find = (q: string) => loadPool({ ...query(q), tab, tag: T });
    for (const [brand, names] of Object.entries(brands)) {
      for (const name of names) {
        const result = await find(name);
        const expected = [brand, ...(brand === "fossibot" ? ["mention"] : [])].map(id).sort();
        assert.equal(result.filters.q, name);
        if (result.total !== expected.length || result.items.map(x => x.id).sort().join() !== expected.join()) {
          mismatches.push(`${tab}: ${name}`);
        }
      }
    }
    for (const term of ["Armor", "Power Armor", "Tank", "AGM G2", "欧奇 WP", "8849/AGM", "道格 V Max", "F150"]) {
      assert.equal((await find(term)).total, 0, `${term} must remain a text query`);
    }
  }
  assert.deepEqual(mismatches, []);
});

test("relevance retains combined filters and literal LIKE characters", async () => {
  await add("filtered", "uv", "uv", { channel: "x", category: "industry", tags: [T] });
  await add("wrong-channel", "uv", "uv", { category: "industry", tags: [T] });
  await add("wrong-category", "uv", "uv", { channel: "x", tags: [T] });
  await add("wrong-tag", "uv", "uv", { channel: "x", category: "industry" });
  const filtered = await loadPool({ ...query("uv"), channel: "x", category: "industry", tag: T });
  assert.deepEqual(filtered.items.map(item => item.id), [id("filtered")]);
  await add("literal", "qx%_\\z", "");
  await add("wildcard-lookalike", "qx-anything-z", "");
  assert.deepEqual((await loadPool(query("qx%_\\z"))).items.map(item => item.id), [id("literal")]);
});

test("search terms split where Han meets a Latin word, not before digits", () => {
  assert.deepEqual(searchTerms("多模态RAG"), ["多模态", "rag"]);
  assert.deepEqual(searchTerms("claude code更新 gpt-5 deepseek v4"), ["claude", "code", "更新", "gpt-5", "deepseek", "v4"]);
  assert.deepEqual(searchTerms("v4版本"), ["v4", "版本"]);
  assert.deepEqual(searchTerms("10月"), ["10月"]);
});

test("public search needs a plain Latin term to start a word in the body", async () => {
  await add("kv-word", "", "a kv pipeline");
  await add("kv-han", "", "多模态kv系统");
  await add("kv-inside", "", "an mkv file");
  await add("kv-direct", "mkv", "");
  const found = async (q: string) => (await sql<{ article_id: string }[]>`
    SELECT p.article_id FROM publications p WHERE p.source_id = ${T} ${publicMatchCondition(searchTerms(q))}`)
    .map(r => r.article_id).sort();
  assert.deepEqual(await found("kv"), ["kv-direct", "kv-han", "kv-word"].map(id).sort());
});

test("equal relevance ranks a seated selected item, then the higher score, then the newest", async () => {
  await add("tie-new", "wq", "", { age: 1 });
  await add("tie-score", "wq", "", { age: 30 });
  await add("tie-selected", "wq", "", { age: 50 });
  await add("tie-unseated", "wq", "", { age: 40 });
  await sql`UPDATE publications SET score = 80 WHERE article_id = ${id("tie-score")}`;
  await sql`UPDATE publications SET selected = true, score = 10 WHERE article_id = ${id("tie-selected")}`;
  await sql`UPDATE publications SET selected = true, seat = false, score = 5 WHERE article_id = ${id("tie-unseated")}`;
  const result = await loadPool(query("wq"));
  assert.deepEqual(result.items.map(item => item.id), ["tie-selected", "tie-score", "tie-unseated", "tie-new"].map(id));
  assert.equal(result.total, 4);
});

test("brand spelling in a model query changes only the brand term in both sorts", async () => {
  const group = `${T}-product`;
  const insert = (key: string, direct: string, body = "", extra: string[] = []) =>
    add(key, direct, body, { tags: [group, ...extra] });
  await insert("wp", "oukitel wp68 air");
  await insert("literal-cn", "欧奇 wp68 air");
  await insert("bilingual", "oukitel 欧奇 wp68 air");
  await insert("cross", "the oukitel wp68", "air");
  await insert("different", "oukitel wp68 pro", "", ["entity:oukitel"]);
  await insert("only-tag", "wp68 air", "", ["entity:oukitel"]);
  await insert("other-brand", "doogee wp68 air");
  await insert("dg", "doogee v max");
  await insert("ule", "ulefone armor");
  await insert("ule-alt", "优乐风 armor");
  await insert("black", "blackview bv8100");
  await insert("black-words", "black phone review bv8100");
  await insert("joint-a", "unihertz tank");
  await insert("joint-b", "8849 tank");
  await insert("wildcard", "oukitel 56%_");
  await insert("similar", "oukitel 5678");
  for (const tab of ["time", "relevance"] as const) {
    const check = async (q: string, keys: string[]) => {
      const result = await loadPool({ ...query(q), tab, tag: group });
      assert.equal(result.filters.q, q);
      assert.equal(result.total, keys.length, `${tab} ${q}`);
      assert.deepEqual(result.items.map(x => x.id).sort(), keys.map(id).sort());
    };
    const models = ["wp", "literal-cn", "bilingual", ...(tab === "relevance" ? ["cross"] : [])];
    for (const q of ["欧奇 WP68 Air", "欧奇WP68 air", "WP68 Air 欧奇", "ＯＵＫＩＴＥＬ wp68 air"]) await check(q, models);
    await check("道格 V Max", ["dg"]);
    for (const q of ["欧乐风 Armor", "优乐风 Armor", "Ulefone Armor"]) await check(q, ["ule", "ule-alt"]);
    await check("Black View BV8100", ["black"]);
    await check("Unihertz / 8849 Tank", ["joint-a", "joint-b"]);
    await check("8849/Unihertz Tank", ["joint-a", "joint-b"]);
    await check("8849 Tank", ["joint-b"]);
    await check("欧奇 56%_", ["wildcard"]);
    await check("欧奇 WP68 unmatched", []);
    await check("欧奇WP68 Air extra", []);
  }
});

test("brand and model tokens do not match inside unrelated words, bigger numbers or years", async () => {
  const group = `${T}-tokens`;
  const row = (key: string, direct: string, body = "") => add("token-" + key, direct, body, { tags: [group] });
  await row("non-brand", "a pragmatic mobile h6 review", "pragmatic g2");
  await row("brand", "agm g2 guardian");
  await row("longer", "agm g20");
  await row("single-letter", "doogee v max 2 pro");
  await row("embedded", "doogee smart living note 80 max");
  await row("fraction", "unihertz titan 20 in 2026");
  await row("number", "unihertz titan 2");
  await row("partial", "oukitel wp68 air");
  await row("partial-2", "oukitel wp680");
  await row("body-only", "doogee", "v-max play");
  await row("adjacent", "道格v max测评");
  for (const tab of ["time", "relevance"] as const) {
    const check = async (q: string, keys: string[]) => {
      const found = await loadPool({ ...query(q), tab, tag: group });
      assert.equal(found.total, keys.length, `${tab}: ${q}`);
      assert.deepEqual(found.items.map(i => i.id).sort(), keys.map(key => id("token-" + key)).sort());
    };
    await check("AGM", ["brand", "longer"]);
    await check("AGM G2", ["brand"]);
    await check("AGM Mobile H6", []);
    await check("欧奇 WP", ["partial", "partial-2"]);
    await check("欧奇 WP68", ["partial"]);
    await check("道格 V Max", ["single-letter", "adjacent", ...(tab === "relevance" ? ["body-only"] : [])]);
    await check("Unihertz Titan 2", ["number"]);
    await check("2 Titan Unihertz", ["number"]);
  }
  const ranked = (await loadPool(query("AGM"))).items.map(i => i.id);
  assert.ok(ranked.includes(id("token-brand")) && !ranked.includes(id("token-non-brand")));
});
