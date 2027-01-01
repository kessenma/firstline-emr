// node --test noteModelAdvice.check.ts   (Node 26 strips the types itself)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  NOTE_MODELS,
  adviseNoteModel,
  checkBeforeLoad,
  clearInFlight,
  markInFlight,
  marketedGB,
  takeInterruptedLoad,
  type InFlightStore,
  type NoteModel,
} from './noteModelAdvice.ts';

const GiB = 1024 ** 3;
const E2B = NOTE_MODELS[0];
const phone = (gib: number, freeGB: number | null = 20, platform: 'ios' | 'android' = 'android') => ({
  platform,
  totalBytes: gib * GiB,
  freeDiskBytes: freeGB === null ? null : freeGB * 1e9,
});

test('marketed RAM rounds the kernel share back up (Die Kartei TutorAdviceTests readings)', () => {
  assert.equal(marketedGB(7_752_748 * 1024), 8); // Pixel 9a MemTotal
  assert.equal(marketedGB(7.39 * GiB), 8);
  assert.equal(marketedGB(11.2 * GiB), 12); // 12 GB iPhone
  assert.equal(marketedGB(5.5 * GiB), 6);
  assert.equal(marketedGB(6 * GiB), 6);
  assert.equal(marketedGB(3.6 * GiB), 4);
  assert.equal(marketedGB(0), 0);
  assert.equal(marketedGB(Number.NaN), 0);
});

test('6 GB and up: Gemma 4 E2B recommended and offered in first setup', () => {
  for (const gib of [5.5, 7.39, 11.2, 15.3]) {
    const a = adviseNoteModel(phone(gib));
    assert.equal(a.recommended?.id, E2B.id, `at ${gib} GiB`);
    assert.equal(a.why, 'ok');
    assert.equal(a.offerInSetup, true);
    assert.equal(a.rows[0].tag, 'recommended');
  }
});

test('under 6 GB: no note model, transcript only; the row says too big and asks before loading', () => {
  const a = adviseNoteModel(phone(3.6));
  assert.equal(a.ramGB, 4);
  assert.equal(a.recommended, null);
  assert.equal(a.why, 'too_small');
  assert.equal(a.offerInSetup, false);
  assert.equal(a.rows[0].tag, 'too_big');
  assert.equal(a.rows[0].blocked, 'memory_check');
  assert.equal(adviseNoteModel(phone(3.6), { optedInOversized: true }).rows[0].blocked, null);
});

test('already downloaded: recommended but not offered again', () => {
  const a = adviseNoteModel(phone(7.39), { downloaded: [E2B.id] });
  assert.equal(a.offerInSetup, false);
  assert.equal(a.rows[0].downloaded, true);
  assert.equal(a.rows[0].diskShortBytes, null);
});

test('disk: short by the download plus 500 MB; unknown leaves it to the download', () => {
  assert.equal(adviseNoteModel(phone(7.39, 2)).rows[0].diskShortBytes, E2B.bytes + 500_000_000 - 2e9);
  assert.equal(adviseNoteModel(phone(7.39, 20)).rows[0].diskShortBytes, 0);
  assert.equal(adviseNoteModel(phone(7.39, null)).rows[0].diskShortBytes, null);
});

test('killed twice in a row while loading or writing: no longer recommended or loaded', () => {
  const once = adviseNoteModel(phone(7.39), { interruptedModelId: E2B.id, interruptedCount: 1 });
  assert.equal(once.recommended?.id, E2B.id);
  const twice = adviseNoteModel(phone(7.39), { interruptedModelId: E2B.id, interruptedCount: 2 });
  assert.equal(twice.recommended, null);
  assert.equal(twice.why, 'crashed_last_time');
  assert.equal(twice.rows[0].blocked, 'crashed_twice');
});

test('language: a model only for some languages steps aside for the others', () => {
  const small: NoteModel = { ...E2B, id: 'small', minRamGB: 4, languages: ['en', 'de', 'es', 'fr'] };
  const catalog = [E2B, small];
  assert.equal(adviseNoteModel(phone(3.6), { language: 'en' }, catalog).recommended?.id, 'small');
  const fa = adviseNoteModel(phone(3.6), { language: 'fa' }, catalog);
  assert.equal(fa.recommended, null);
  assert.equal(fa.why, 'no_language');
  // A 6 GB phone gets the better model first, the small one listed after it.
  const six = adviseNoteModel(phone(5.5), { language: 'en' }, catalog);
  assert.deepEqual(six.rows.map((r) => [r.model.id, r.tag]), [[E2B.id, 'recommended'], ['small', null]]);
  // On a 4 GB phone the model it can run is listed above the one it can't.
  assert.deepEqual(adviseNoteModel(phone(3.6), { language: 'en' }, catalog).rows.map((r) => r.model.id), ['small', E2B.id]);
});

test('checkBeforeLoad: live free memory, low-memory flag, one heavy model at a time', () => {
  assert.deepEqual(checkBeforeLoad(E2B, 'android', { availableBytes: 3 * GiB }), { ok: true, unknown: false });
  assert.equal(checkBeforeLoad(E2B, 'android', { availableBytes: 1.5 * GiB }).ok, false);
  assert.equal(checkBeforeLoad(E2B, 'android', { availableBytes: 3 * GiB, lowMemory: true }).ok, false);
  assert.deepEqual(checkBeforeLoad(E2B, 'ios', { availableBytes: null }), { ok: true, unknown: true });
  const busy = checkBeforeLoad(E2B, 'ios', { availableBytes: 5 * GiB }, true);
  assert.equal(busy.ok, false);
  assert.equal(!busy.ok && busy.why, 'other_model_loaded');
});

test('crash guard: a marker left by a killed load counts strikes; a clean finish resets them', () => {
  const m = new Map<string, string>();
  const store: InFlightStore = { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v), remove: (k) => void m.delete(k) };
  assert.equal(takeInterruptedLoad(store), null);
  markInFlight(store, E2B.id); // app killed here
  assert.deepEqual(takeInterruptedLoad(store), { modelId: E2B.id, count: 1 });
  assert.equal(takeInterruptedLoad(store), null, 'read once');
  markInFlight(store, E2B.id); // killed again
  assert.deepEqual(takeInterruptedLoad(store), { modelId: E2B.id, count: 2 });
  markInFlight(store, E2B.id);
  clearInFlight(store); // this time it finished
  assert.equal(takeInterruptedLoad(store), null);
  markInFlight(store, E2B.id);
  assert.deepEqual(takeInterruptedLoad(store), { modelId: E2B.id, count: 1 }, 'strikes reset by the clean run');
});
