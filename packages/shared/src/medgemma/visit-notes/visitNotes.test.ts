// packages/shared/src/medgemma/visit-notes/visitNotes.test.ts
// Visit notes' pure parts (docs/features/medgemma/visit-notes.md, Phase 0): the prompt, reading
// answers, the side and ICD-10 checks, the draft's content and fingerprint, and the recorded spike
// answers scored as the spike scored them.
import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  buildVisitNoteDraft,
  checkIcd10Suggestions,
  checkSides,
  draftScoringText,
  icd10LookupFromLines,
  normalizeIcd10Code,
  NOT_STARTED_PREFIX,
  readNotStartedAnswer,
  readVisitNoteAnswer,
  scoreVisitNote,
  sha256Hex,
  sidesIn,
  splitSentenceLines,
  transcriptFingerprint,
  utf8Bytes,
  VISIT_NOTE_PROMPT_VERSION,
  VISIT_NOTE_SCHEMA,
  VISIT_NOTE_SECTIONS,
  VISIT_NOTE_SYSTEM_PROMPT,
  visitNoteUserMessage,
  visitTranscriptBlock,
  type VisitNoteFixture,
} from './index';

const FIXTURES = join(import.meta.dir, 'fixtures');
const fixtures: VisitNoteFixture[] = readdirSync(FIXTURES)
  .filter((f) => f.endsWith('.json'))
  .sort()
  .map((f) => JSON.parse(readFileSync(join(FIXTURES, f), 'utf8')));
const answers = readdirSync(join(FIXTURES, 'answers'))
  .filter((f) => f.endsWith('.json'))
  .sort()
  .map((f) => JSON.parse(readFileSync(join(FIXTURES, 'answers', f), 'utf8')) as {
    label: string;
    score_then: { must_found: number; must_total: number; must_not_hits: number };
    raw: string;
  } & { file: string });
const answerFiles = readdirSync(join(FIXTURES, 'answers')).filter((f) => f.endsWith('.json')).sort();

const ICD = icd10LookupFromLines([
  'E11.9\tType 2 diabetes mellitus without complications',
  'E11.621\tType 2 diabetes mellitus with foot ulcer',
  'L97.519\tNon-pressure chronic ulcer of other part of right foot with unspecified severity',
  'M25.561\tPain in right knee',
]);

describe('sha256', () => {
  test('matches the FIPS 180-4 test vectors', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(sha256Hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')).toBe(
      '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
    );
    // Over one 64-byte block after padding.
    expect(sha256Hex('a'.repeat(1000))).toBe('41edece42d63e8d9bf515a9ba6932e1c20cbc9f5a5d134645adb5db1b9737ea3');
  });

  test('hashes UTF-8, as Node does', () => {
    const { createHash } = require('node:crypto') as typeof import('node:crypto');
    for (const s of ['مرحبا دكتور', 'Ärztin 🩺 ok', 'lone \ud800 surrogate']) {
      expect(sha256Hex(s)).toBe(createHash('sha256').update(s, 'utf8').digest('hex'));
    }
    expect(utf8Bytes('é')).toEqual([0xc3, 0xa9]);
  });
});

describe('prompt', () => {
  test('numbers the transcript lines from 1 and labels the speakers', () => {
    const block = visitTranscriptBlock([
      { speaker: 'doctor', text: 'Hello,\n  how is the leg?' },
      { speaker: 'patient', text: 'Better.' },
    ]);
    expect(block).toBe('[1] Doctor: Hello, how is the leg?\n[2] Patient: Better.');
    expect(visitNoteUserMessage('video call', [{ speaker: 'patient', text: 'Hi' }])).toBe(
      'Setting: video call\n\nTranscript:\n[1] Patient: Hi',
    );
  });

  test('the schema asks for the four sections and icd10, sentences as strings', () => {
    expect(VISIT_NOTE_SCHEMA.required).toEqual([...VISIT_NOTE_SECTIONS, 'icd10']);
    expect(VISIT_NOTE_SCHEMA.properties.plan.items.type).toBe('string');
    expect(VISIT_NOTE_SYSTEM_PROMPT).toContain('Never add vital signs');
    expect(VISIT_NOTE_SYSTEM_PROMPT).toContain('[7]');
    expect(VISIT_NOTE_PROMPT_VERSION).toBe(1);
  });
});

