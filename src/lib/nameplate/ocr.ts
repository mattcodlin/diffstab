import type { OcrWord } from "./types.ts";

interface OcrBlock {
  paragraphs?: Array<{ lines?: Array<{ words?: OcrToken[] }> }>;
}
interface OcrToken {
  text?: string;
  confidence?: number;
  bbox?: { x0: number; y0: number; x1: number; y1: number };
}

/**
 * Word boxes from Tesseract, used only to tighten highlights. Extraction does
 * not depend on this: a glare plate that OCR cannot read still keeps the
 * model's boxes.
 */
export async function readWords(
  blob: Blob,
  width: number,
  height: number,
  signal: AbortSignal,
): Promise<OcrWord[]> {
  if (signal.aborted || width < 2 || height < 2) return [];
  const tesseract = apiFrom(await import("tesseract.js"));
  const worker = await tesseract.createWorker("eng", tesseract.OEM.LSTM_ONLY);
  const timeout = new Promise<null>((resolve) => {
    const timer = setTimeout(() => resolve(null), 40000);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      resolve(null);
    });
  });
  try {
    await worker.setParameters({
      tessedit_pageseg_mode: tesseract.PSM.AUTO,
      user_defined_dpi: "300",
    });
    const recognized = await Promise.race([
      worker.recognize(blob, {}, { blocks: true, text: false }),
      timeout,
    ]);
    if (!recognized) return [];
    return wordsFromBlocks(recognized.data.blocks, width, height);
  } catch {
    return [];
  } finally {
    await worker.terminate().catch(() => undefined);
  }
}

function apiFrom(mod: unknown): {
  createWorker: (
    langs?: string,
    oem?: number,
  ) => Promise<{
    setParameters: (params: Record<string, string>) => Promise<unknown>;
    recognize: (
      image: Blob,
      options: Record<string, never>,
      output: { blocks: boolean; text: boolean },
    ) => Promise<{ data: { blocks: OcrBlock[] | null } }>;
    terminate: () => Promise<unknown>;
  }>;
  OEM: { LSTM_ONLY: number };
  PSM: { AUTO: string };
} {
  const record = mod as { createWorker?: unknown; default?: { createWorker?: unknown } };
  if (typeof record.createWorker === "function") return mod as never;
  if (record.default && typeof record.default.createWorker === "function") return record.default as never;
  throw new Error("Tesseract failed to load.");
}

function wordsFromBlocks(blocks: OcrBlock[] | null, width: number, height: number): OcrWord[] {
  if (!blocks) return [];
  const words: OcrWord[] = [];
  for (const block of blocks) {
    for (const paragraph of block.paragraphs ?? []) {
      for (const line of paragraph.lines ?? []) {
        for (const word of line.words ?? []) {
          const text = (word.text ?? "").trim();
          const bbox = word.bbox;
          if (!text || !bbox) continue;
          const x = bbox.x0 / width;
          const y = bbox.y0 / height;
          const w = (bbox.x1 - bbox.x0) / width;
          const h = (bbox.y1 - bbox.y0) / height;
          if (w <= 0 || h <= 0) continue;
          words.push({
            text,
            confidence: Math.max(0, Math.min(1, (word.confidence ?? 0) / 100)),
            box: { x, y, w, h },
          });
        }
      }
    }
  }
  return words;
}
