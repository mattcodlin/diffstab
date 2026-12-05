import {
  FIELD_ORDER,
  type Box,
  type NameplateFieldKey,
  type ParsedField,
  type ParsedNameplate,
} from "./types.ts";

const KEY_ALIASES: Record<string, NameplateFieldKey> = {
  name: "name",
  unit: "name",
  designation: "name",
  serial: "name",
  phases: "phases",
  phase: "phases",
  ratingmva: "ratingMva",
  mva: "ratingMva",
  rating: "ratingMva",
  ratedpower: "ratingMva",
  hvkv: "hvKv",
  hv: "hvKv",
  hvvoltage: "hvKv",
  highvoltage: "hvKv",
  lvkv: "lvKv",
  lv: "lvKv",
  lvvoltage: "lvKv",
  lowvoltage: "lvKv",
  percentz: "percentZ",
  impedance: "percentZ",
  z: "percentZ",
  percentimpedance: "percentZ",
  hvct: "hvCt",
  lvct: "lvCt",
};

const WTI = /w\s*\.?\s*t\s*\.?\s*i|winding\s*temp|thermal\s*image/i;

export function parseNameplateResponse(
  text: string,
  image?: { width: number; height: number },
): ParsedNameplate {
  const data = extractJsonObject(text);
  if (!data || typeof data !== "object") {
    throw new Error("The model did not return nameplate JSON.");
  }
  const record = data as Record<string, unknown>;
  const warnings = stringList(record.warnings);
  const incoming = fieldEntries(record.fields ?? withoutMeta(record));
  const byKey = new Map<NameplateFieldKey, ParsedField>();

  for (const item of incoming) {
    const parsed = parseField(item, warnings, image);
    if (!parsed) continue;
    const prev = byKey.get(parsed.key);
    if (!prev || parsed.confidence >= prev.confidence) byKey.set(parsed.key, parsed);
  }

  const fields = FIELD_ORDER.map((key) => byKey.get(key)).filter(
    (field): field is ParsedField => Boolean(field),
  );
  return { fields, warnings: unique(warnings).slice(0, 12) };
}

export function extractJsonObject(text: string): unknown {
  const trimmed = text
    .trim()
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/u, "")
    .trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1));
      } catch {
        /* fall through */
      }
    }
  }
  throw new Error("The model did not return JSON. Nothing was written into the calculator.");
}

function parseField(
  item: unknown,
  warnings: string[],
  image?: { width: number; height: number },
): ParsedField | null {
  if (!item || typeof item !== "object") return null;
  const record = item as Record<string, unknown>;
  const key = canonicalKey(String(record.key ?? ""));
  if (!key) return null;

  const rawText = clip(asText(record.rawText ?? record.raw ?? ""));
  let note = clip(asText(record.note ?? ""));
  let valueText = asText(record.value);
  if (key === "name") {
    const resolved = preferContractName(valueText, rawText, note);
    valueText = resolved.value;
    note = resolved.note;
  }
  const box = parseBox(record.box ?? record.bbox, image);

  if ((key === "hvCt" || key === "lvCt") && WTI.test(`${rawText} ${note} ${valueText}`)) {
    const ratio = findRatio(`${rawText} ${valueText}`);
    const shown = ratio ? `${trimNum(ratio.primary)}/${trimNum(ratio.secondary)}` : rawText || valueText;
    warnings.push(
      `${key === "hvCt" ? "HV" : "LV"} CT was left empty. The plate text looks like a winding-temperature CT${shown ? ` (${shown})` : ""}. The calculator wants the line CT.`,
    );
    return {
      key,
      value: null,
      rawText,
      note,
      confidence: 0,
      box,
    };
  }

  const value = normalizeValue(key, valueText, rawText);
  if (value == null) {
    return { key, value: null, rawText, note, confidence: 0, box };
  }

  if ((key === "hvCt" || key === "lvCt") && findRatio(rawText)) {
    const ratio = findRatio(rawText);
    if (ratio && ratio.secondary !== 1) {
      const converted = `${trimNum(ratio.primary)}/${trimNum(ratio.secondary)} → ${value} /1 A`;
      note = note ? `${note} ${converted}` : converted;
    }
  }

  return {
    key,
    value,
    rawText,
    note,
    confidence: toConfidence(record.confidence, true),
    box,
  };
}