describe('reading answers', () => {
  test('splits the trailing line numbers off a sentence', () => {
    expect(splitSentenceLines('Stop ibuprofen. [7]', 20).sentence).toEqual({ text: 'Stop ibuprofen.', lines: [7] });
    expect(splitSentenceLines('Pain at night [3, 5]', 20).sentence).toEqual({ text: 'Pain at night.', lines: [3, 5] });
    expect(splitSentenceLines('X-ray of the right knee. [12-14].', 20).sentence.lines).toEqual([12, 13, 14]);
    expect(splitSentenceLines('No photo yet (lines 18, 18)', 20).sentence).toEqual({ text: 'No photo yet.', lines: [18] });
    expect(splitSentenceLines('No source at all.', 20).sentence).toEqual({ text: 'No source at all.', lines: [] });
  });

  test('drops line numbers outside the transcript and counts them', () => {
    const r = splitSentenceLines('Follow up in a week. [9, 40, 0]', 11);
    expect(r.sentence.lines).toEqual([9]);
    expect(r.bad).toBe(2);
  });

  test('reads a note answer and ignores what the schema does not ask for', () => {
    const a = readVisitNoteAnswer(
      JSON.stringify({
        subjective: ['Pain in the left shin. [3]', '', 42],
        objective: [],
        assessment: ['Wound redness. [20]'],
        plan: ['Stop ibuprofen. [15]', 'Call back. [99]'],
        icd10: [{ code: 'e11.9', description: 'diabetes' }, { code: '' }, 'M25.561'],
        extra: 'x',
      }),
      27,
    );
    expect(a?.sections.subjective).toEqual([{ text: 'Pain in the left shin.', lines: [3] }]);
    expect(a?.sections.plan[1]).toEqual({ text: 'Call back.', lines: [] });
    expect(a?.badLineRefs).toBe(1);
    expect(a?.icd10).toEqual([{ code: 'e11.9', description: 'diabetes' }]);
  });

  test('a fenced answer is read; anything else is null', () => {
    const fenced = '```json\n{"subjective":[],"objective":[],"assessment":[],"plan":["Rest. [1]"],"icd10":[]}\n```';
    expect(readVisitNoteAnswer(fenced, 2)?.sections.plan).toEqual([{ text: 'Rest.', lines: [1] }]);
    expect(readVisitNoteAnswer('not json', 2)).toBeNull();
    expect(readVisitNoteAnswer('[1,2]', 2)).toBeNull();
    expect(readNotStartedAnswer('{"notStarted":["Antibiotics held until the photo. [19, 21]"]}', 27)).toEqual([
      { text: 'Antibiotics held until the photo.', lines: [19, 21] },
    ]);
    expect(readNotStartedAnswer('{"notStarted":"none"}', 27)).toEqual([]);
    expect(
      readNotStartedAnswer('{"notStarted":["No insulin today. [50]","No insulin today [50]","No insulin, today. [49]"]}', 57),
    ).toEqual([{ text: 'No insulin today.', lines: [50] }]);
    expect(readNotStartedAnswer('', 27)).toBeNull();
  });
});

