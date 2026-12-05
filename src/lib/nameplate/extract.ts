import { mapBox, snapToWords } from "./boxes.ts";
import { blobToBase64, preparePlateImage } from "./image.ts";
import { completeNameplate, type LlmRequest } from "./llm.ts";
import { readWords } from "./ocr.ts";
import { parseNameplateResponse } from "./parse.ts";
import { reviewFields } from "./plausibility.ts";
import type { Box, BoxSource, ParsedField } from "./types.ts";

export interface ExtractedField extends ParsedField {
  /** Box on the full photo the user is looking at. Null until OCR confirms it. */
  box: Box | null;
  boxSource: BoxSource;
  /** Review checkbox starts off. */
  needsReview: boolean;
}

export interface Extraction {
  fields: ExtractedField[];
  warnings: string[];
}

export async function extractNameplate(args: {
  bitmap: ImageBitmap;
  crop: Box | null;
  request: LlmRequest;
  enhance: boolean;
  signal: AbortSignal;
  onProgress?: (message: string) => void;
}): Promise<Extraction> {
  args.onProgress?.("Preparing the image…");
  const prepared = await preparePlateImage(args.bitmap, args.crop, args.enhance);
  const images = [{ mime: "image/jpeg", base64: await blobToBase64(prepared.photo) }];
  if (prepared.enhanced) {
    images.push({ mime: "image/jpeg", base64: await blobToBase64(prepared.enhanced) });
  }

  args.onProgress?.("Sending the photo to the model…");
  const ocrTarget = prepared.enhanced ?? prepared.photo;
  const imageSize = { width: prepared.width, height: prepared.height };
  const [text, words] = await Promise.all([
    completeNameplate(args.request, images, args.signal, imageSize),
    readWords(ocrTarget, prepared.width, prepared.height, args.signal).catch(() => []),
  ]);
  if (args.signal.aborted) throw new DOMException("Aborted", "AbortError");

  const parsed = parseNameplateResponse(text, imageSize);
  const review = reviewFields(parsed.fields, words);
  const warnings = [...parsed.warnings, ...review.warnings];
  if (words.length === 0) {
    warnings.push(
      "No word positions were read on the photo, so values are not highlighted until they can be matched to the image.",
    );
  }

  const fields: ExtractedField[] = parsed.fields.map((field) => {
    const snapped = snapToWords(field.box, field.rawText || field.value || "", words);
    return {
      ...field,
      box: snapped.box ? mapBox(snapped.box, args.crop) : null,
      boxSource: snapped.box ? snapped.source : "none",
      needsReview: Boolean(review.needsReview[field.key]),
    };
  });

  return { fields, warnings };
}
