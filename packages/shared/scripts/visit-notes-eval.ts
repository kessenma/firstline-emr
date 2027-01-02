// packages/shared/scripts/visit-notes-eval.ts
//
// Runs the visit-notes prompt (src/medgemma/visit-notes) against any llama.cpp `llama-server`
// with the made-up visits in src/medgemma/visit-notes/fixtures, and scores each draft the way the
// spike did. For comparing prompt changes on a Mac before they reach a phone
// (docs/features/medgemma/visit-notes.md, Phase 0). Nothing here ships in an app.
//
//   llama-server -m medgemma-2-E4B-it-Q4_K_M.gguf -c 8192 --port 8197 -ngl 99 --jinja
//   ~/.bun/bin/bun scripts/visit-notes-eval.ts --url http://127.0.0.1:8197 --label mg2-e4b-mac
//
// Options: --only t1,t3 (fixture id prefixes), --no-not-started (skip the second request),
// --out <dir> (default: $TMPDIR/visit-notes-eval). ICD-10 codes are checked against
// apps/web/data/codes/icd10cm-2027.tsv.gz.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import {
  buildVisitNoteDraft,
  draftScoringText,
  icd10LookupFromLines,
  readNotStartedAnswer,
  readVisitNoteAnswer,
  scoreVisitNote,
  VISIT_NOTE_MAX_TOKENS,
  VISIT_NOTE_NOT_STARTED_MAX_TOKENS,
  VISIT_NOTE_NOT_STARTED_SCHEMA,
  VISIT_NOTE_NOT_STARTED_SYSTEM_PROMPT,
  VISIT_NOTE_SCHEMA,
  VISIT_NOTE_SYSTEM_PROMPT,
  visitNoteUserMessage,
  type VisitNoteFixture,
} from '../src/medgemma/visit-notes';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string): string => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const url = opt('url', 'http://127.0.0.1:8197').replace(/\/$/, '');
const label = opt('label', 'local');
const only = opt('only', '').split(',').filter(Boolean);
const outDir = opt('out', join(tmpdir(), 'visit-notes-eval'));
const notStartedToo = !args.includes('--no-not-started');

const here = import.meta.dir;
const fixturesDir = join(here, '../src/medgemma/visit-notes/fixtures');
const fixtures: VisitNoteFixture[] = readdirSync(fixturesDir)
  .filter((f) => f.endsWith('.json'))
  .sort()
  .map((f) => JSON.parse(readFileSync(join(fixturesDir, f), 'utf8')))
  .filter((f: VisitNoteFixture) => only.length === 0 || only.some((o) => f.id.startsWith(o)));

const icdLines = gunzipSync(readFileSync(join(here, '../../../apps/web/data/codes/icd10cm-2027.tsv.gz')))
  .toString('utf8')
  .split('\n');
const icd10Lookup = icd10LookupFromLines(icdLines);

interface Timings {
  prompt_n?: number;
  prompt_per_second?: number;
  predicted_n?: number;
  predicted_per_second?: number;
}

async function ask(system: string, user: string, schema: object, maxTokens: number) {
  const started = Date.now();
  const res = await fetch(`${url}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      temperature: 0,
      max_tokens: maxTokens,
      response_format: { type: 'json_schema', json_schema: { name: 'answer', schema } },
      chat_template_kwargs: { enable_thinking: false },
    }),
  });
  if (!res.ok) throw new Error(`server said ${res.status}: ${(await res.text()).slice(0, 500)}`);
  const body = (await res.json()) as {
    choices: Array<{ message: { content?: string }; finish_reason?: string }>;
    timings?: Timings;
  };
  return {
    raw: body.choices[0]?.message.content ?? '',
    finish: body.choices[0]?.finish_reason,
    timings: body.timings ?? {},
    ms: Date.now() - started,
  };
}

mkdirSync(outDir, { recursive: true });
const rows: string[] = [];
for (const f of fixtures) {
  const user = visitNoteUserMessage(f.setting, f.segments);
  const note = await ask(VISIT_NOTE_SYSTEM_PROMPT, user, VISIT_NOTE_SCHEMA, VISIT_NOTE_MAX_TOKENS);
  const answer = readVisitNoteAnswer(note.raw, f.segments.length);
  const second = notStartedToo
    ? await ask(VISIT_NOTE_NOT_STARTED_SYSTEM_PROMPT, user, VISIT_NOTE_NOT_STARTED_SCHEMA, VISIT_NOTE_NOT_STARTED_MAX_TOKENS)
    : null;
  const notStarted = second ? readNotStartedAnswer(second.raw, f.segments.length) : null;
  const draft = answer
    ? buildVisitNoteDraft({
        answer,
        notStarted,
        segments: f.segments,
        icd10Lookup,
        model: label,
        modelSha256: null,
        patientCallNoteId: f.id,
        madeAt: new Date().toISOString(),
        durationMs: note.ms + (second?.ms ?? 0),
      })
    : null;
  const noteOnly = draft ? scoreVisitNote(f.expect, draftScoringText({ ...draft.drafted, notStarted: [] })) : null;
  const withList = draft ? scoreVisitNote(f.expect, draftScoringText(draft.drafted)) : null;
  writeFileSync(
    join(outDir, `${label}--${f.id}.json`),
    JSON.stringify({ label, fixture: f.id, note, second, draft, noteOnly, withList, badLineRefs: answer?.badLineRefs }, null, 1),
  );
  const t = note.timings;
  rows.push(
    [
      f.id.padEnd(22),
      `${(note.ms / 1000).toFixed(1)}s`.padStart(7),
      `gen ${t.predicted_n ?? '?'}`.padEnd(9),
      `note ${noteOnly ? `${noteOnly.mustFound}/${noteOnly.mustTotal} wrong ${noteOnly.mustNotHits}` : 'no JSON (' + note.finish + ')'}`,
      notStartedToo ? `+list ${withList ? `${withList.mustFound}/${withList.mustTotal} wrong ${withList.mustNotHits}` : '-'}` : '',
      `notStarted ${notStarted?.length ?? '-'}`,
      `flags ${draft?.drafted.flags.map((x) => x.kind).join(',') || '-'}`,
      `icd kept ${draft?.drafted.icd10Suggestions.map((x) => x.code).join(',') || '-'} dropped ${draft?.drafted.icd10Dropped.join(',') || '-'}`,
    ].join('  '),
  );
  console.log(rows[rows.length - 1]);
  if (withList) for (const m of withList.missing) console.log(`    missing: ${m.join(' + ')}`);
  if (withList) for (const w of withList.wrong) console.log(`    WRONG:   ${w.join(' | ')}`);
}
console.log(`\nanswers in ${outDir}`);
