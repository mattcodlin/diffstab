import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mapBox, snapToWords } from "./boxes.ts";
import type { OcrWord } from "./types.ts";

function word(text: string, x: number, y: number): OcrWord {
  return { text, confidence: 0.9, box: { x, y, w: 0.04, h: 0.02 } };
}

describe("snapToWords", () => {
  it("uses the OCR word nearest the model box when the number is printed twice", () => {
    const words = [word("9.71", 0.1, 0.2), word("9.71", 0.62, 0.55)];
    const model = { x: 0.6, y: 0.54, w: 0.08, h: 0.03 };
    const snapped = snapToWords(model, "9.71", words);
    assert.equal(snapped.source, "ocr");
    assert.ok(snapped.box);
    assert.ok(Math.abs(snapped.box.x - 0.62) < 0.02);
  });

  it("keeps the model box when OCR matched a different copy", () => {
    const words = [word("9.71", 0.1, 0.2)];
    const model = { x: 0.7, y: 0.7, w: 0.05, h: 0.02 };
    const snapped = snapToWords(model, "9.71", words);
    assert.equal(snapped.source, "model");
    assert.equal(snapped.box, model);
  });
});

describe("mapBox", () => {
  it("places a crop-relative box back on the full photo", () => {
    const mapped = mapBox(
      { x: 0.5, y: 0.25, w: 0.2, h: 0.1 },
      { x: 0.1, y: 0.2, w: 0.5, h: 0.4 },
    );
    assert.deepEqual(mapped, { x: 0.35, y: 0.3, w: 0.1, h: 0.04 });
  });
});
