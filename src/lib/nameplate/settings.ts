import {
  isProviderId,
  providerById,
  type ProviderId,
} from "./providers.ts";

const STORE_KEY = "diffstab-nameplate-llm-v1";

export interface LlmSettings {
  providerId: ProviderId;
  model: string;
  baseUrl: string;
  enhance: boolean;
  apiKey: string;
}

interface Stored {
  providerId: ProviderId;
  enhance: boolean;
  byProvider: Partial<Record<ProviderId, { model: string; baseUrl: string }>>;
  keys: Partial<Record<ProviderId, string>>;
}

export function defaultLlmSettings(): LlmSettings {
  const spec = providerById("gemini");
  return {
    providerId: "gemini",
    model: spec.defaultModel,
    baseUrl: spec.defaultBaseUrl,
    enhance: true,
    apiKey: "",
  };
}

export function loadLlmSettings(): LlmSettings {
  const stored = read();
  if (!stored) return defaultLlmSettings();
  return withProvider(stored, stored.providerId, stored.enhance);
}

export function saveLlmSettings(settings: LlmSettings): void {
  const stored = read() ?? {
    providerId: settings.providerId,
    enhance: settings.enhance,
    byProvider: {},
    keys: {},
  };
  stored.providerId = settings.providerId;
  stored.enhance = settings.enhance;
  stored.byProvider[settings.providerId] = {
    model: settings.model.trim(),
    baseUrl: settings.baseUrl.trim(),
  };
  const key = settings.apiKey.trim();
  if (key) stored.keys[settings.providerId] = key;
  else delete stored.keys[settings.providerId];
  write(stored);
}

export function settingsForProvider(current: LlmSettings, providerId: ProviderId): LlmSettings {
  const stored = read();
  return withProvider(stored, providerId, current.enhance);
}

function withProvider(
  stored: Stored | null,
  providerId: ProviderId,
  enhance: boolean,
): LlmSettings {
  const spec = providerById(providerId);
  const saved = stored?.byProvider?.[providerId];
  return {
    providerId,
    model: saved?.model?.trim() || spec.defaultModel,
    baseUrl: saved?.baseUrl?.trim() || spec.defaultBaseUrl,
    enhance,
    apiKey: stored?.keys?.[providerId] ?? "",
  };
}

function read(): Stored | null {
  const storage = browserStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(STORE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Stored>;
    if (!parsed.providerId || !isProviderId(parsed.providerId)) return null;
    return {
      providerId: parsed.providerId,
      enhance: parsed.enhance !== false,
      byProvider: parsed.byProvider ?? {},
      keys: parsed.keys ?? {},
    };
  } catch {
    return null;
  }
}

function write(stored: Stored): void {
  const storage = browserStorage();
  if (!storage) return;
  try {
    storage.setItem(STORE_KEY, JSON.stringify(stored));
  } catch {
    /* private mode or a full disk */
  }
}

function browserStorage(): Storage | null {
  try {
    if (typeof localStorage === "undefined") return null;
    return localStorage;
  } catch {
    return null;
  }
}
