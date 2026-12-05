import type { Box, BoxSource, OcrWord } from "./types.ts";
import { clampBox } from "./parse.ts";

/** Map a box from the sent crop back onto the full photo. `frame` null means the whole image. */
export function mapBox(box: Box, frame: Box | null): Box | null {
  if (!frame) return clampBox(box);
  return clampBox({
    x: frame.x + box.x * frame.w,
    y: frame.y + box.y * frame.h,
    w: box.w * frame.w,
    h: box.h * frame.h,
  });
}

/**
 * A highlight is drawn only when OCR words match the extracted text.
 * The model's box is a hint for which copy to pick. It is never drawn on its own.
 * A distinctive string (a decimal, a code, or a long volts figure) may match
 * anywhere on the image when nothing sits near the model's box.
 */
export function snapToWords(
  model: Box | null,
  rawText: string,
  words: OcrWord[],
): { box: Box | null; source: BoxSource } {
  const wanted = tokens(rawText);
  if (wanted.length === 0 || words.length === 0) {
    return { box: null, source: "none" };
  }

  const candidates: { score: number; box: Box }[] = [];
  for (const line of linesOf(words)) {
    const maxWindow = Math.min(line.length, wanted.length + 2, 8);
    for (let start = 0; start < line.length; start++) {
      for (let size = 1; size <= maxWindow && start + size <= line.length; size++) {
        const window = line.slice(start, start + size);
        const score = alignScore(wanted, window.map((word) => word.text));
        if (score < 0.5) continue;
        const box = unionBox(window);
        if (box) candidates.push({ score, box });
      }
    }
  }
  if (candidates.length === 0) return { box: null, source: "none" };

  if (model) {
    const near = candidates
      .filter((item) => item.score >= 0.5 && centerDist(item.box, model) <= 0.15)
      .sort(
        (a, b) => b.score - a.score || centerDist(a.box, model) - centerDist(b.box, model),
      );
    if (near[0]) return { box: near[0].box, source: "ocr" };
  }

  if (isDistinctive(rawText)) {
    const best = [...candidates].sort((a, b) => b.score - a.score)[0];
    if (best && best.score >= 0.75) return { box: best.box, source: "ocr" };
  }
  return { box: null, source: "none" };
}

function isDistinctive(text: string): boolean {
  return tokens(text).some(
    (token) => /[a-z.]/.test(token) || token.replace(/\D/g, "").length >= 5,
  );
}

export function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/(\d),(\d)/g, "$1.$2")
    .split(/[^a-z0-9.]+/)
    .map(normalizeToken)
    .filter((token) => token.length > 1 || /\d/.test(token));
}

function linesOf(words: OcrWord[]): OcrWord[][] {
  const sorted = [...words]
    .filter((word) => word.text.trim() && word.box.w > 0 && word.box.h > 0)
    .sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);
  const lines: OcrWord[][] = [];
  for (const word of sorted) {
    const line = lines.find((candidate) => {
      const ref = candidate[0];
      const overlap =
        Math.min(ref.box.y + ref.box.h, word.box.y + word.box.h) -
        Math.max(ref.box.y, word.box.y);
      return overlap > 0.4 * Math.min(ref.box.h, word.box.h);
    });
    if (line) line.push(word);
    else lines.push([word]);
  }
  for (const line of lines) line.sort((a, b) => a.box.x - b.box.x);
  return lines;
}

function alignScore(wanted: string[], words: string[]): number {
  const normalized = words.map(normalizeToken);
  let index = 0;
  let sum = 0;
  let hits = 0;
  for (const token of wanted) {
    while (index < normalized.length && tokenScore(token, normalized[index]) < 0.6) index++;
    if (index >= normalized.length) break;
    sum += tokenScore(token, normalized[index]);
    hits++;
    index++;
  }
  if (hits / wanted.length < 0.5) return 0;
  return sum / wanted.length;
}

function tokenScore(token: string, word: string): number {
  if (!token || !word) return 0;
  if (token === word) return 1;
  const left = Number(token);
  const right = Number(word);
  if (Number.isFinite(left) && Number.isFinite(right)) {
    const scale = Math.max(1, Math.abs(left));
    if (Math.abs(left - right) <= 0.02 * scale) return 1;
  }
  const digits = (value: string) => value.replace(/\./g, "");
  if (digits(token).length >= 2 && digits(token) === digits(word)) return 0.85;
  if (token.length >= 3 && (word.includes(token) || token.includes(word))) return 0.7;
  return 0;
}

function normalizeToken(value: string): string {
  return value.toLowerCase().replace(/(\d),(\d)/g, "$1.$2").replace(/[^a-z0-9.]+/g, "");
}

function unionBox(words: OcrWord[]): Box | null {
  const x0 = Math.min(...words.map((word) => word.box.x));
  const y0 = Math.min(...words.map((word) => word.box.y));
  const x1 = Math.max(...words.map((word) => word.box.x + word.box.w));
  const y1 = Math.max(...words.map((word) => word.box.y + word.box.h));
  return clampBox({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
}

function centerDist(a: Box, b: Box): number {
  return Math.hypot(a.x + a.w / 2 - (b.x + b.w / 2), a.y + a.h / 2 - (b.y + b.h / 2));
}
