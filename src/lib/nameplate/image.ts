import type { Box } from "./types.ts";
import { suggestPlateCrop } from "./crop.ts";
import { enhanceLuma } from "./enhance.ts";

export const SEND_MAX_EDGE = 2048;

export async function loadImageBitmap(file: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("This browser couldn't open that image. Try a JPEG or PNG.");
  }
}

export async function previewFromBitmap(
  bitmap: ImageBitmap,
  maxEdge = 2000,
): Promise<{ url: string; width: number; height: number }> {
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not draw the image.");
  ctx.drawImage(bitmap, 0, 0, width, height);
  const blob = await canvasToJpeg(canvas, 0.85);
  return { url: URL.createObjectURL(blob), width, height };
}

export function suggestCrop(bitmap: ImageBitmap): Box | null {
  const edge = 140;
  const scale = edge / Math.max(bitmap.width, bitmap.height);
  const width = Math.max(16, Math.round(bitmap.width * scale));
  const height = Math.max(16, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(bitmap, 0, 0, width, height);
  const data = ctx.getImageData(0, 0, width, height).data;
  const luma = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < luma.length; i++, p += 4) {
    luma[i] = (0.2126 * data[p] + 0.7152 * data[p + 1] + 0.0722 * data[p + 2]) | 0;
  }
  return suggestPlateCrop(luma, width, height);
}

export async function preparePlateImage(
  bitmap: ImageBitmap,
  crop: Box | null,
  enhance: boolean,
): Promise<{ photo: Blob; enhanced: Blob | null; width: number; height: number }> {
  const frame = crop ?? { x: 0, y: 0, w: 1, h: 1 };
  const sx = clampInt(frame.x * bitmap.width, 0, bitmap.width - 1);
  const sy = clampInt(frame.y * bitmap.height, 0, bitmap.height - 1);
  const sw = clampInt(frame.w * bitmap.width, 1, bitmap.width - sx);
  const sh = clampInt(frame.h * bitmap.height, 1, bitmap.height - sy);
  const scale = Math.min(SEND_MAX_EDGE / Math.max(sw, sh), 1.25);
  const width = Math.max(1, Math.round(sw * scale));
  const height = Math.max(1, Math.round(sh * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Could not draw the nameplate.");
  ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, width, height);
  const photo = await canvasToJpeg(canvas, 0.9);

  let enhanced: Blob | null = null;
  if (enhance) {
    const image = ctx.getImageData(0, 0, width, height);
    const luma = new Float32Array(width * height);
    for (let i = 0, p = 0; i < luma.length; i++, p += 4) {
      luma[i] = 0.2126 * image.data[p] + 0.7152 * image.data[p + 1] + 0.0722 * image.data[p + 2];
    }
    const gray = enhanceLuma(luma, width, height);
    for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
      image.data[p] = image.data[p + 1] = image.data[p + 2] = gray[i];
    }
    ctx.putImageData(image, 0, 0);
    enhanced = await canvasToJpeg(canvas, 0.86);
  }
  return { photo, enhanced, width, height };
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const size = 0x8000;
  for (let i = 0; i < bytes.length; i += size) {
    binary += String.fromCharCode(...bytes.subarray(i, i + size));
  }
  return btoa(binary);
}

function canvasToJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Could not encode the image."))),
      "image/jpeg",
      quality,
    );
  });
}

function clampInt(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)));
}