function normalizeValue(key: NameplateFieldKey, valueText: string, rawText: string): string | null {
  if (key === "name") return cleanName(valueText, rawText);
  if (key === "phases") {
    const phases = toPhases(valueText, rawText);
    return phases == null ? null : String(phases);
  }
  if (isBlank(valueText) && isBlank(rawText)) return null;

  if (key === "hvCt" || key === "lvCt") {
    const ratio = findRatio(`${rawText} ${valueText}`);
    if (ratio && ratio.secondary > 0 && ratio.primary >= ratio.secondary && ratio.secondary <= 10) {
      return trimNum(ratio.primary / ratio.secondary);
    }
  }

  const n = primaryNumber(valueText, rawText);
  if (n == null || n <= 0) return null;
  const text = `${valueText} ${rawText}`;
  if (key === "ratingMva") return trimNum(toMva(n, text));
  if (key === "hvKv" || key === "lvKv") return trimNum(toKv(n, text));
  if (key === "percentZ") return trimNum(toPercent(n, text));
  return trimNum(n);
}

function toMva(n: number, text: string): number {
  const kva = /k\s*v\s*a/i.test(text);
  const mva = /m\s*v\s*a/i.test(text);
  if (kva && !mva) return n / 1000;
  if (!mva && n >= 1000) return n / 1000;
  return n;
}

function toKv(n: number, text: string): number {
  const match = text.match(/(\d+(?:[.,]\d+)?)\s*(k\s*v|v)\b/i);
  if (match) {
    const rawN = Number(match[1].replace(",", "."));
    const unit = match[2].toLowerCase().replace(/\s/g, "");
    if (Number.isFinite(rawN)) return unit === "kv" ? rawN : rawN / 1000;
  }
  const figures = [...text.matchAll(/\b(\d{4,7})\b/g)].map((item) => Number(item[1]));
  for (const figure of figures) {
    const kv = figure / 1000;
    const scale = Math.max(1, n * 10);
    if (Math.abs(kv - n) < 0.05 || Math.abs(kv - n * 10) < 0.05 * scale) return kv;
  }
  if (figures.length === 1) return figures[0] / 1000;
  if (n >= 1000) return n / 1000;
  return n;
}

function toPercent(n: number, text: string): number {
  const match = text.match(/(\d+(?:[.,]\d+)?)\s*%/);
  if (match && n > 0 && n < 1) {
    const rawN = Number(match[1].replace(",", "."));
    if (rawN >= 1 && rawN <= 100) return rawN;
  }
  if (n > 0 && n < 1) {
    const scaled = n * 100;
    if (scaled >= 1 && scaled <= 40) return scaled;
  }
  return n;
}

function toPhases(value: string, raw: string): 1 | 2 | 3 | null {
  const trimmed = value.trim().toLowerCase();
  if (trimmed === "1" || trimmed === "2" || trimmed === "3") return Number(trimmed) as 1 | 2 | 3;
  const text = `${value} ${raw}`.toLowerCase();
  if (/\b(single|one|1)\s*-?\s*ph/.test(text)) return 1;
  if (/\b(two|2)\s*-?\s*ph/.test(text)) return 2;
  if (/\b(three|3)\s*-?\s*ph/.test(text)) return 3;
  if (/\b(dyn|ynd|ynyn|dd0|dz|yna)\d*/i.test(text)) return 3;
  return null;
}

