import assert from "node:assert/strict";
import { test } from "node:test";
import { summarizeReviews, sourceUrl, type Review } from "../analysis.ts";
import { redditSamples } from "../samples.server.ts";

test("only verified Reddit model feedback affects the dashboard and evidence", () => {
  const result = summarizeReviews(redditSamples);
  assert.deepEqual(result.models.map(({ model, samples }) => [model.model, samples]), [["Armor 9E", 1], ["V30", 1]]);
  assert.deepEqual(result.pending.map(({ reason }) => reason), ["缺少具体型号", "型号归属冲突"]);
  assert.deepEqual(result.painPoints.map(({ evidence }) => evidence.map(({ review, match }) => [review.id, match.basis])),
    [[["1e7sfht", "original"]], [["jaxr3yt", "verified-context"]]]);
  assert.match(result.painPoints[1]!.evidence[0]!.review.url, /\/comment\/jaxr3yt\//);
});

test("ambiguous candidates and explicitly mixed listings are excluded even when an exact candidate exists", () => {
  const sample = redditSamples[0]!;
  const mixed: Review = { ...sample, pending: "ASIN 混评" };
  const multiple: Review = { ...sample, matches: [...sample.matches, redditSamples[1]!.matches[0]!] };
  for (const [review, reason] of [[mixed, "ASIN 混评"], [multiple, "多个候选型号"]] as const) {
    const result = summarizeReviews([review]);
    assert.deepEqual(result.models, []);
    assert.deepEqual(result.painPoints, []);
    assert.equal(result.pending[0]?.reason, reason);
  }
});

test("brand and series only or an unsubstantiated exact-model label stay pending", () => {
  const sample = redditSamples[0]!;
  for (const original of ["My Ulefone charging is intermittent", "My Ulefone Armor charging is intermittent"]) {
    const result = summarizeReviews([{ ...sample, original }]);
    assert.equal(result.models.length, 0);
    assert.equal(result.painPoints.length, 0);
    assert.equal(result.pending[0]?.reason, "缺少具体型号");
  }
});

test("an original counts once per model and issue, and unsafe URLs cannot enter the evidence", () => {
  const sample = redditSamples[0]!;
  const result = summarizeReviews([sample, { ...sample, id: "same-link" }]);
  assert.equal(result.models[0]?.samples, 1);
  assert.equal(result.painPoints[0]?.evidence.length, 1);
  const conflictingDuplicate = summarizeReviews([sample, { ...sample, pending: "ASIN 混评" }]);
  assert.equal(conflictingDuplicate.models.length, 0);
  assert.equal(conflictingDuplicate.pending[0]?.reason, "ASIN 混评");
  assert.equal(sourceUrl("javascript:alert(1)"), null);
  assert.equal(summarizeReviews([{ ...sample, url: "https:" }]).painPoints.length, 0);
});
