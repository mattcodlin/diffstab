import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseNameplateResponse } from "./parse.ts";
import { reviewFields } from "./plausibility.ts";
import type { OcrWord } from "./types.ts";

function word(text: string, x = 0.5, y = 0.5): OcrWord {
  return { text, confidence: 0.8, box: { x, y, w: 0.05, h: 0.02 } };
}

describe("reviewFields", () => {
  it("unchecks an LV value that dropped a zero against the plate text", () => {
    const parsed = parseNameplateResponse(
      JSON.stringify({
        warnings: [],
        fields: [
          { key: "hvKv", value: "220", rawText: "220000" },
          { key: "lvKv", value: "11", rawText: "11000" },
        ],
      }),
    );
    const review = reviewFields(parsed.fields, [word("220000", 0.2, 0.4), word("110000", 0.5, 0.4)]);
    assert.equal(review.needsReview.lvKv, true);
    assert.match(review.warnings.join(" "), /110000 V/);
    assert.equal(review.needsReview.hvKv, undefined);
  });

  it("unchecks a pair where LV is higher than HV", () => {
    const parsed = parseNameplateResponse(
      JSON.stringify({
        warnings: [],
        fields: [
          { key: "hvKv", value: "240", rawText: "240" },
          { key: "lvKv", value: "400", rawText: "400" },
        ],
      }),
    );
    const review = reviewFields(parsed.fields, []);
    assert.equal(review.needsReview.hvKv, true);
    assert.equal(review.needsReview.lvKv, true);
    assert.match(review.warnings.join(" "), /higher than HV/);
  });

  it("leaves a 220/110 pair checked", () => {
    const parsed = parseNameplateResponse(
      JSON.stringify({
        warnings: [],
        fields: [
          { key: "hvKv", value: "220", rawText: "220000 V" },
          { key: "lvKv", value: "110", rawText: "110000 V" },
        ],
      }),
    );
    const review = reviewFields(parsed.fields, [word("220000"), word("110000")]);
    assert.equal(review.needsReview.hvKv, undefined);
    assert.equal(review.needsReview.lvKv, undefined);
    assert.deepEqual(review.warnings, []);
  });
});
