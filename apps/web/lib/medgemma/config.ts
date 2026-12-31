// apps/web/lib/medgemma/config.ts
//
// The one connection to a model (docs/features/medgemma, R1, D2): address, key and model name,
// from the web app's environment like TRANSLATION_SERVICE_URL. Any OpenAI-compatible server
// answers (llama.cpp server, Ollama). Unset address: MedGemma is not connected, and every
// MedGemma button shows greyed with the docs link (D4).

export interface MedGemmaConnection {
  /** Base address without a trailing slash or `/v1`. */
  url: string;
  apiKey: string | null;
  /** Sent as `model` (llama.cpp ignores it; Ollama needs it). */
  model: string | null;
}

/** The address as typed, cut to its base: no trailing slash, no `/v1`. Null when unusable. */
export function baseAddress(raw: string | undefined | null): string | null {
  const v = (raw ?? "").trim();
  if (!v) return null;
  let u: URL;
  try {
    u = new URL(v);
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  let path = u.pathname.replace(/\/+$/, "");
  if (path.endsWith("/v1")) path = path.slice(0, -3);
  return `${u.protocol}//${u.host}${path}`;
}

/** The connection, or null when MEDGEMMA_URL is unset (or not an http address). */
export function medgemmaConnection(): MedGemmaConnection | null {
  const url = baseAddress(process.env.MEDGEMMA_URL);
  if (!url) return null;
  const apiKey = (process.env.MEDGEMMA_API_KEY ?? "").trim() || null;
  const model = (process.env.MEDGEMMA_MODEL ?? "").trim() || null;
  return { url, apiKey, model };
}

/** Shown in the admin section: the address without a key, and whether a key and model are set. */
export function connectionHint(): { url: string | null; keySet: boolean; model: string | null } {
  const c = medgemmaConnection();
  return { url: c?.url ?? null, keySet: Boolean(c?.apiKey), model: c?.model ?? null };
}
