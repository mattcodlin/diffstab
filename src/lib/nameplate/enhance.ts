/**
 * Flatten slow illumination (glare, a hot spot on stainless) and stretch the
 * local contrast. Runs on the copy sent to the model and to OCR. The photo
 * shown to the user stays untouched.
 */
export function enhanceLuma(
  luma: Float32Array,
  width: number,
  height: number,
): Uint8ClampedArray {
  if (luma.length !== width * height || width < 2 || height < 2) {
    const copy = new Uint8ClampedArray(Math.max(0, width * height));
    for (let i = 0; i < copy.length; i++) copy[i] = luma[i] ?? 0;
    return copy;
  }

  const smallW = Math.max(32, Math.min(400, width));
  const smallH = Math.max(32, Math.round((height * smallW) / width));
  const small = downsample(luma, width, height, smallW, smallH);
  const radius = Math.max(2, Math.round(smallW * 0.045));
  const blurred = boxBlur(small, smallW, smallH, radius);
  const illum = upsample(blurred, smallW, smallH, width, height);

  const refl = new Float32Array(luma.length);
  for (let i = 0; i < luma.length; i++) refl[i] = luma[i] / Math.max(illum[i], 12);

  const { lo, hi } = percentiles(refl, 0.02, 0.985);
  const span = Math.max(hi - lo, 1e-4);
  const out = new Uint8ClampedArray(luma.length);
  for (let i = 0; i < luma.length; i++) {
    out[i] = Math.max(0, Math.min(255, Math.round(((refl[i] - lo) / span) * 255)));
  }
  return out;
}

function downsample(
  src: Float32Array,
  sw: number,
  sh: number,
  dw: number,
  dh: number,
): Float32Array {
  const dst = new Float32Array(dw * dh);
  for (let y = 0; y < dh; y++) {
    const y0 = Math.floor((y * sh) / dh);
    const y1 = Math.min(sh, Math.max(y0 + 1, Math.floor(((y + 1) * sh) / dh)));
    for (let x = 0; x < dw; x++) {
      const x0 = Math.floor((x * sw) / dw);
      const x1 = Math.min(sw, Math.max(x0 + 1, Math.floor(((x + 1) * sw) / dw)));
      let sum = 0;
      let count = 0;
      for (let yy = y0; yy < y1; yy++) {
        for (let xx = x0; xx < x1; xx++) {
          sum += src[yy * sw + xx];
          count++;
        }
      }
      dst[y * dw + x] = count ? sum / count : 0;
    }
  }
  return dst;
}

function upsample(
  src: Float32Array,
  sw: number,
  sh: number,
  dw: number,
  dh: number,
): Float32Array {
  const dst = new Float32Array(dw * dh);
  for (let y = 0; y < dh; y++) {
    const fy = ((y + 0.5) * sh) / dh - 0.5;
    const y0 = Math.max(0, Math.floor(fy));
    const y1 = Math.min(sh - 1, y0 + 1);
    const ty = Math.min(1, Math.max(0, fy - y0));
    for (let x = 0; x < dw; x++) {
      const fx = ((x + 0.5) * sw) / dw - 0.5;
      const x0 = Math.max(0, Math.floor(fx));
      const x1 = Math.min(sw - 1, x0 + 1);
      const tx = Math.min(1, Math.max(0, fx - x0));
      const v00 = src[y0 * sw + x0];
      const v10 = src[y0 * sw + x1];
      const v01 = src[y1 * sw + x0];
      const v11 = src[y1 * sw + x1];
      dst[y * dw + x] =
        (v00 * (1 - tx) + v10 * tx) * (1 - ty) + (v01 * (1 - tx) + v11 * tx) * ty;
    }
  }
  return dst;
}

function boxBlur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const tmp = new Float32Array(src.length);
  const dst = new Float32Array(src.length);
  const div = r * 2 + 1;
  const clamp = (value: number, max: number) => Math.min(max, Math.max(0, value));

  for (let y = 0; y < h; y++) {
    let sum = 0;
    for (let k = -r; k <= r; k++) sum += src[y * w + clamp(k, w - 1)];
    for (let x = 0; x < w; x++) {
      tmp[y * w + x] = sum / div;
      sum -= src[y * w + clamp(x - r, w - 1)];
      sum += src[y * w + clamp(x + r + 1, w - 1)];
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let k = -r; k <= r; k++) sum += tmp[clamp(k, h - 1) * w + x];
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = sum / div;
      sum -= tmp[clamp(y - r, h - 1) * w + x];
      sum += tmp[clamp(y + r + 1, h - 1) * w + x];
    }
  }
  return dst;
}

function percentiles(src: Float32Array, loP: number, hiP: number): { lo: number; hi: number } {
  const stride = Math.max(1, Math.floor(src.length / 20000));
  const sample: number[] = [];
  for (let i = 0; i < src.length; i += stride) sample.push(src[i]);
  sample.sort((a, b) => a - b);
  const at = (p: number) =>
    sample[Math.min(sample.length - 1, Math.max(0, Math.round(p * (sample.length - 1))))];
  return { lo: at(loP), hi: at(hiP) };
}
