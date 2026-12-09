// Client-side AI provider settings, persisted to localStorage so they survive refreshes.
// These are relayed to the game server, which forwards generation requests through the
// provider-agnostic AI bridge (aibridge.go on :8090) to any OpenAI-compatible or Gemini upstream.

export type AiProviderKind = 'openai' | 'gemini';
export type AiThinkingLevel = 'off' | 'low' | 'normal';

export interface AiSettings {
  /** URL of the provider-agnostic AI bridge (aibridge.go), e.g. http://127.0.0.1:8090 */
  bridgeUrl: string;
  /** true = Google Gemini native upstream; false = OpenAI-compatible endpoint */
  provider: AiProviderKind;
  /** Upstream base URL (OpenAI-compatible, without /chat/completions). Ignored when provider==='gemini'. */
  baseUrl: string;
  apiKey: string;
  model: string;
  thinking: AiThinkingLevel;
}

const STORAGE_KEY = 'primus.ai.settings.v1';

export const GEMINI_DEFAULT_BASE = 'https://generativelanguage.googleapis.com/v1beta';

/**
 * Default AI bridge URL that follows the browser's address-bar hostname with the
 * bridge port (:8090). This way opening the game from another device on the LAN
 * (e.g. a phone via http://192.168.x.x:3000) automatically targets the bridge on
 * the same host instead of a hardcoded 127.0.0.1.
 */
export function defaultBridgeUrl(): string {
  try {
    if (typeof window !== 'undefined' && window.location?.hostname) {
      return `${window.location.protocol}//${window.location.hostname}:8090`;
    }
  } catch {
    /* ignore (SSR / file://) */
  }
  return 'http://127.0.0.1:8090';
}

export const DEFAULT_AI_SETTINGS: AiSettings = {
  bridgeUrl: defaultBridgeUrl(),
  provider: 'openai',
  baseUrl: '',
  apiKey: '',
  model: '',
  thinking: 'low',
};

export function loadAiSettings(): AiSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AI_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AiSettings>;
    const merged = { ...DEFAULT_AI_SETTINGS, ...parsed };
    // Migrate an old hardcoded loopback bridge to the current address-bar host so the
    // bridge keeps working when the game is opened from another device on the LAN.
    // A user-filled custom host (different from the old default) is left untouched.
    const legacy = ['http://127.0.0.1:8090', 'http://localhost:8090'];
    if (legacy.includes(merged.bridgeUrl?.trim())) {
      merged.bridgeUrl = defaultBridgeUrl();
    }
    return merged;
  } catch {
    return { ...DEFAULT_AI_SETTINGS };
  }
}

export function saveAiSettings(settings: AiSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    /* private mode: do not persist */
  }
}

/** Effective upstream base URL sent to the bridge for the current provider. */
export function effectiveBaseUrl(s: AiSettings): string {
  if (s.provider === 'gemini') return s.baseUrl?.trim() || GEMINI_DEFAULT_BASE;
  return s.baseUrl?.trim() || '';
}

/** True when enough fields are filled for the bridge to attempt a request. */
export function isAiConfigured(s: AiSettings): boolean {
  if (!s.bridgeUrl.trim()) return false;
  if (!s.model.trim()) return false;
  if (s.provider === 'gemini') return Boolean(s.apiKey.trim()) || Boolean(s.baseUrl.trim());
  return Boolean(effectiveBaseUrl(s)) && Boolean(s.apiKey.trim());
}