function preferContractName(
  value: string,
  raw: string,
  note: string,
): { value: string; note: string } {
  const designation = contractCode(`${value} ${raw} ${note}`);
  const current = (isBlank(value) ? raw : value).replace(/\s+/g, "");
  if (designation && /^\d{4,}$/.test(current)) {
    const serialNote = note.includes(current) ? note : `${note} Serial ${current}`.trim();
    return { value: designation, note: clip(serialNote) };
  }
  return { value, note };
}

/** Contract / specification code such as KAW-1, when that line is labeled. */
function contractCode(text: string): string | null {
  const match = text.match(
    /(?:contract|specification)(?:\s+\w+){0,4}\s*[:\s]\s*([A-Za-z]{2,}\s*-\s*\d{1,4})\b/i,
  );
  if (!match) return null;
  return match[1].replace(/\s+/g, "").toUpperCase();
}

function cleanName(value: string, raw: string): string | null {
  const name = (isBlank(value) ? raw : value).replace(/\s+/g, " ").trim().slice(0, 80);
  if (name.length < 2) return null;
  if (/^(abb|abb power transmission|mms|transformer|nameplate|serial|s\/no)$/i.test(name)) return null;
  return name;
}

function findRatio(text: string): { primary: number; secondary: number } | null {
  const match = text.match(/(\d+(?:[.,]\d+)?)\s*\/\s*(\d+(?:[.,]\d+)?)/);
  if (!match) return null;
  const primary = Number(match[1].replace(",", "."));
  const secondary = Number(match[2].replace(",", "."));
  if (!Number.isFinite(primary) || !Number.isFinite(secondary) || secondary <= 0) return null;
  return { primary, secondary };
}

export function parseBox(input: unknown, image?: { width: number; height: number }): Box | null {
  if (Array.isArray(input) && input.length >= 4) {
    const nums = input.slice(0, 4).map((item) => Number(item));
    if (nums.some((n) => !Number.isFinite(n))) return null;
    const max = Math.max(...nums.map((n) => Math.abs(n)));
    if (max <= 1000) {
      const scale = max <= 1.5 ? 1 : max <= 100 ? 100 : 1000;
      const [ymin, xmin, ymax, xmax] = nums.map((n) => n / scale);
      return clampBox({ x: xmin, y: ymin, w: xmax - xmin, h: ymax - ymin });
    }
    if (image && image.width > 1 && image.height > 1) {
      const pixel = boxFromPixels(nums, image.width, image.height);
      if (pixel) return pixel;
    }
    return null;
  }
  if (!input || typeof input !== "object") return null;
  const record = input as Record<string, unknown>;
  if ("ymin" in record && "xmin" in record && "ymax" in record && "xmax" in record) {
    return parseBox([record.ymin, record.xmin, record.ymax, record.xmax], image);
  }
  if ("x" in record && "y" in record && "w" in record && "h" in record) {
    const x = Number(record.x);
    const y = Number(record.y);
    const w = Number(record.w);
    const h = Number(record.h);
    if (![x, y, w, h].every(Number.isFinite)) return null;
    const max = Math.max(Math.abs(x), Math.abs(y), Math.abs(w), Math.abs(h));
    const scale = max <= 1.5 ? 1 : max <= 100 ? 100 : 1000;
    return clampBox({ x: x / scale, y: y / scale, w: w / scale, h: h / scale });
  }
  if ("x0" in record && "y0" in record && "x1" in record && "y1" in record) {
    const x0 = Number(record.x0);
    const y0 = Number(record.y0);
    const x1 = Number(record.x1);
    const y1 = Number(record.y1);
    if (![x0, y0, x1, y1].every(Number.isFinite)) return null;
    const max = Math.max(Math.abs(x0), Math.abs(y0), Math.abs(x1), Math.abs(y1));
    const scale = max <= 1.5 ? 1 : max <= 100 ? 100 : 1000;
    return clampBox({
      x: x0 / scale,
      y: y0 / scale,
      w: (x1 - x0) / scale,
      h: (y1 - y0) / scale,
    });
  }
  return null;
}

