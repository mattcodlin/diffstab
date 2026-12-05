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

  it("finds a distinctive value anywhere when the model box is elsewhere", () => {
    const words = [word("9.71", 0.1, 0.2)];
    const model = { x: 0.7, y: 0.7, w: 0.05, h: 0.02 };
    const snapped = snapToWords(model, "9.71", words);
    assert.equal(snapped.source, "ocr");
    assert.ok(snapped.box);
    assert.ok(Math.abs(snapped.box.x - 0.1) < 0.02);
  });

  it("does not draw a box from the model alone", () => {
    const model = { x: 0.4, y: 0.4, w: 0.05, h: 0.02 };
    const snapped = snapToWords(model, "9.99", []);
    assert.equal(snapped.source, "none");
    assert.equal(snapped.box, null);
  });

  it("does not use a plain number that only appears far from the model box", () => {
    const words = [word("50", 0.1, 0.1)];
    const model = { x: 0.8, y: 0.8, w: 0.04, h: 0.02 };
    const snapped = snapToWords(model, "50", words);
    assert.equal(snapped.source, "none");
    assert.equal(snapped.box, null);
  });

  it("snaps a plain number when OCR sits next to the model box", () => {
    const words = [word("50", 0.42, 0.4)];
    const model = { x: 0.4, y: 0.36, w: 0.05, h: 0.02 };
    const snapped = snapToWords(model, "50", words);
    assert.equal(snapped.source, "ocr");
    assert.ok(snapped.box);
    assert.ok(Math.abs(snapped.box.x - 0.42) < 0.02);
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
