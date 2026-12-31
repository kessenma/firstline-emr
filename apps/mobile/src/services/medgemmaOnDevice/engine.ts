// apps/mobile/src/services/medgemmaOnDevice/engine.ts
//
// MedGemmaOnDevice: the one place that knows the runtime (OD12: llama.rn, which runs the server's
// own GGUF with the llama.cpp the server uses; docs/features/medgemma/on-device-d1.md step 3).
// It loads only after the free-memory check, runs a request with the server's prompt at
// temperature 0 with the answer's JSON schema and thinking off (the server's `--jinja
// --reasoning-budget 0`), reads the answer with the server's readers, and unloads when asked
// (the screen leaves, the app goes to the background).

import { initLlama, type LlamaContext } from 'llama.rn';
import {
  lookFirstPrompt,
  readOnDeviceAnswer,
  triageSpecialtyPrompt,
  type OnDeviceAnswer,
  type OnDevicePrompt,
  type OnDeviceRequest,
  type TriageService,
  type TriageSpecialtyFields,
} from '@firstline/shared/medgemma';
import { checkBeforeLoad, phoneCanRunMedGemma, type LoadCheck, type PhoneMemory } from '../../utils/medgemma/onDevice';
import { deviceBridge, isSimulator, onDevicePlatform } from './deviceBridge';

/** The server's context size (`-c 4096`); the longest prompt plus answer fits with room. */
const CONTEXT_TOKENS = 4096;

export interface RunResult {
  answer: OnDeviceAnswer;
  text: string;
  ms: number;
  promptTokens: number | null;
  outputTokens: number | null;
  /** Milliseconds to the first output token (prompt read). */
  firstTokenMs: number | null;
  readTokensPerSecond: number | null;
  writeTokensPerSecond: number | null;
}

export interface LoadResult {
  ms: number;
  check: LoadCheck;
  gpu: boolean;
  memoryBefore: PhoneMemory;
}

let context: LlamaContext | null = null;
let loadedPath: string | null = null;

export async function phoneMemory(): Promise<PhoneMemory> {
  return deviceBridge.memory();
}

/** Whether this phone may show the feature (8 GB and up). */
export async function isSupported(): Promise<boolean> {
  try {
    return phoneCanRunMedGemma(await phoneMemory());
  } catch {
    return false;
  }
}

export class NotEnoughMemory extends Error {
  constructor(readonly check: Extract<LoadCheck, { ok: false }>) {
    super(check.why === 'too_small' ? 'This phone has less than 8 GB of memory' : 'Not enough free memory right now');
  }
}

/** Loads the model after the free-memory check. Loading the loaded file again does nothing. */
export async function load(modelPath: string): Promise<LoadResult> {
  const memoryBefore = await phoneMemory();
  const check = checkBeforeLoad(memoryBefore, onDevicePlatform());
  if (context && loadedPath === modelPath) return { ms: 0, check, gpu: !!context.gpu, memoryBefore };
  if (!check.ok) throw new NotEnoughMemory(check);
  await unload();
  const t0 = Date.now();
  // iPhone: every layer on the GPU (Metal), as on the server. Android: llama.rn's GPU path
  // (OpenCL) is for Qualcomm Adreno; other phones (the Pixel's Mali) run on the CPU. The iOS
  // simulator has no usable Metal for this, so the CPU.
  const gpuLayers = onDevicePlatform() === 'ios' && !isSimulator() ? 99 : 0;
  context = await initLlama({
    model: modelPath,
    n_ctx: CONTEXT_TOKENS,
    n_gpu_layers: gpuLayers,
    use_mmap: true,
    use_mlock: false,
    ctx_shift: false,
  });
  loadedPath = modelPath;
  return { ms: Date.now() - t0, check, gpu: !!context.gpu, memoryBefore };
}

export function isLoaded(): boolean {
  return context !== null;
}

export async function unload(): Promise<void> {
  const c = context;
  context = null;
  loadedPath = null;
  if (c) await c.release().catch(() => undefined);
}

function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/** One request with the server's prompt; throws when nothing is loaded. */
export async function runPrompt(prompt: OnDevicePrompt, specialties: readonly string[]): Promise<RunResult> {
  if (!context) throw new Error('MedGemma is not loaded');
  const t0 = Date.now();
  const r = await context.completion({
    messages: [
      { role: 'system', content: prompt.system },
      { role: 'user', content: prompt.user },
    ],
    jinja: true,
    // MedGemma 2 starts a thought channel even with thinking off; the server's
    // `--reasoning-budget 0` closes it at once, so the phone does the same, and the thought tags
    // are kept out of the answer text.
    enable_thinking: false,
    thinking_budget_tokens: 0,
    reasoning_format: 'auto',
    response_format: { type: 'json_schema', json_schema: { strict: true, schema: prompt.schema } },
    temperature: 0,
    n_predict: prompt.maxTokens,
  });
  const text = (r.content ?? r.text ?? '').trim();
  const t = r.timings as unknown as Record<string, unknown> | undefined;
  return {
    answer: readOnDeviceAnswer(prompt.request, text, specialties),
    text,
    ms: Date.now() - t0,
    promptTokens: num(t?.prompt_n),
    outputTokens: num(t?.predicted_n),
    firstTokenMs: num(t?.prompt_ms),
    readTokensPerSecond: num(t?.prompt_per_second),
    writeTokensPerSecond: num(t?.predicted_per_second),
  };
}

/** The specialty suggestion or the look-first flag for one patient, built as the server builds it. */
export function run(
  request: OnDeviceRequest,
  fields: TriageSpecialtyFields,
  specialties: readonly string[],
  service: TriageService,
): Promise<RunResult> {
  const prompt = request === 'triage_specialty' ? triageSpecialtyPrompt(fields, specialties, service) : lookFirstPrompt(fields);
  return runPrompt(prompt, specialties);
}
