// packages/shared/src/medgemma/visit-notes/gateRecord.test.ts
// Who sees "Draft SOAP note" (gate.ts) and what the server records of a draft (record.ts).
import { describe, expect, test } from 'bun:test';
import { MEDGEMMA_OFF, readMedGemmaSettingsPatch } from '../serverInfo';
import {
  buildVisitNoteDraft,
  draftedInfoOf,
  draftedSectionTexts,
  icd10LookupFromLines,
  readVisitNoteAnswer,
  visitNoteGate,
  visitNoteOutcome,
  visitNoteRecordFields,
  type VisitNoteGateInput,
} from './index';

const base: VisitNoteGateInput = {
  note: { draftNoteConsent: true, languageSupported: true, segments: [{ speaker: 'doctor', text: 'Hi', startMs: 0, endMs: 1 }] },
  info: { ...MEDGEMMA_OFF, visitNotes: true },
  platform: 'ios',
  engineInBuild: true,
  phoneSupported: true,
  modelReady: true,
  existingDraftNoteId: null,
  jobRunning: false,
};

describe('gate', () => {
  test('ready when everything holds, without a server model', () => {
    expect(visitNoteGate(base)).toEqual({ kind: 'ready' });
  });

  test('hidden: switch off, hidden by the admin, older server, Android, no engine, no consent, language, empty', () => {
    const why = (p: Partial<VisitNoteGateInput>) => visitNoteGate({ ...base, ...p });
    expect(why({ info: MEDGEMMA_OFF })).toEqual({ kind: 'hidden', why: 'switched_off' });
    expect(why({ info: { ...MEDGEMMA_OFF, visitNotes: true, hidden: true } })).toEqual({ kind: 'hidden', why: 'switched_off' });
    expect(why({ info: null })).toEqual({ kind: 'hidden', why: 'switched_off' });
    expect(why({ platform: 'android' })).toEqual({ kind: 'hidden', why: 'platform' });
    expect(why({ engineInBuild: false })).toEqual({ kind: 'hidden', why: 'no_engine' });
    expect(why({ note: { ...base.note, draftNoteConsent: undefined } })).toEqual({ kind: 'hidden', why: 'no_consent' });
    expect(why({ note: { ...base.note, languageSupported: false } })).toEqual({ kind: 'hidden', why: 'language' });
    expect(why({ note: { ...base.note, segments: [] } })).toEqual({ kind: 'hidden', why: 'empty' });
  });

  test('an existing draft opens; a running job says so; then the phone and the file', () => {
    expect(visitNoteGate({ ...base, existingDraftNoteId: 'n1', phoneSupported: false })).toEqual({ kind: 'open_existing', noteId: 'n1' });
    expect(visitNoteGate({ ...base, jobRunning: true })).toEqual({ kind: 'running' });
    expect(visitNoteGate({ ...base, phoneSupported: false })).toEqual({ kind: 'greyed', why: 'phone_too_small' });
    expect(visitNoteGate({ ...base, modelReady: false })).toEqual({ kind: 'greyed', why: 'no_model' });
  });

  test('the admin switch is a setting an admin can change', () => {
    expect(readMedGemmaSettingsPatch({ visitNotesOn: true })).toEqual({ ok: true, value: { visitNotesOn: true } });
    expect(readMedGemmaSettingsPatch({ visitNotesOn: 'yes' })).toEqual({ ok: false, error: 'visitNotesOn is on or off' });
  });
});

describe('record', () => {
  const segments = [
    { speaker: 'doctor' as const, text: 'Pain in the left shin?' },
    { speaker: 'doctor' as const, text: 'Stop the ibuprofen.' },
  ];
  const draft = buildVisitNoteDraft({
    answer: readVisitNoteAnswer(
      JSON.stringify({
        subjective: ['Pain in the left shin. [1]'],
        objective: [],
        assessment: [],
        plan: ['Stop ibuprofen. [2]'],
        icd10: [{ code: 'E11.9', description: 'x' }],
      }),
      2,
    )!,
    notStarted: [{ text: 'No antibiotics yet.', lines: [2] }],
    segments,
    icd10Lookup: icd10LookupFromLines(['E11.9\tType 2 diabetes mellitus without complications']),
    model: 'medgemma-2-E4B-it-Q4_K_M.gguf',
    modelSha256: 'a'.repeat(64),
    patientCallNoteId: 'call-1',
    madeAt: 'now',
    durationMs: 61234.6,
  });

  test('reads the drafted block, and nothing else', () => {
    expect(draftedInfoOf(draft)?.patientCallNoteId).toBe('call-1');
    expect(draftedInfoOf({ subjective: 'typed' })).toBeNull();
    expect(draftedInfoOf({ drafted: { by: 'medgemma', transcriptFingerprint: 'short', model: 'm', patientCallNoteId: 'c' } })).toBeNull();
    expect(draftedInfoOf(null)).toBeNull();
  });

  test('the section texts as drafted are the draft\'s own', () => {
    const t = draftedSectionTexts(draft.drafted);
    expect(t).toEqual({ subjective: draft.subjective, objective: draft.objective, assessment: draft.assessment, plan: draft.plan });
  });

  test('outcome: taken when published as drafted, changed after an edit; codes picked do not count', () => {
    expect(visitNoteOutcome({ ...draft, icd10Codes: [{ code: 'E11.9', description: 'x' }] }, draft.drafted)).toBe('taken');
    expect(visitNoteOutcome({ ...draft, plan: draft.plan + '\n' }, draft.drafted)).toBe('taken');
    expect(visitNoteOutcome({ ...draft, plan: 'Stop ibuprofen. Review in a week.' }, draft.drafted)).toBe('changed');
  });

  test('the row holds no note text', () => {
    const row = visitNoteRecordFields(draft.drafted);
    expect(row).toEqual({
      request: 'visit_note',
      fingerprint: draft.drafted.transcriptFingerprint,
      state: 'suggested',
      suggestions: ['E11.9'],
      reason: null,
      model: 'medgemma-2-E4B-it-Q4_K_M.gguf@aaaaaaaaaaaa',
      runsOn: 'phone',
      source: 'phone',
      durationMs: 61235,
    });
    expect(JSON.stringify(row)).not.toContain('shin');
  });
});
