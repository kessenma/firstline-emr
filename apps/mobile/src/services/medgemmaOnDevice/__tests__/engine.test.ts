// MedGemmaOnDevice (services/medgemmaOnDevice/engine.ts): the free-memory check runs before every
// load, and a request reaches llama.rn as the server sends it (temperature 0, the JSON schema,
// thinking off, the server's prompts), with the answer read by the server's readers.
import { triageSpecialtyPatientBlock, triageSpecialtySystemPrompt, type TriageSpecialtyFields } from '@firstline/shared/medgemma';

const mockMemory = { totalBytes: 7_752_748 * 1024, availableBytes: 4.3e9, lowMemory: false };
jest.mock('../deviceBridge', () => ({
  deviceBridge: { memory: jest.fn(async () => mockMemory) },
  isSimulator: () => false,
  onDevicePlatform: () => 'android',
}));

const mockCompletion = jest.fn(async (_params: Record<string, unknown>) => ({
  text: '{"specialties":["Cardiology"],"reason":"chest pain","confidence":95}',
  content: '{"specialties":["Cardiology"],"reason":"chest pain","confidence":95}',
  timings: { prompt_n: 280, prompt_ms: 6000, prompt_per_second: 46, predicted_n: 40, predicted_per_second: 6 },
}));
const mockRelease = jest.fn(async () => undefined);
const mockInit = jest.fn(async (_params: Record<string, unknown>) => ({ gpu: false, completion: mockCompletion, release: mockRelease }));
jest.mock('llama.rn', () => ({ initLlama: (p: Record<string, unknown>) => mockInit(p) }));

import * as engine from '../engine';

const fields: TriageSpecialtyFields = {
  complaint: 'ألم في الصدر',
  diagnosis: null,
  diagnosisCategory: null,
  icd10: null,
  ageYears: 60,
  sex: 'Male',
  chronicDiseases: null,
  currentMedicines: null,
  allergies: null,
  triageNote: null,
};
const list = ['Cardiology', 'Family medicine'];

afterEach(async () => {
  await engine.unload();
  mockInit.mockClear();
  mockCompletion.mockClear();
  mockMemory.availableBytes = 4.3e9;
});

test('refuses to load when too little memory is free, before touching llama.rn', async () => {
  mockMemory.availableBytes = 1 * 1024 ** 3;
  await expect(engine.load('/models/m.gguf')).rejects.toBeInstanceOf(engine.NotEnoughMemory);
  expect(mockInit).not.toHaveBeenCalled();
});

test('loads the file memory-mapped, on the CPU on Android, with the server\'s context size', async () => {
  const r = await engine.load('/models/m.gguf');
  expect(r.check).toEqual({ ok: true, unknown: false });
  expect(mockInit).toHaveBeenCalledWith(
    expect.objectContaining({ model: '/models/m.gguf', n_ctx: 4096, n_gpu_layers: 0, use_mmap: true, use_mlock: false }),
  );
  await engine.load('/models/m.gguf');
  expect(mockInit).toHaveBeenCalledTimes(1);
});

test('runs the server\'s specialty prompt at temperature 0 with the schema and thinking off', async () => {
  await engine.load('/models/m.gguf');
  const r = await engine.run('triage_specialty', fields, list, 'telehealth');
  const p = mockCompletion.mock.calls[0][0] as any;
  expect(p.messages).toEqual([
    { role: 'system', content: triageSpecialtySystemPrompt(list, 'telehealth') },
    { role: 'user', content: triageSpecialtyPatientBlock(fields) },
  ]);
  expect(p.temperature).toBe(0);
  expect(p.jinja).toBe(true);
  expect(p.enable_thinking).toBe(false);
  expect(p.thinking_budget_tokens).toBe(0);
  expect(p.response_format.type).toBe('json_schema');
  expect(r.answer).toEqual({
    request: 'triage_specialty',
    answer: { state: 'suggested', suggestions: ['Cardiology'], reason: 'chest pain', confidence: 95 },
  });
  expect(r.promptTokens).toBe(280);
  expect(r.writeTokensPerSecond).toBe(6);
});

test('asks nothing when no model is loaded', async () => {
  await expect(engine.run('look_first', fields, list, 'telehealth')).rejects.toThrow('not loaded');
});