export function clampBox(box: Box): Box | null {
  if (![box.x, box.y, box.w, box.h].every(Number.isFinite)) return null;
  if (box.w <= 0 || box.h <= 0) return null;
  const x = roundUnit(Math.min(1, Math.max(0, box.x)));
  const y = roundUnit(Math.min(1, Math.max(0, box.y)));
  const w = roundUnit(Math.min(1 - x, box.w));
  const h = roundUnit(Math.min(1 - y, box.h));
  if (w <= 0.001 || h <= 0.001) return null;
  return { x, y, w, h };
}

function roundUnit(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

/** [left, top, right, bottom] in pixels. If that box is taller than it is wide and the swapped order is a text line, use the swapped order. */
function boxFromPixels(nums: number[], width: number, height: number): Box | null {
  const [a, b, c, d] = nums;
  const xy = pixelRect(a, b, c, d, width, height);
  const yx = pixelRect(b, a, d, c, width, height);
  if (xy && yx) {
    if (xy.w >= xy.h && yx.h > yx.w) return xy;
    if (yx.w >= yx.h && xy.h > xy.w) return yx;
    return xy;
  }
  return xy ?? yx;
}

function pixelRect(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  width: number,
  height: number,
): Box | null {
  if (!(x1 > x0 && y1 > y0)) return null;
  if (x0 < -2 || y0 < -2 || x1 > width * 1.05 || y1 > height * 1.05) return null;
  return clampBox({
    x: x0 / width,
    y: y0 / height,
    w: (x1 - x0) / width,
    h: (y1 - y0) / height,
  });
}

export function trimNum(n: number): string {
  if (!Number.isFinite(n)) return "";
  const rounded = Math.round(n);
  if (Math.abs(n - rounded) <= 1e-6 * Math.max(1, Math.abs(n))) return String(rounded);
  return String(Number(n.toFixed(4)));
}

function primaryNumber(value: string, raw: string): number | null {
  return parseLooseNumber(value) ?? parseLooseNumber(raw);
}

function parseLooseNumber(text: string): number | null {
  if (isBlank(text)) return null;
  const match = text.replace(/(\d),(\d)/g, "$1.$2").match(/-?\d+(?:\.\d+)?/);
  if (!match) return null;
  const n = Number(match[0]);
  return Number.isFinite(n) ? n : null;
}

function canonicalKey(raw: string): NameplateFieldKey | null {
  const key = raw.toLowerCase().replace(/[^a-z0-9]/g, "");
  return KEY_ALIASES[key] ?? null;
}

function withoutMeta(record: Record<string, unknown>): Record<string, unknown> {
  const copy = { ...record };
  delete copy.warnings;
  delete copy.fields;
  return copy;
}

function fieldEntries(fields: unknown): unknown[] {
  if (Array.isArray(fields)) return fields;
  if (fields && typeof fields === "object") {
    return Object.entries(fields as Record<string, unknown>).map(([key, value]) => {
      if (value && typeof value === "object") return { key, ...(value as object) };
      return { key, value };
    });
  }
  return [];
}

function asText(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "string") return value;
  return "";
}

function isBlank(value: string): boolean {
  const trimmed = value.trim();
  return trimmed === "" || /^(null|n\/a|na|none|unknown|-|—)$/i.test(trimmed);
}

function toConfidence(value: unknown, found: boolean): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return found ? 0.45 : 0;
  const scaled = n > 1 && n <= 100 ? n / 100 : n;
  return Math.min(1, Math.max(0, scaled));
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => clip(asText(item))).filter((item) => item.length > 0);
}

export const NOTE_LIMIT = 300;

function clip(value: string): string {
  return value.replace(/\s+/g, " ").trim().slice(0, NOTE_LIMIT);
}

function unique(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    if (seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out;
}
