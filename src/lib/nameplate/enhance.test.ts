import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { enhanceLuma } from "./enhance.ts";

describe("enhanceLuma", () => {
  it("keeps a dark glyph darker than the glare around it", () => {
    const width = 80;
    const height = 40;
    const luma = new Float32Array(width * height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        luma[y * width + x] = 40 + (x / width) * 180;
      }
    }
    luma[15 * width + 12] = 20;
    luma[15 * width + 62] = 150;
    const out = enhanceLuma(luma, width, height);
    const darkGlyph = out[15 * width + 12];
    const brightGlyph = out[15 * width + 62];
    const darkNeighbour = out[15 * width + 16];
    const brightNeighbour = out[15 * width + 66];
    assert.ok(darkGlyph < darkNeighbour - 15);
    assert.ok(brightGlyph < brightNeighbour - 15);
    assert.ok(Math.abs(darkGlyph - brightGlyph) < 50);
  });
});
