import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { suggestPlateCrop } from "./crop.ts";

describe("suggestPlateCrop", () => {
  it("frames the bright plate and leaves a dark sticker above it outside", () => {
    const width = 100;
    const height = 140;
    const luma = new Uint8Array(width * height);
    luma.fill(90);
    for (let y = 48; y < 120; y++) {
      for (let x = 18; x < 82; x++) luma[y * width + x] = 190;
    }
    for (let y = 22; y < 34; y++) {
      for (let x = 40; x < 62; x++) luma[y * width + x] = 12;
    }
    const crop = suggestPlateCrop(luma, width, height);
    assert.ok(crop);
    const cx = crop.x + crop.w / 2;
    const cy = crop.y + crop.h / 2;
    assert.ok(cx > 0.18 && cx < 0.82);
    assert.ok(cy > 0.48 / 1.4 && cy < 120 / 140);
    const stickerY = 28 / height;
    assert.ok(crop.y > stickerY);
  });

  it("returns null on a flat field", () => {
    const luma = new Uint8Array(80 * 80);
    luma.fill(140);
    assert.equal(suggestPlateCrop(luma, 80, 80), null);
  });
});
