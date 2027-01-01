// apps/web/lib/medgemma/client.ts
//
// The one client for the model (docs/features/medgemma, R1): the OpenAI-style API that llama.cpp
// server and Ollama both speak. Requests go one at a time from the batch runner, a Suggest now
// button or the admin's test prompt. Nothing here logs prompt text or answers.
import { noteRequestEnd, noteRequestStart } from "./activity";
import type { MedGemmaConnection } from "./config";

export class MedGemmaError extends Error {
  constructor(
    message: string,
    /** "timeout" | "unreachable" | "refused" (HTTP error) | "bad_answer" */
    readonly kind: "timeout" | "unreachable" | "refused" | "bad_answer",
  ) {
    super(message);
  }
}

/**
 * The shortest wait for one answer. A model that sleeps when idle (llama.cpp
 * `--sleep-idle-seconds`) took about 30 s to wake and answer, a warm one about 10 s (measured
 * from the demo server, December 2026): 90 s leaves room for a slow machine.
 */
export const MEDGEMMA_CALL_TIMEOUT_MS = 90_000;

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

function headers(c: MedGemmaConnection): Record<string, string> {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  if (c.apiKey) h.Authorization = `Bearer ${c.apiKey}`;
  return h;
}

async function call(f: FetchLike, url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    return await f(url, { ...init, signal: ac.signal, cache: "no-store" });
  } catch (error) {
    if (ac.signal.aborted) throw new MedGemmaError(`No answer within ${Math.round(timeoutMs / 1000)} s`, "timeout");
    // The cause can quote the address; say only that it could not be reached.
    void error;
    throw new MedGemmaError("The model's address could not be reached", "unreachable");
  } finally {
    clearTimeout(timer);
  }
}

export interface ChatRequest {
  system: string;
  user: string;
  /** Forces the answer into this JSON shape (D5). Omitted: free text (the test prompt). */
  schema?: Record<string, unknown>;
  maxTokens: number;
  timeoutMs: number;
}

export interface ChatAnswer {
  content: string;
  /** The model that answered, as the server names it. */
  model: string | null;
  finishReason: string | null;
  promptTokens: number | null;
  completionTokens: number | null;
  ms: number;
}

/** One chat request at temperature 0. Throws MedGemmaError. */
export async function chat(c: MedGemmaConnection, req: ChatRequest, f: FetchLike = fetch): Promise<ChatAnswer> {
  const body: Record<string, unknown> = {
    messages: [
      { role: "system", content: req.system },
      { role: "user", content: req.user },
    ],
    temperature: 0,
    max_tokens: req.maxTokens,
    stream: false,
  };
  if (c.model) body.model = c.model;
  if (req.schema) body.response_format = { type: "json_schema", json_schema: { name: "answer", schema: req.schema } };
  const t0 = Date.now();
  // Counted for GET /api/medgemma/hold: is the model idle (asleep) yet? (activity.ts)
  noteRequestStart();
  let out: any;
  try {
    const res = await call(f, `${c.url}/v1/chat/completions`, { method: "POST", headers: headers(c), body: JSON.stringify(body) }, req.timeoutMs);
    if (!res.ok) throw new MedGemmaError(`The model answered ${res.status}`, "refused");
    try {
      out = await res.json();
    } catch {
      throw new MedGemmaError("The model's answer was not JSON", "bad_answer");
    }
  } finally {
    noteRequestEnd();
  }
  const choice = out?.choices?.[0];
  const content = typeof choice?.message?.content === "string" ? choice.message.content : "";
  return {
    content,
    model: typeof out?.model === "string" ? modelName(out.model) : null,
    finishReason: typeof choice?.finish_reason === "string" ? choice.finish_reason : null,
    promptTokens: typeof out?.usage?.prompt_tokens === "number" ? out.usage.prompt_tokens : null,
    completionTokens: typeof out?.usage?.completion_tokens === "number" ? out.usage.completion_tokens : null,
    ms: Date.now() - t0,
  };
}

export interface HealthAnswer {
  reached: boolean;
  /** No answer in time: the model may be waking up from its idle sleep (not down). */
  waking: boolean;
  /** Models the server lists (`/v1/models`), at most five names. */
  models: string[];
  ms: number;
  problem: string | null;
}

/**
 * A model's name as the admin reads it: llama.cpp started without an alias names the model by its
 * file path, so only the file name is kept (no folder of the model's machine is shown).
 */
export function modelName(raw: string): string {
  return (raw.split(/[\\/]/).pop() || raw).slice(0, 120);
}

/** Is the address answering, and which model does it serve? Never throws. */
export async function checkHealth(c: MedGemmaConnection, f: FetchLike = fetch, timeoutMs = 8000): Promise<HealthAnswer> {
  const t0 = Date.now();
  try {
    const res = await call(f, `${c.url}/v1/models`, { method: "GET", headers: headers(c) }, timeoutMs);
    if (!res.ok) return { reached: false, waking: false, models: [], ms: Date.now() - t0, problem: `The model's server answered ${res.status}` };
    const out: any = await res.json().catch(() => null);
    const list: unknown[] = Array.isArray(out?.data) ? out.data : Array.isArray(out?.models) ? out.models : [];
    const models = list
      .map((m: any) => (typeof m?.id === "string" ? m.id : typeof m?.name === "string" ? m.name : null))
      .filter((m): m is string => Boolean(m))
      .map(modelName)
      .slice(0, 5);
    return { reached: true, waking: false, models, ms: Date.now() - t0, problem: null };
  } catch (error) {
    // A slow first answer after the model's idle sleep is waking up, not down.
    if (error instanceof MedGemmaError && error.kind === "timeout") {
      return { reached: false, waking: true, models: [], ms: Date.now() - t0, problem: "Waking up: no answer yet (the first answer after a sleep can take about 30 s)" };
    }
    return { reached: false, waking: false, models: [], ms: Date.now() - t0, problem: error instanceof MedGemmaError ? error.message : "Could not check" };
  }
}

/** The test answer's text: the JSON's `answer`, or the raw text when a server ignored the schema. */
export function testAnswerText(content: string): string {
  const raw = content.trim();
  try {
    const v = JSON.parse(raw) as { answer?: unknown };
    if (v && typeof v.answer === "string") return v.answer.trim();
  } catch {
    // not JSON
  }
  return raw;
}
