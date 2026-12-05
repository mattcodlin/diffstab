import type { NameplateFieldKey, OcrWord, ParsedField } from "./types.ts";

export interface FieldReview {
  needsReview: Partial<Record<NameplateFieldKey, boolean>>;
  warnings: string[];
}

/**
 * Flag voltages that disagree with nearby OCR, or an HV/LV pair that is not
 * a plausible step-down ratio. Flagged fields start unchecked in the review.
 */
export function reviewFields(fields: ParsedField[], words: OcrWord[]): FieldReview {
  const needsReview: Partial<Record<NameplateFieldKey, boolean>> = {};
  const warnings: string[] = [];
  const byKey = new Map(fields.map((field) => [field.key, field]));

  for (const key of ["hvKv", "lvKv"] as const) {
    const field = byKey.get(key);
    const value = field?.value ? Number(field.value) : Number.NaN;
    if (!field || !Number.isFinite(value) || value <= 0) continue;
    const seen = droppedZeroKv(value, words);
    if (seen == null) continue;
    needsReview[key] = true;
    const side = key === "hvKv" ? "HV" : "LV";
    warnings.push(
      `${side} voltage ${trim(value)} kV disagrees with ${trim(seen * 1000)} V read on the photo. Count the digits before applying.`,
    );
  }

  const hv = numberValue(byKey.get("hvKv"));
  const lv = numberValue(byKey.get("lvKv"));
  if (hv != null && lv != null) {
    const ratio = hv / lv;
    if (lv > hv) {
      needsReview.hvKv = true;
      needsReview.lvKv = true;
      warnings.push(
        `LV ${trim(lv)} kV is higher than HV ${trim(hv)} kV. Check both voltages before applying.`,
      );
    } else if (ratio < 1.2 || ratio > 40) {
      needsReview.hvKv = true;
      needsReview.lvKv = true;
      warnings.push(
        `HV ${trim(hv)} kV and LV ${trim(lv)} kV are an unusual pair. Check both voltages before applying.`,
      );
    }
  }

  return { needsReview, warnings };
}

/** A volts figure on the photo that is the field value with one or two zeros restored. */
function droppedZeroKv(valueKv: number, words: OcrWord[]): number | null {
  const printed = String(Math.round(valueKv * 1000));
  for (const word of words) {
    const digits = word.text.replace(/\D/g, "");
    if (digits.length < printed.length + 1 || digits.length > printed.length + 2) continue;
    if (!digits.startsWith(printed)) continue;
    const kv = Number(digits) / 1000;
    const factor = kv / valueKv;
    if (kv > 0 && kv < 800 && (Math.abs(factor - 10) < 0.2 || Math.abs(factor - 100) < 2)) {
      return kv;
    }
  }
  return null;
}

function numberValue(field: ParsedField | undefined): number | null {
  if (!field?.value) return null;
  const n = Number(field.value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function trim(n: number): string {
  const rounded = Math.round(n);
  if (Math.abs(n - rounded) < 1e-6) return String(rounded);
  return String(Number(n.toFixed(3)));
}
