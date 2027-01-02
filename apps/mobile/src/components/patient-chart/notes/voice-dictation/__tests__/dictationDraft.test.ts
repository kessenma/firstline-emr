// What a dictation writes into its crash-safe draft, and when (dictationDraft.ts).
import {
  appendDictatedText,
  cleanDictation,
  dictationFromContent,
  dictationKey,
  draftContentWith,
  firstEmptyField,
  handsFreePlan,
  hasDictatedText,
  newDictatedContent,
  nextAutosaveStep,
  nextHandsFreeIndex,
  withLiveText,
} from '../dictationDraft';

const EMPTY = { procedureName: '', diagnosis: '', notes: '', plan: '' };

describe('dictation draft helpers', () => {
  it('sees text only when a field has more than spaces', () => {
    expect(hasDictatedText({})).toBe(false);
    expect(hasDictatedText({ notes: '   ' })).toBe(false);
    expect(hasDictatedText({ plan: 'Rest' })).toBe(true);
    expect(hasDictatedText(null)).toBe(false);
  });

  it('keeps the sentence being spoken in the current field', () => {
    const values = { ...EMPTY, procedureName: 'ORIF', diagnosis: 'Distal radius' };
    expect(withLiveText(values, 'diagnosis', 'fracture left side')).toEqual({
      procedureName: 'ORIF',
      diagnosis: 'Distal radius fracture left side',
    });
    expect(withLiveText(values, 'notes', 'Incision')).toEqual({
      procedureName: 'ORIF',
      diagnosis: 'Distal radius',
      notes: 'Incision',
    });
    // Guided's Insert mode puts new speech in front.
    expect(withLiveText(values, 'diagnosis', 'Closed', 'prepend').diagnosis).toBe(
      'Closed Distal radius',
    );
    // No live text: just the fields, trimmed.
    expect(withLiveText({ ...values, plan: ' ' }, 'plan', '  ')).toEqual({
      procedureName: 'ORIF',
      diagnosis: 'Distal radius',
    });
  });

  it('writes a new note in the same shape as the dictation Save draft always did', () => {
    expect(newDictatedContent('Dr Test', { procedureName: 'ORIF', plan: 'Cast' })).toEqual({
      attendingPhysician: 'Dr Test',
      procedureName: 'ORIF',
      diagnosis: '',
      cptCodes: [],
      icd10Codes: [],
      notes: '',
      plan: 'Cast',
    });
  });

  it('puts the dictated fields into a draft and keeps everything else in it', () => {
    const existing = {
      attendingPhysician: 'Dr A',
      procedureName: 'ORIF',
      diagnosis: 'Fracture',
      cptCodes: ['25607'],
      icd10Codes: [],
      notes: '',
      plan: '',
    };
    // The views hold the whole text (the draft's own plus new), so it is written as is.
    expect(
      draftContentWith(existing, { procedureName: 'ORIF', diagnosis: 'Fracture', notes: 'Plate' }),
    ).toEqual({ ...existing, notes: 'Plate' });
  });

  it("appends Smart's new text to the draft's own text", () => {
    expect(
      appendDictatedText({ procedureName: 'ORIF', notes: 'Plate' }, { notes: 'Screws', plan: 'Cast' }),
    ).toEqual({ procedureName: 'ORIF', notes: 'Plate Screws', plan: 'Cast' });
    expect(appendDictatedText(undefined, { plan: 'Cast' })).toEqual({ plan: 'Cast' });
  });

  it('reads the four fields out of a note content, ignoring anything else', () => {
    expect(
      dictationFromContent({ procedureName: 'ORIF', notes: 5, plan: ' ', cptCodes: [] }),
    ).toEqual({ procedureName: 'ORIF' });
    expect(dictationFromContent(null)).toEqual({});
  });

  it('creates once there is text, then updates only when the text changed', () => {
    expect(nextAutosaveStep({ draftId: null, fields: {}, lastWrittenKey: null })).toBe('none');
    expect(nextAutosaveStep({ draftId: null, fields: { notes: 'A' }, lastWrittenKey: null })).toBe(
      'create',
    );
    const key = dictationKey({ notes: 'A' });
    expect(nextAutosaveStep({ draftId: 'd1', fields: { notes: 'A ' }, lastWrittenKey: key })).toBe(
      'none',
    );
    expect(nextAutosaveStep({ draftId: 'd1', fields: { notes: 'A B' }, lastWrittenKey: key })).toBe(
      'update',
    );
    // An existing draft is never created again, even when all text is removed.
    expect(nextAutosaveStep({ draftId: 'd1', fields: {}, lastWrittenKey: key })).toBe('update');
  });

  it('finds the first empty field for Hands-Free on a draft', () => {
    expect(firstEmptyField({ procedureName: 'ORIF', diagnosis: 'Fx' })).toBe('notes');
    expect(firstEmptyField({ diagnosis: 'Fx' })).toBe('procedureName');
    expect(firstEmptyField({ procedureName: 'a', diagnosis: 'b', notes: 'c', plan: 'd' })).toBe(null);
    expect(firstEmptyField(undefined)).toBe('procedureName');
  });

  it('cleans fields to the getResult shape', () => {
    expect(cleanDictation({ procedureName: ' ORIF ', notes: '' })).toEqual({ procedureName: 'ORIF' });
  });

  it('plans Hands-Free on a draft: first empty field, filled ones skipped', () => {
    const plan = handsFreePlan({ procedureName: 'ORIF', notes: 'Plate' });
    expect(plan.startIndex).toBe(1);
    expect([...plan.skip].sort()).toEqual(['notes', 'procedureName']);
    expect(nextHandsFreeIndex(1, plan.skip)).toBe(3);
    expect(nextHandsFreeIndex(3, plan.skip)).toBe(-1);
    // A new note: every field, in order.
    const fresh = handsFreePlan(undefined);
    expect(fresh.startIndex).toBe(0);
    expect(nextHandsFreeIndex(0, fresh.skip)).toBe(1);
    // A full draft: walk all four again.
    const full = handsFreePlan({ procedureName: 'a', diagnosis: 'b', notes: 'c', plan: 'd' });
    expect(full).toEqual({ startIndex: 0, skip: new Set() });
  });
});
