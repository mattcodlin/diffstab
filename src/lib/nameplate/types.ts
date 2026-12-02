/** Calculator inputs a nameplate photo can fill. Test-source fields are not included. */
export type NameplateFieldKey =
  | "name"
  | "phases"
  | "ratingMva"
  | "hvKv"
  | "lvKv"
  | "percentZ"
  | "hvCt"
  | "lvCt";

export const FIELD_ORDER: NameplateFieldKey[] = [
  "name",
  "phases",
  "ratingMva",
  "hvKv",
  "lvKv",
  "percentZ",
  "hvCt",
  "lvCt",
];

/** Normalized rectangle. Origin is the top-left, values are 0 to 1. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface OcrWord {
  text: string;
  confidence: number;
  box: Box;
}

export interface ParsedField {
  key: NameplateFieldKey;
  /** Editable display value. Null when this input was not on the plate. */
  value: string | null;
  rawText: string;
  note: string;
  /** 0 to 1. */
  confidence: number;
  /** Box in the coordinate space of the image that was sent to the model. */
  box: Box | null;
}

export interface ParsedNameplate {
  fields: ParsedField[];
  warnings: string[];
}

export type BoxSource = "model" | "ocr" | "none";
