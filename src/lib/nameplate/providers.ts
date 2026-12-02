/**
 * Vision providers for nameplate reading.
 *
 * Change `defaultModel` here when a provider renames a model. The settings
 * panel also lets someone type any model id without a code change.
 *
 * Defaults were chosen for a static site (December 2026):
 * - gemini-3.5-flash is Google's stable flash model and accepts browser calls.
 * - gemini-3.8-flash is listed as well, in case the account's model list differs.
 * - gpt-4.1 is a vision chat model. OpenAI's own host usually needs a proxy.
 */
export type ProviderId = "gemini" | "openai" | "compatible";

export interface ProviderSpec {
  id: ProviderId;
  label: string;
  note: string;
  defaultModel: string;
  models: string[];
  defaultBaseUrl: string;
  /** True when a page can read this host's HTTP responses with fetch. */
  browserDirect: boolean;
  keyUrl: string;
  keyLabel: string;
}

export const PROVIDERS: ProviderSpec[] = [
  {
    id: "gemini",
    label: "Google Gemini",
    note: "This page can call Gemini directly. Create a key in Google AI Studio. The photo is sent to Google, and the key stays in this browser.",
    defaultModel: "gemini-3.5-flash",
    models: [
      "gemini-3.5-flash",
      "gemini-3.8-flash",
      "gemini-3-flash-preview",
      "gemini-3.1-pro-preview",
    ],
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
    browserDirect: true,
    keyUrl: "https://aistudio.google.com/apikey",
    keyLabel: "AI Studio API key",
  },
  {
    id: "openai",
    label: "OpenAI",
    note: "Browsers often cannot read OpenAI's responses. Set the base URL to a proxy you control, or choose Gemini, which this page can call directly.",
    defaultModel: "gpt-4.1",
    models: ["gpt-4.1", "gpt-4.1-mini", "gpt-5.2"],
    defaultBaseUrl: "https://api.openai.com/v1",
    browserDirect: false,
    keyUrl: "https://platform.openai.com/api-keys",
    keyLabel: "OpenAI API key",
  },
  {
    id: "compatible",
    label: "OpenAI-compatible",
    note: "Any server with POST /chat/completions — OpenRouter, a local model, or a proxy. Set the base URL and the model id.",
    defaultModel: "",
    models: [],
    defaultBaseUrl: "",
    browserDirect: true,
    keyUrl: "",
    keyLabel: "Bearer token",
  },
];

export function providerById(id: ProviderId): ProviderSpec {
  const found = PROVIDERS.find((item) => item.id === id);
  if (!found) throw new Error(`Unknown nameplate provider: ${id}`);
  return found;
}

export function isProviderId(value: string): value is ProviderId {
  return PROVIDERS.some((item) => item.id === value);
}
