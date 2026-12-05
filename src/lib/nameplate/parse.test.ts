import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseBox, parseNameplateResponse } from "./parse.ts";
import { nameplatePrompt } from "./prompt.ts";
import { FIELD_ORDER } from "./types.ts";

describe("parseNameplateResponse", () => {
  it("normalises the Kawerau plate shape and drops winding-temperature CTs", () => {
    const text = JSON.stringify({
      warnings: ["Glare across the centre of the plate."],
      fields: [
        {
          key: "name",
          value: "KAW-1",
          rawText: "KAW-1",
          note: "contract",
          confidence: 0.9,
          box: [420, 180, 460, 280],
        },
        { key: "phases", value: "3", rawText: "3", confidence: 0.95, box: [500, 80, 540, 120] },
        {
          key: "ratingMva",
          value: "50",
          rawText: "50",
          note: "ONAN. Also ONAF 70 and ODAF 80",
          confidence: 0.8,
          box: [180, 300, 230, 380],
        },
        {
          key: "hvKv",
          value: "220000",
          rawText: "220000 V",
          note: "nominal tap",
          confidence: 0.7,
          box: [600, 100, 640, 220],
        },
        { key: "lvKv", value: "110", rawText: "110000 V", confidence: 0.7, box: [600, 240, 640, 360] },
        {
          key: "percentZ",
          value: "9.99",
          rawText: "9.99",
          note: "pos 9. Also 9.71 at 1 and 10.71 at 17",
          confidence: 0.85,
          box: [250, 300, 290, 390],
        },
        {
          key: "hvCt",
          value: "70",
          rawText: "350/5 W.T.I. SERIES",
          note: "winding temperature",
          confidence: 0.4,
          box: [800, 80, 840, 180],
        },
        { key: "lvCt", value: "", rawText: "", confidence: 0, box: [] },
      ],
    });
    const parsed = parseNameplateResponse("```json\n" + text + "\n```");
    const byKey = Object.fromEntries(parsed.fields.map((field) => [field.key, field]));
    assert.equal(byKey.name.value, "KAW-1");
    assert.equal(byKey.phases.value, "3");
    assert.equal(byKey.ratingMva.value, "50");
    assert.match(byKey.ratingMva.note, /ODAF 80/);
    assert.equal(byKey.hvKv.value, "220");
    assert.equal(byKey.lvKv.value, "110");
    assert.equal(byKey.percentZ.value, "9.99");
    assert.equal(byKey.hvCt.value, null);
    assert.equal(byKey.lvCt.value, null);
    assert.ok(parsed.warnings.some((warning) => /winding-temperature/i.test(warning)));
    assert.deepEqual(byKey.name.box, { x: 0.18, y: 0.42, w: 0.1, h: 0.04 });
  });

  it("converts kVA and a 5 A CT secondary into calculator units", () => {
    const parsed = parseNameplateResponse(
      JSON.stringify({
        warnings: [],
        fields: [
          { key: "rating", value: "15000", rawText: "15000 kVA", confidence: 80 },
          { key: "HV CT", value: "400", rawText: "400/1 A", confidence: 0.9 },
          { key: "LV CT", value: "350", rawText: "350/5", confidence: 0.9 },
          { key: "impedance", value: "0.1771", rawText: "17.71 %", confidence: 0.8 },
        ],
      }),
    );
    const byKey = Object.fromEntries(parsed.fields.map((field) => [field.key, field.value]));
    assert.equal(byKey.ratingMva, "15");
    assert.equal(byKey.hvCt, "400");
    assert.equal(byKey.lvCt, "70");
    assert.equal(byKey.percentZ, "17.71");
  });

  it("accepts a flat object when the model skips the fields array", () => {
    const parsed = parseNameplateResponse(
      JSON.stringify({
        name: "T2",
        phases: "3",
        ratingMva: "15 MVA",
        hvKv: "220 kV",
        lvKv: "55 kV",
        percentZ: "17.71 %",
        hvCt: "400/1 A",
        lvCt: "300/1 A",
      }),
    );
    const byKey = Object.fromEntries(parsed.fields.map((field) => [field.key, field.value]));
    assert.equal(byKey.name, "T2");
    assert.equal(byKey.phases, "3");
    assert.equal(byKey.ratingMva, "15");
    assert.equal(byKey.hvKv, "220");
    assert.equal(byKey.lvKv, "55");
    assert.equal(byKey.percentZ, "17.71");
    assert.equal(byKey.hvCt, "400");
    assert.equal(byKey.lvCt, "300");
  });

  it("prefers the contract code over a bare serial", () => {
    const parsed = parseNameplateResponse(
      JSON.stringify({
        warnings: [],
        fields: [
          {
            key: "name",
            value: "140314",
            rawText: "140314",
            note: "Specification number: KAW-1; Manuf S/No: 140314",
          },
        ],
      }),
    );
    assert.equal(parsed.fields[0]?.value, "KAW-1");
    assert.match(parsed.fields[0]?.note ?? "", /140314/);
  });

  it("divides a full volts figure by 1000 when the model drops a zero", () => {
    const parsed = parseNameplateResponse(
      JSON.stringify({
        warnings: [],
        fields: [
          { key: "hvKv", value: "220", rawText: "220000 V" },
          { key: "lvKv", value: "11", rawText: "110000" },
        ],
      }),
    );
    const byKey = Object.fromEntries(parsed.fields.map((field) => [field.key, field.value]));
    assert.equal(byKey.hvKv, "220");
    assert.equal(byKey.lvKv, "110");
  });

  it("collapses a padded note and warning", () => {
    const pad = " ".repeat(800);
    const parsed = parseNameplateResponse(
      JSON.stringify({
        warnings: [`Glare on the centre.${pad}`],
        fields: [{ key: "percentZ", value: "9.99", rawText: "9.99", note: `Pos 9: 9.99.${pad}Pos 1: 9.71.` }],
      }),
    );
    assert.ok((parsed.fields[0]?.note.length ?? 0) <= 300);
    assert.ok(!parsed.fields[0]?.note.includes("    "));
    assert.match(parsed.fields[0]?.note ?? "", /9\.71/);
    assert.ok((parsed.warnings[0]?.length ?? 0) <= 300);
  });

  it("rejects the manufacturer name on its own", () => {
    const parsed = parseNameplateResponse(
      JSON.stringify({ warnings: [], fields: [{ key: "name", value: "ABB", rawText: "ABB" }] }),
    );
    assert.equal(parsed.fields[0]?.value, null);
  });
});

