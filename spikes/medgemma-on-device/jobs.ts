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
// --ids c01,c03,...   a chosen set (--ids 20: the 20 cases of the D1 Pixel run)
// For a server without grammar-constrained output (mlx_lm.server, round 4):
//   --no-grammar        don't send response_format (mlx_lm.server ignores it anyway)
//   --schema-in-prompt  append the JSON schema to the system prompt, in words the model can follow
//   --lenient           read the first {...} of the reply (fences and stray text dropped); the row
//                       keeps whether the strict reader (the server's) would have accepted it
//   --no-think          send chat_template_kwargs {enable_thinking: false}
//   --json-start        ask mlx_server.py to start the reply with '{' and stop when it closes
//   --prefill-brace     the same for llama-server: an assistant turn that starts with '{' (prefill)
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
export const CASES_20 = ['c01', 'c03', 'c05', 'c07', 'c09', 'c11', 'c13', 'c15', 'c17', 'm1', 'm3', 'm5', 'r1', 'r3', 'r5', 'v2', 'v4', 'i2', 'p02', 'f01'];
const idsArg = process.argv.indexOf('--ids') > 0 ? process.argv[process.argv.indexOf('--ids') + 1] : undefined;
const ids: string[] = idsArg ? (idsArg === '20' ? CASES_20 : idsArg.split(',')) : all ? src.cases.map((c: any) => c.id) : CASE_IDS;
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
  const flag = (k: string) => process.argv.includes(k);
  const schemaWords = (schema: Record<string, unknown>) =>
    '\n\nReply with only one JSON object, no other text and no code fence, matching this JSON schema:\n' + JSON.stringify(schema);
  // The first complete {...} of the reply (strings respected), so a fence or text after it is dropped.
  const firstObject = (t: string) => {
    const a = t.indexOf('{');
    if (a < 0) return t;
    let depth = 0;
    let inString = false;
    for (let i = a; i < t.length; i++) {
      const ch = t[i];
      if (inString) {
        if (ch === '\\') i++;
        else if (ch === '"') inString = false;
      } else if (ch === '"') inString = true;
      else if (ch === '{') depth++;
      else if (ch === '}' && --depth === 0) return t.slice(a, i + 1);
    }
    return t;
  };
  const read = (request: string, text: string) =>
    request === 'triage_specialty' ? readTriageSpecialtyAnswer(text, specialties) : readLookFirstAnswer(text);
  const rows: string[] = [];
  for (let run = 0; run < runs; run++) {
    for (const c of cases) {
      for (const request of requests) {
        const p = prompts[request];
        const body: Record<string, unknown> = {
          messages: [
            { role: 'system', content: p.system + (flag('--schema-in-prompt') ? schemaWords(p.schema) : '') },
            { role: 'user', content: triageSpecialtyPatientBlock(c.fields) },
          ],
          temperature: 0,
          max_tokens: p.maxTokens,
          stream: false,
          response_format: { type: 'json_schema', json_schema: { name: 'answer', schema: p.schema } },
        };
        if (flag('--no-grammar')) delete body.response_format;
        if (flag('--no-think')) body.chat_template_kwargs = { enable_thinking: false };
        if (flag('--json-start')) body.json_start = true;
        if (flag('--prefill-brace')) (body.messages as unknown[]).push({ role: 'assistant', content: '{' });
        const t0 = Date.now();
        const res = await fetch(`${server}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
        const j: any = await res.json();
        const reply = j?.choices?.[0]?.message?.content ?? '';
        const text = flag('--prefill-brace') && !reply.trimStart().startsWith('{') ? '{' + reply : reply;
        const strict = read(request, text);
        const answer = flag('--lenient') ? read(request, firstObject(text)) : strict;
        const row = {
          strictReadable: (strict as any).state !== 'no_answer',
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
