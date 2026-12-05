import { nameplatePrompt } from "./prompt.ts";
import { providerById, type ProviderId } from "./providers.ts";

export interface LlmRequest {
  providerId: ProviderId;
  model: string;
  baseUrl: string;
  apiKey: string;
}

export interface LlmImage {
  mime: string;
  base64: string;
}

/** Output budget. Gemini thinking tokens count against this cap. */
export const OUTPUT_TOKEN_CAP = 16384;

/** Thinking budget so a long chain of thought cannot consume the whole reply. */
export const THINKING_TOKEN_BUDGET = 8192;

export class LlmError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = "LlmError";
    this.status = status;
  }
}

export async function completeNameplate(
  request: LlmRequest,
  images: LlmImage[],
  signal: AbortSignal,
  size?: { width: number; height: number },
): Promise<string> {
  const endpoint = assertEndpoint(request.baseUrl || providerById(request.providerId).defaultBaseUrl);
  const model = request.model.trim();
  const apiKey = request.apiKey.trim();
  if (!model) throw new LlmError("Set a model id before reading a nameplate.");
  if (!apiKey) throw new LlmError("Add an API key before reading a nameplate.");
  if (images.length === 0) throw new LlmError("There is no image to send.");

  if (request.providerId === "gemini") {
    return gemini(endpoint, model, apiKey, images, signal, size);
  }
  return openAiCompatible(endpoint, model, apiKey, images, signal, size);
}

