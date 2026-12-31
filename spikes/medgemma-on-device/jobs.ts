// Spike only. Builds the phone's job file from the Arabic cases of spikes/medgemma-telehealth-arabic,
// mapped onto the fields the shipped suggestion sends (apps/web/lib/medgemma/triageSpecialty.ts:
// chiefComplaint -> complaint, pmhx -> chronicDiseases, currentMeds -> currentMedicines), and,
// with --server <url>, asks a llama-server the same prompts the way apps/web/lib/medgemma/client.ts
// does (temperature 0, json_schema response format), to compare phone and server answers.
//
//   bun spikes/medgemma-on-device/jobs.ts --out <dir> [--all]          # writes mgspike-jobs.json
//   bun spikes/medgemma-on-device/jobs.ts --server http://127.0.0.1:8197 --save results/server.jsonl \
//       [--all] [--requests triage_specialty,look_first] [--runs 1]
// Without --all: the 5 cases of round 1 (c01, c07, m3, r1, p02). With --all: all 124, file order.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  LOOK_FIRST_MAX_TOKENS,
  lookFirstSchema,
  lookFirstSystemPrompt,
  readLookFirstAnswer,
  readTriageSpecialtyAnswer,
  triageSpecialtyPatientBlock,
  triageSpecialtySchema,
  triageSpecialtySystemPrompt,
  isUnsure,
  TRIAGE_SPECIALTY_MAX_TOKENS,
  type TriageSpecialtyFields,
} from '../../packages/shared/src/medgemma/index.ts';

const HERE = dirname(new URL(import.meta.url).pathname);
export const CASE_IDS = ['c01', 'c07', 'm3', 'r1', 'p02'];

const src = JSON.parse(readFileSync(join(HERE, '../medgemma-telehealth-arabic/cases.json'), 'utf8'));
const byId = new Map<string, any>(src.cases.map((c: any) => [c.id, c]));
const specialties: string[] = src.specialties;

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

const all = process.argv.includes('--all');
const ids: string[] = all ? src.cases.map((c: any) => c.id) : CASE_IDS;
const cases = ids.map((id) => ({ id, fields: fields(byId.get(id)) }));
const arg = (k: string) => {
  const i = process.argv.indexOf(k);
  return i > 0 ? process.argv[i + 1] : undefined;
};

const out = arg('--out');
if (out) {
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'mgspike-jobs.json'), JSON.stringify({ specialties, cases }), 'utf8');
  console.log(`wrote ${cases.length} cases to ${join(out, 'mgspike-jobs.json')}`);
}

const server = arg('--server');
if (server) {
  const save = arg('--save')!;
  const runs = Number(arg('--runs') ?? '1');
  const requests = (arg('--requests') ?? 'triage_specialty').split(',');
  const prompts: Record<string, { system: string; schema: Record<string, unknown>; maxTokens: number }> = {
    triage_specialty: {
      system: triageSpecialtySystemPrompt(specialties, 'telehealth'),
      schema: triageSpecialtySchema(specialties),
      maxTokens: TRIAGE_SPECIALTY_MAX_TOKENS,
    },
    look_first: { system: lookFirstSystemPrompt(), schema: lookFirstSchema(), maxTokens: LOOK_FIRST_MAX_TOKENS },
  };
  const rows: string[] = [];
  for (let run = 0; run < runs; run++) {
    for (const c of cases) {
      for (const request of requests) {
        const p = prompts[request];
        const body = {
          messages: [
            { role: 'system', content: p.system },
            { role: 'user', content: triageSpecialtyPatientBlock(c.fields) },
          ],
          temperature: 0,
          max_tokens: p.maxTokens,
          stream: false,
          response_format: { type: 'json_schema', json_schema: { name: 'answer', schema: p.schema } },
        };
        const t0 = Date.now();
        const res = await fetch(`${server}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
        const j: any = await res.json();
        const text = j?.choices?.[0]?.message?.content ?? '';
        const answer = request === 'triage_specialty' ? readTriageSpecialtyAnswer(text, specialties) : readLookFirstAnswer(text);
        const row = {
          run,
          id: c.id,
          request,
          ms: Date.now() - t0,
          text,
          answer,
          unsure: answer.state === 'suggested' ? isUnsure(answer.confidence) : null,
          promptTokens: j?.usage?.prompt_tokens,
          completionTokens: j?.usage?.completion_tokens,
          timings: j?.timings,
          model: j?.model,
        };
        rows.push(JSON.stringify(row));
        console.log(c.id, request, row.ms, text.replace(/\s+/g, ' '));
      }
    }
  }
  mkdirSync(dirname(save), { recursive: true });
  writeFileSync(save, rows.join('\n') + '\n', 'utf8');
}
