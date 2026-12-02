import { FIELD_ORDER, type NameplateFieldKey } from "./types.ts";

export interface FieldMeta {
  label: string;
  unit: string;
  /** Stroke used on the photo overlay. Dark text sits on top of it. */
  color: string;
}

/** Labels match the calculator form so a highlight and a field read as the same thing. */
export const FIELD_META: Record<NameplateFieldKey, FieldMeta> = {
  name: { label: "Name", unit: "", color: "#e09a56" },
  phases: { label: "Phases", unit: "", color: "#7ec8e3" },
  ratingMva: { label: "Rating", unit: "MVA", color: "#f2d48a" },
  hvKv: { label: "HV voltage", unit: "kV", color: "#8fd0c4" },
  lvKv: { label: "LV voltage", unit: "kV", color: "#c4b5fd" },
  percentZ: { label: "Impedance", unit: "%Z", color: "#f0a3a3" },
  hvCt: { label: "HV CT", unit: "/1 A", color: "#b6e3a8" },
  lvCt: { label: "LV CT", unit: "/1 A", color: "#f0c674" },
};

export function fieldListForPrompt(): string {
  return FIELD_ORDER.map((key) => {
    const meta = FIELD_META[key];
    const unit = meta.unit ? ` (${meta.unit})` : "";
    return `${key} — ${meta.label}${unit}`;
  }).join("\n");
}