async function gemini(
  baseUrl: string,
  model: string,
  apiKey: string,
  images: LlmImage[],
  signal: AbortSignal,
  size?: { width: number; height: number },
): Promise<string> {
  const url = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent`;
  const parts = [
    { text: nameplatePrompt(images.length, size) },
    ...images.map((image) => ({
      inlineData: { mimeType: image.mime, data: image.base64 },
    })),
  ];
  const plans = [
    { schema: true, thinking: true },
    { schema: true, thinking: false },
    { schema: false, thinking: false },
  ];
  let last: HttpResult | null = null;
  for (const plan of plans) {
    last = await postJson(
      url,
      { contents: [{ role: "user", parts }], generationConfig: geminiConfig(plan) },
      { "x-goog-api-key": apiKey },
      signal,
    );
    if (last.ok) return textFromGemini(last.body);
    if (last.status !== 400) break;
  }
  throw new LlmError(
    httpFailureMessage("Gemini", last?.status ?? 0, last?.body, model),
    last?.status,
  );
}

function geminiConfig(plan: { schema: boolean; thinking: boolean }): Record<string, unknown> {
  const generationConfig: Record<string, unknown> = {
    temperature: 0,
    maxOutputTokens: OUTPUT_TOKEN_CAP,
    responseMimeType: "application/json",
  };
  if (plan.schema) generationConfig.responseSchema = GEMINI_SCHEMA;
  if (plan.thinking) generationConfig.thinkingConfig = { thinkingBudget: THINKING_TOKEN_BUDGET };
  return generationConfig;
}

async function openAiCompatible(
  baseUrl: string,
  model: string,
  apiKey: string,
  images: LlmImage[],
  signal: AbortSignal,
  size?: { width: number; height: number },
): Promise<string> {
  const url = `${baseUrl}/chat/completions`;
  const content = [
    { type: "text", text: nameplatePrompt(images.length, size) },
    ...images.map((image) => ({
      type: "image_url",
      image_url: { url: `data:${image.mime};base64,${image.base64}` },
    })),
  ];
  const strict = {
    model,
    temperature: 0,
    max_tokens: OUTPUT_TOKEN_CAP,
    response_format: { type: "json_object" },
    messages: [{ role: "user", content }],
  };
  const loose = { model, max_tokens: OUTPUT_TOKEN_CAP, messages: [{ role: "user", content }] };
  const headers = { Authorization: `Bearer ${apiKey}` };
  const first = await postJson(url, strict, headers, signal);
  if (first.ok) return textFromOpenAI(first.body);
  if (first.status === 400) {
    const second = await postJson(url, loose, headers, signal);
    if (second.ok) return textFromOpenAI(second.body);
    throw new LlmError(
      httpFailureMessage("The model server", second.status, second.body, model),
      second.status,
    );
  }
  throw new LlmError(
    httpFailureMessage("The model server", first.status, first.body, model),
    first.status,
  );
}

interface HttpResult {
  ok: boolean;
  status: number;
  body: unknown;
}

async function postJson(
  url: string,
  body: unknown,
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<HttpResult> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") throw err;
    throw new LlmError(
      "The browser could not read the model response. Gemini can be called directly from this page. For OpenAI, set the base URL to a proxy you control.",
    );
  }
  const text = await response.text();
  let parsed: unknown = text;
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = text;
  }
  return { ok: response.ok, status: response.status, body: parsed };
}

export function textFromGemini(body: unknown): string {
  const reason = dig(body, ["candidates", 0, "finishReason"]);
  if (reason === "MAX_TOKENS") {
    throw new LlmError(
      "Gemini stopped at the output token limit (MAX_TOKENS), so the nameplate JSON was cut off and nothing was filled. Crop tighter around the plate and read again.",
    );
  }
  const parts = dig(body, ["candidates", 0, "content", "parts"]);
  if (!Array.isArray(parts)) {
    throw new LlmError(providerMessage("Gemini", 200, body) || "Gemini returned no text.");
  }
  const visible = parts
    .filter((part) => part && typeof part === "object" && !(part as { thought?: boolean }).thought)
    .map((part) => (part as { text?: string }).text ?? "")
    .filter((text) => text.trim().length > 0);
  const fallback = parts
    .map((part) => (part && typeof part === "object" ? (part as { text?: string }).text ?? "" : ""))
    .filter((text) => text.trim().length > 0);
  const text = (visible.length > 0 ? visible : fallback).join("\n");
  if (!text.trim()) throw new LlmError("Gemini returned an empty reply.");
  return text;
}

export function textFromOpenAI(body: unknown): string {
  const reason = dig(body, ["choices", 0, "finish_reason"]);
  if (reason === "length") {
    throw new LlmError(
      "The model stopped because the reply hit its length limit, so the nameplate JSON was cut off and nothing was filled. Crop tighter around the plate and read again.",
    );
  }
  const content = dig(body, ["choices", 0, "message", "content"]);
  if (typeof content === "string" && content.trim()) return content;
  if (Array.isArray(content)) {
    const text = content
      .map((part) => (part && typeof part === "object" ? (part as { text?: string }).text ?? "" : ""))
      .join("\n");
    if (text.trim()) return text;
  }
  throw new LlmError(providerMessage("The model server", 200, body) || "The model returned no text.");
}

export function assertEndpoint(baseUrl: string): string {
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new LlmError("The endpoint URL is not valid.");
  }
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) {
    throw new LlmError("The endpoint must be https, or http on localhost.");
  }
  return url.toString().replace(/\/$/, "");
}

export function httpFailureMessage(
  who: string,
  status: number,
  body: unknown,
  model: string,
): string {
  if (status === 429) {
    return `${who} returned 429 for ${model || "this model"}. Pro models have a free-tier limit of 0. Use gemini-3.5-flash, the default, or enable billing on this API key.`;
  }
  return providerMessage(who, status, body);
}

function providerMessage(who: string, status: number, body: unknown): string {
  const message = errorText(body);
  if (message) return `${who} (${status}): ${message.slice(0, 280)}`;
  return `${who} returned status ${status}.`;
}

function errorText(body: unknown): string {
  if (!body) return "";
  if (typeof body === "string") return body;
  if (typeof body !== "object") return "";
  const record = body as { error?: { message?: string } | string; message?: string };
  if (typeof record.error === "string") return record.error;
  if (record.error && typeof record.error.message === "string") return record.error.message;
  if (typeof record.message === "string") return record.message;
  return "";
}

function dig(value: unknown, path: Array<string | number>): unknown {
  let current = value;
  for (const key of path) {
    if (current == null) return undefined;
    if (typeof key === "number") {
      if (!Array.isArray(current)) return undefined;
      current = current[key];
    } else {
      if (typeof current !== "object") return undefined;
      current = (current as Record<string, unknown>)[key];
    }
  }
  return current;
}

const GEMINI_SCHEMA = {
  type: "OBJECT",
  properties: {
    warnings: { type: "ARRAY", items: { type: "STRING", maxLength: 300 } },
    fields: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          key: { type: "STRING" },
          value: { type: "STRING" },
          rawText: { type: "STRING", maxLength: 120 },
          note: { type: "STRING", maxLength: 300 },
          confidence: { type: "NUMBER" },
          box: { type: "ARRAY", items: { type: "NUMBER" } },
        },
        required: ["key", "value", "rawText"],
      },
    },
  },
  required: ["warnings", "fields"],
};
