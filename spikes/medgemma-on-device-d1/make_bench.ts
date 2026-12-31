// Spike tooling for docs/features/medgemma/on-device-d1.md (never shipped): writes the `bench.json`
// a test build of the app runs once from its model folder (apps/mobile/src/services/
// medgemmaOnDevice/bench.ts), with the made-up Arabic cases of spikes/medgemma-telehealth-arabic
// mapped onto the fields the shipped suggestion sends, exactly as spikes/medgemma-on-device/jobs.ts
// did for the server's answers in results/server-reference.jsonl.
//
//   bun spikes/medgemma-on-device-d1/make_bench.ts --label pixel-20 --out <file> [--cases 20|5]
//       [--model-path /Volumes/Extra/...gguf] [--check] [--runs 1]
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { TriageSpecialtyFields } from '../../packages/shared/src/medgemma/index.ts';

const HERE = dirname(new URL(import.meta.url).pathname);
/** The 20 specialty cases of the earlier Pixel run (spikes/medgemma-telehealth-arabic/results/pixel/selection.json). */
export const CASES_20 = ['c01', 'c03', 'c05', 'c07', 'c09', 'c11', 'c13', 'c15', 'c17', 'm1', 'm3', 'm5', 'r1', 'r3', 'r5', 'v2', 'v4', 'i2', 'p02', 'f01'];

const src = JSON.parse(readFileSync(join(HERE, '../medgemma-telehealth-arabic/cases.json'), 'utf8'));
const byId = new Map<string, any>(src.cases.map((c: any) => [c.id, c]));

function fields(c: any): TriageSpecialtyFields {
  const f = c.form;
  const v = (s: string | undefined) => (s && s.trim() ? s.trim() : null);
  return {
    complaint: v(f.complaint),
    diagnosis: null,
    diagnosisCategory: null,
    icd10: null,
    ageYears: c.age,
    sex: c.sex,
    chronicDiseases: v(f.chronic_diseases),
    currentMedicines: v(f.medicines),
    allergies: null,
    triageNote: null,
  };
}

const arg = (k: string) => {
  const i = process.argv.indexOf(k);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const n = Number(arg('--cases') ?? '20');
const ids = CASES_20.slice(0, n);
const cfg = {
  label: arg('--label') ?? 'bench',
  modelPath: arg('--model-path'),
  check: process.argv.includes('--check'),
  specialties: src.specialties,
  service: 'telehealth',
  requests: ['triage_specialty', 'look_first'],
  runs: Number(arg('--runs') ?? '1'),
  cases: ids.map((id) => ({ id, fields: fields(byId.get(id)) })),
};
writeFileSync(arg('--out')!, JSON.stringify(cfg), 'utf8');
console.log(`wrote ${ids.length} cases (${cfg.label}) to ${arg('--out')}`);
