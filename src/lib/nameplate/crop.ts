import type { Box } from "./types.ts";

/**
 * Suggest a crop around the bright metal plate. The caller shows it for the
 * user to accept or drag. A uniform image returns null.
 */
export function suggestPlateCrop(luma: Uint8Array, width: number, height: number): Box | null {
  if (width < 16 || height < 16 || luma.length < width * height) return null;
  const integral = buildIntegral(luma, width, height);
  let best: { score: number; x0: number; y0: number; x1: number; y1: number; ring: number } | null =
    null;

  const yStep = Math.max(2, Math.round(height / 48));
  const xStep = Math.max(2, Math.round(width / 48));
  for (let y0 = 0; y0 < height - 8; y0 += yStep) {
    for (let x0 = 0; x0 < width - 8; x0 += xStep) {
      for (let hh = Math.round(height * 0.32); hh <= Math.round(height * 0.92); hh += yStep * 2) {
        const y1 = y0 + hh;
        if (y1 > height) break;
        for (let ww = Math.round(width * 0.3); ww <= Math.round(width * 0.88); ww += xStep * 2) {
          const x1 = x0 + ww;
          if (x1 > width) break;
          const aspect = ww / hh;
          if (aspect < 0.55 || aspect > 1.4) continue;
          const area = ww * hh;
          const frac = area / (width * height);
          if (frac < 0.14 || frac > 0.62) continue;
          const inside = rectSum(integral, width, x0, y0, x1, y1) / area;
          const margin = Math.max(3, Math.round(0.05 * Math.min(width, height)));
          const ox0 = Math.max(0, x0 - margin);
          const oy0 = Math.max(0, y0 - margin);
          const ox1 = Math.min(width, x1 + margin);
          const oy1 = Math.min(height, y1 + margin);
          const outerArea = (ox1 - ox0) * (oy1 - oy0) - area;
          if (outerArea < 16) continue;
          const ring =
            (rectSum(integral, width, ox0, oy0, ox1, oy1) -
              rectSum(integral, width, x0, y0, x1, y1)) /
            outerArea;
          const contrast = inside - ring;
          if (inside < 120 || contrast < 12) continue;
          const score = contrast + 0.05 * inside;
          if (!best || score > best.score) best = { score, x0, y0, x1, y1, ring };
        }
      }
    }
  }
  if (!best) return null;

  let { x0, y0, x1, y1, ring } = best;
  const threshold = ring + 18;
  while (y0 < y1 - 8 && rowMean(integral, width, x0, x1, y0) < threshold) y0++;
  while (y1 < height - 1 && rowMean(integral, width, x0, x1, y1) > threshold) y1++;
  while (x0 < x1 - 8 && colMean(integral, width, y0, y1, x0) < threshold) x0++;
  while (x1 < width - 1 && colMean(integral, width, y0, y1, x1) > threshold) x1++;

  // The lower edge of a plate is often duller than the glare in the middle.
  // Keep walking, then add a pad, so the crop errs toward including that edge.
  const soft = ring + 6;
  let extra = 0;
  const extraLimit = Math.round(height * 0.14);
  while (y1 < height - 1 && extra < extraLimit && rowMean(integral, width, x0, x1, y1) > soft) {
    y1++;
    extra++;
  }
  y1 = Math.min(height, y1 + Math.round(height * 0.04));

  const sticker = darkStickerBottom(luma, width, x0, y0, x1, y1);
  const cutSticker = sticker > y0;
  if (cutSticker) y0 = sticker;

  const padX = Math.round(width * 0.015);
  x0 = Math.max(0, x0 - padX);
  x1 = Math.min(width, x1 + padX);
  if (!cutSticker) y0 = Math.max(0, y0 - Math.round(height * 0.008));
  if (x1 - x0 < 8 || y1 - y0 < 8) return null;
  return { x: x0 / width, y: y0 / height, w: (x1 - x0) / width, h: (y1 - y0) / height };
}

function buildIntegral(luma: Uint8Array, width: number, height: number): Float64Array {
  const integral = new Float64Array((width + 1) * (height + 1));
  for (let y = 1; y <= height; y++) {
    let row = 0;
    for (let x = 1; x <= width; x++) {
      row += luma[(y - 1) * width + (x - 1)];
      integral[y * (width + 1) + x] = integral[(y - 1) * (width + 1) + x] + row;
    }
  }
  return integral;
}

function rectSum(
  integral: Float64Array,
  width: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): number {
  const stride = width + 1;
  return (
    integral[y1 * stride + x1] -
    integral[y0 * stride + x1] -
    integral[y1 * stride + x0] +
    integral[y0 * stride + x0]
  );
}

function rowMean(
  integral: Float64Array,
  width: number,
  x0: number,
  x1: number,
  y: number,
): number {
  return rectSum(integral, width, x0, y, x1, y + 1) / Math.max(1, x1 - x0);
}

function colMean(
  integral: Float64Array,
  width: number,
  y0: number,
  y1: number,
  x: number,
): number {
  return rectSum(integral, width, x, y0, x + 1, y1) / Math.max(1, y1 - y0);
}

/** Move the top edge below a small black asset sticker sitting above the plate. */
function darkStickerBottom(
  luma: Uint8Array,
  width: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): number {
  const boxW = x1 - x0;
  const limit = y0 + Math.floor((y1 - y0) * 0.42);
  let last = -1;
  for (let y = y0; y < limit; y++) {
    let run = 0;
    let best = 0;
    for (let x = x0; x < x1; x++) {
      if (luma[y * width + x] < 115) {
        run++;
        if (run > best) best = run;
      } else {
        run = 0;
      }
    }
    if (best > boxW * 0.06 && best < boxW * 0.4) last = y;
  }
  if (last < 0) return y0;
  const next = Math.min(y1 - 8, last + 2);
  if (y1 - next < (y1 - y0) * 0.55) return y0;
  return next;
}
