import { readFileSync, writeFileSync } from "node:fs";
import { completeNameplate } from "../src/lib/nameplate/llm.ts";
import { parseNameplateResponse } from "../src/lib/nameplate/parse.ts";
import { isProviderId, providerById } from "../src/lib/nameplate/providers.ts";

const imagePath = process.argv[2];
const enhancedPath = process.argv[3];
const outPath = process.argv[4] ?? "/tmp/nameplate/result.json";
if (!imagePath) {
  console.error(
    "Usage: node --experimental-strip-types scripts/read-nameplate.ts <image.jpg> [enhanced.jpg] [out.json]",
  );
  process.exit(1);
}

const providerId = process.env.NAMEPLATE_PROVIDER ?? "gemini";
if (!isProviderId(providerId)) {
  console.error(`Unknown NAMEPLATE_PROVIDER ${providerId}`);
  process.exit(1);
}
const spec = providerById(providerId);
const apiKey = process.env.NAMEPLATE_API_KEY ?? "";
if (!apiKey) {
  console.error("Set NAMEPLATE_API_KEY. The key is not stored by this script.");
  process.exit(1);
}

const images = [
  { mime: "image/jpeg", base64: readFileSync(imagePath).toString("base64") },
];
if (enhancedPath) {
  images.push({ mime: "image/jpeg", base64: readFileSync(enhancedPath).toString("base64") });
}

const header = readFileSync(imagePath);
const size = jpegSize(header);
const text = await completeNameplate(
  {
    providerId,
    model: process.env.NAMEPLATE_MODEL || spec.defaultModel,
    baseUrl: process.env.NAMEPLATE_BASE_URL || spec.defaultBaseUrl,
    apiKey,
  },
  images,
  new AbortController().signal,
  size,
);
const parsed = parseNameplateResponse(text, size);
writeFileSync(outPath, JSON.stringify({ parsed, raw: text }, null, 2));

function jpegSize(buf: Buffer): { width: number; height: number } | undefined {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return undefined;
  let i = 2;
  while (i + 8 < buf.length) {
    if (buf[i] !== 0xff) {
      i += 1;
      continue;
    }
    const marker = buf[i + 1];
    if (marker === 0xd8 || marker === 0xd9) {
      i += 2;
      continue;
    }
    const length = buf.readUInt16BE(i + 2);
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    i += 2 + length;
  }
  return undefined;
}
console.log(JSON.stringify(parsed, null, 2));