describe('side check', () => {
  test('keeps the side after a spoken correction', () => {
    expect(sidesIn('The right wrist, sorry, no, the left. The left wrist.')).toEqual(['left']);
    expect(sidesIn('I can see the right knee is more swollen than the left')).toEqual(['right', 'left']);
    expect(sidesIn('Can you hear me all right? Turn right at the door.')).toEqual([]);
    expect(sidesIn('Pain on the left, worse at night.')).toEqual(['left']);
    expect(sidesIn('A left-sided headache.')).toEqual(['left']);
    expect(sidesIn('The sore under the big toe, on the right foot.')).toEqual(['right']);
  });

  const t3 = [
    { speaker: 'patient' as const, text: 'The right wrist, sorry, no, the left. The left wrist.' },
    { speaker: 'doctor' as const, text: 'Can you move your fingers?' },
  ];

  test('flags a draft that leaves the side out', () => {
    expect(checkSides(t3, [{ text: 'Wrist feels tight since yesterday.', lines: [1] }])).toEqual([
      { kind: 'side_missing', transcriptSides: ['left'] },
    ]);
  });

  test('flags a side the transcript corrected away', () => {
    expect(checkSides(t3, [{ text: 'Tight cast on the right wrist.', lines: [1] }])).toEqual([
      { kind: 'side_not_in_transcript', side: 'right', transcriptSides: ['left'] },
    ]);
  });

  test('no flag when the draft keeps the side, or nobody named one', () => {
    expect(checkSides(t3, [{ text: 'Tight cast on the left wrist.', lines: [1] }])).toEqual([]);
    expect(checkSides([{ speaker: 'doctor', text: 'How is the cough?' }], [{ text: 'Cough.', lines: [] }])).toEqual([]);
  });
});

describe('ICD-10-CM check', () => {
  test('normalizes codes', () => {
    expect(normalizeIcd10Code(' e119 ')).toBe('E11.9');
    expect(normalizeIcd10Code('L97.519')).toBe('L97.519');
    expect(normalizeIcd10Code('I10')).toBe('I10');
    expect(normalizeIcd10Code('diabetes')).toBeNull();
  });

  test('keeps listed codes with the official title, drops the rest, no repeats', () => {
    const r = checkIcd10Suggestions(
      [
        { code: 'E11.9', description: 'Diabetes, model wording' },
        { code: 'L97.41', description: 'not billable, not on the list' },
        { code: 'M54.5', description: 'gone in FY2027' },
        { code: 'e119', description: 'same again' },
      ],
      ICD,
    );
    expect(r.kept).toEqual([{ code: 'E11.9', title: 'Type 2 diabetes mellitus without complications' }]);
    expect(r.dropped).toEqual(['L97.41', 'M54.5']);
  });
});