describe("parseBox", () => {
  it("accepts an x,y,w,h object in 0 to 1", () => {
    assert.deepEqual(parseBox({ x: 0.2, y: 0.1, w: 0.9, h: 0.3 }), {
      x: 0.2,
      y: 0.1,
      w: 0.8,
      h: 0.3,
    });
  });

  it("reads Gemini 0-1000 boxes as ymin, xmin, ymax, xmax", () => {
    const box = parseBox([117, 72, 124, 90]);
    assert.ok(box);
    assert.ok(Math.abs(box.y - 0.117) < 1e-3);
    assert.ok(Math.abs(box.x - 0.072) < 1e-3);
    assert.ok(box.w > box.h);
  });

  it("treats coordinates above 1000 as pixels when the image size is known", () => {
    const box = parseBox([200, 400, 800, 1100], { width: 1600, height: 1100 });
    assert.ok(box);
    assert.ok(Math.abs(box.x - 200 / 1600) < 1e-3);
    assert.ok(Math.abs(box.y - 400 / 1100) < 1e-3);
  });
});

describe("nameplatePrompt", () => {
  it("names every calculator field", () => {
    const prompt = nameplatePrompt(2);
    for (const key of FIELD_ORDER) assert.match(prompt, new RegExp(key));
    assert.match(prompt, /glare-reduced/);
    assert.match(prompt, /ymin, xmin, ymax, xmax/);
    assert.match(prompt, /110000 V is 110/);
    assert.match(prompt, /contract/i);
  });
});