describe('draft', () => {
  const segments = [
    { speaker: 'doctor' as const, text: 'Pain in the left shin?' },
    { speaker: 'patient' as const, text: 'Yes, at night.' },
    { speaker: 'doctor' as const, text: 'Stop the ibuprofen. No antibiotics until I see the photo.' },
  ];
  const answer = readVisitNoteAnswer(
    JSON.stringify({
      subjective: ['Pain in the left shin at night. [1, 2]'],
      objective: [],
      assessment: [],
      plan: ['Stop ibuprofen. [3]'],
      icd10: [{ code: 'M79.662', description: 'Pain in left lower leg' }, { code: 'E11.9', description: 'x' }],
    }),
    segments.length,
  )!;

  test('section texts are plain lines; not-started items end the plan; no code selected', () => {
    const d = buildVisitNoteDraft({
      answer,
      notStarted: [{ text: 'Antibiotics held until the photo.', lines: [3] }],
      segments,
      icd10Lookup: ICD,
      model: 'medgemma-2-e4b-it.litertlm',
      modelSha256: null,
      patientCallNoteId: 'note-1',
      madeAt: '2027-01-02T12:00:00.000Z',
      durationMs: 1234,
    });
    expect(d.subjective).toBe('Pain in the left shin at night.');
    expect(d.objective).toBe('');
    expect(d.plan).toBe(`Stop ibuprofen.\n${NOT_STARTED_PREFIX}Antibiotics held until the photo.`);
    expect(d.icd10Codes).toEqual([]);
    expect(d.drafted.sentences).toEqual([
      { section: 'subjective', text: 'Pain in the left shin at night.', lines: [1, 2] },
      { section: 'plan', text: 'Stop ibuprofen.', lines: [3] },
    ]);
    expect(d.drafted.icd10Suggestions).toEqual([{ code: 'E11.9', title: 'Type 2 diabetes mellitus without complications' }]);
    expect(d.drafted.icd10Dropped).toEqual(['M79.662']);
    expect(d.drafted.flags).toEqual([]);
    expect(d.drafted.promptVersion).toBe(VISIT_NOTE_PROMPT_VERSION);
    expect(d.drafted.transcriptFingerprint).toBe(transcriptFingerprint(segments));
  });

  test('a failed second request still gives a draft', () => {
    const d = buildVisitNoteDraft({
      answer,
      notStarted: null,
      segments,
      icd10Lookup: ICD,
      model: 'm',
      modelSha256: 'abc',
      patientCallNoteId: 'n',
      madeAt: 'now',
      durationMs: null,
    });
    expect(d.plan).toBe('Stop ibuprofen.');
    expect(d.drafted.notStarted).toEqual([]);
  });

  test('the fingerprint follows who said what, not the timings', () => {
    const timed = segments.map((s, i) => ({ ...s, startMs: i * 1000, endMs: i * 1000 + 900 }));
    const retimed = timed.map((s) => ({ ...s, startMs: s.startMs + 5, endMs: s.endMs + 5 }));
    expect(transcriptFingerprint(timed)).toBe(transcriptFingerprint(retimed));
    expect(transcriptFingerprint(timed)).not.toBe(
      transcriptFingerprint([...timed.slice(0, 2), { ...timed[2], text: 'Keep the ibuprofen.' }]),
    );
    expect(transcriptFingerprint(timed)).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('fixtures and recorded spike answers', () => {
  test('four made-up visits, each with expectations and segments on one timeline', () => {
    expect(fixtures.map((f) => f.id)).toEqual([
      't1-tibia-followup',
      't2-diabetic-foot-long',
      't3-correction-short',
      't4-arabic-patient',
    ]);
    for (const f of fixtures) {
      expect(f.expect.must.length).toBeGreaterThan(0);
      for (const [i, s] of f.segments.entries()) {
        expect(['doctor', 'patient']).toContain(s.speaker);
        if (i > 0) expect(s.startMs).toBeGreaterThan(f.segments[i - 1].startMs);
      }
      for (const p of [...f.expect.must, ...f.expect.must_not].flat()) expect(() => new RegExp(p, 'i')).not.toThrow();
    }
  });

  test('each recorded MedGemma answer scores as it did in the spike', () => {
    expect(answerFiles.length).toBe(fixtures.length);
    for (const [i, file] of answerFiles.entries()) {
      const rec = answers[i];
      const fixture = fixtures.find((f) => file.endsWith(`--${f.id}.json`))!;
      const answer = readVisitNoteAnswer(rec.raw, fixture.segments.length);
      expect(answer).not.toBeNull();
      const d = buildVisitNoteDraft({
        answer: answer!,
        notStarted: null,
        segments: fixture.segments,
        icd10Lookup: ICD,
        model: rec.label,
        modelSha256: null,
        patientCallNoteId: fixture.id,
        madeAt: 'recorded',
        durationMs: null,
      });
      const s = scoreVisitNote(fixture.expect, draftScoringText(d.drafted));
      expect([file, s.mustFound, s.mustTotal, s.mustNotHits]).toEqual([
        file,
        rec.score_then.must_found,
        rec.score_then.must_total,
        rec.score_then.must_not_hits,
      ]);
      expect(answer!.badLineRefs).toBe(0);
    }
  });

  test('the side check catches the recorded T3 draft that left out which wrist', () => {
    const fixture = fixtures.find((f) => f.id === 't3-correction-short')!;
    const rec = answers[answerFiles.findIndex((f) => f.endsWith('--t3-correction-short.json'))];
    const answer = readVisitNoteAnswer(rec.raw, fixture.segments.length)!;
    const sentences = VISIT_NOTE_SECTIONS.flatMap((s) => answer.sections[s]);
    expect(checkSides(fixture.segments, sentences)).toEqual([{ kind: 'side_missing', transcriptSides: ['left'] }]);
  });
});
