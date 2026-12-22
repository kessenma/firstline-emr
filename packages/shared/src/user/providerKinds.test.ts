import { describe, expect, test } from 'bun:test';
import { CLINICIAN, TRIAGE } from './accountTypes';
import { profileLogChangeLine } from './profileLog';
import { ADMIN_GATED_PROFILE_FIELDS, describeGatedValue, profileLogFieldLabel } from './profileChanges';
import {
  NO_PROVIDER_KIND,
  PROVIDER_KIND_MESSAGES,
  PROVIDER_KIND_NOT_STATED,
  PROVIDER_KIND_PROFILE_FIELDS,
  PROVIDER_KIND_REFUSED,
  TRAINING_STAGES,
  decideProviderKind,
  isProviderKindProfileField,
  providerKindFieldsAsked,
  providerKindRequestMet,
  providerKindRequestValue,
  providerKindTakesDr,
  providerKindWords,
  describeProviderKindValue,
  sentFromProviderKindRequest,
  type HeldProviderKind,
  type ProviderKindFacts,
  type SentProviderKind,
} from './providerKinds';

const KINDS: ProviderKindFacts[] = [
  { key: 'doctor', name: 'Physician', audience: 'both', offered: true },
  { key: 'nurse', name: 'Nurse', audience: 'both', offered: true },
  { key: 'nurse_anesthetist', name: 'Nurse anesthetist', audience: 'both', offered: false },
  { key: 'made_up_clinician_only', name: 'Made-up clinician kind', audience: 'clinician', offered: true },
  { key: 'made_up_triage_only', name: 'Made-up triage kind', audience: 'triage', offered: true },
  { key: 'other', name: 'Other', audience: 'both', offered: true },
];
const asked: string[] = [];
const kindOf = (key: string) => {
  asked.push(key);
  return KINDS.find((kind) => kind.key === key) ?? null;
};
const decide = (sent: SentProviderKind, held: HeldProviderKind = NO_PROVIDER_KIND, accountType: unknown = CLINICIAN) =>
  decideProviderKind({ accountType, held, sent, kindOf });
const refusal = (message: string) => ({ ok: false, message, code: PROVIDER_KIND_REFUSED });
const NURSE: HeldProviderKind = { kind: 'nurse', other: null, stage: 'qualified' };

describe('a kind and a stage as people read them', () => {
  test('the name, then the stage unless it is "qualified"; nothing stated reads "Not stated"', () => {
    expect(providerKindWords('Midwife', 'qualified')).toBe('Midwife');
    expect(providerKindWords('Midwife', 'in_training')).toBe('Midwife, in training');
    expect(providerKindWords('Midwife', 'student')).toBe('Midwife, student');
    expect(providerKindWords('Nurse', null)).toBe('Nurse');
    expect(providerKindWords(null, null)).toBe(PROVIDER_KIND_NOT_STATED);
    expect(providerKindWords(undefined, 'student')).toBe('Not stated');
    expect(providerKindWords('Other', 'in_training', ' orthopaedic technologist ')).toBe('orthopaedic technologist, in training');
  });

  test('the stages, and the two profile fields beside the two that exist', () => {
    expect(TRAINING_STAGES).toEqual(['qualified', 'in_training', 'student']);
    expect(PROVIDER_KIND_PROFILE_FIELDS).toEqual(['providerKind', 'trainingStage']);
    expect(isProviderKindProfileField('providerKind')).toBe(true);
    expect(isProviderKindProfileField('accountType')).toBe(false);
    // The request dialog and sheet are built on this list: it stays as it was.
    expect(ADMIN_GATED_PROFILE_FIELDS).toEqual(['accountType', 'doctorSpecialty']);
  });
});

describe('what an account may be given', () => {
  test('nothing sent, or the same again: no change, and the catalogue is not asked', () => {
    asked.length = 0;
    expect(decide({})).toEqual({ ok: true, changed: false, value: NO_PROVIDER_KIND });
    expect(decide({ providerKind: null, trainingStage: '', providerKindOther: null })).toEqual({ ok: true, changed: false, value: NO_PROVIDER_KIND });
    expect(decide({ providerKind: 'nurse', trainingStage: 'qualified' }, NURSE)).toEqual({ ok: true, changed: false, value: NURSE });
    // A kind that is no longer offered stays with its holder, also when the form sends it back.
    const held: HeldProviderKind = { kind: 'nurse_anesthetist', other: null, stage: 'student' };
    expect(decide({ providerKind: 'nurse_anesthetist', trainingStage: 'student' }, held)).toEqual({ ok: true, changed: false, value: held });
    expect(asked).toEqual([]);
  });

  test('a held kind that is no longer offered keeps its place when only its stage changes', () => {
    asked.length = 0;
    const held: HeldProviderKind = { kind: 'nurse_anesthetist', other: null, stage: 'student' };
    expect(decide({ providerKind: 'nurse_anesthetist', trainingStage: 'qualified' }, held)).toEqual({
      ok: true,
      changed: true,
      value: { kind: 'nurse_anesthetist', other: null, stage: 'qualified' },
    });
    // The held kind is not looked up again: the catalogue may have stopped offering it.
    expect(asked).toEqual([]);
  });

  test('a kind with its stage, for a clinician and for a triage account; a student may be a clinician', () => {
    for (const accountType of [CLINICIAN, TRIAGE]) {
      for (const stage of TRAINING_STAGES) {
        expect(decide({ providerKind: 'doctor', trainingStage: stage }, NO_PROVIDER_KIND, accountType)).toEqual({
          ok: true,
          changed: true,
          value: { kind: 'doctor', other: null, stage },
        });
      }
    }
  });

  test('a stage belongs to a kind', () => {
    // A new kind comes with its stage: the old kind's stage is not carried over.
    expect(decide({ providerKind: 'doctor' })).toEqual(refusal(PROVIDER_KIND_MESSAGES.kindNeedsStage));
    expect(decide({ providerKind: 'doctor' }, NURSE)).toEqual(refusal(PROVIDER_KIND_MESSAGES.kindNeedsStage));
    expect(decide({ providerKind: 'doctor', trainingStage: null }, NURSE)).toEqual(refusal(PROVIDER_KIND_MESSAGES.kindNeedsStage));
    expect(decide({ trainingStage: null }, NURSE)).toEqual(refusal(PROVIDER_KIND_MESSAGES.kindNeedsStage));
    // A stage without a kind.
    expect(decide({ trainingStage: 'student' })).toEqual(refusal(PROVIDER_KIND_MESSAGES.stageNeedsKind));
    expect(decide({ providerKind: null, trainingStage: 'student' }, NURSE)).toEqual(refusal(PROVIDER_KIND_MESSAGES.stageNeedsKind));
    // The stage alone, for someone who holds a kind.
    expect(decide({ trainingStage: 'in_training' }, NURSE)).toEqual({
      ok: true,
      changed: true,
      value: { kind: 'nurse', other: null, stage: 'in_training' },
    });
    // Taking the kind away takes the stage with it.
    expect(decide({ providerKind: null }, NURSE)).toEqual({ ok: true, changed: true, value: NO_PROVIDER_KIND });
    expect(decide({ providerKind: '' }, NURSE)).toEqual({ ok: true, changed: true, value: NO_PROVIDER_KIND });
  });

  test('a kind not held yet must be on the list, offered, and offered to this type of account', () => {
    expect(decide({ providerKind: 'surgeon_general', trainingStage: 'qualified' })).toEqual(
      refusal('"surgeon_general" is not a kind of care provider on this server'),
    );
    expect(decide({ providerKind: 'nurse_anesthetist', trainingStage: 'qualified' })).toEqual(
      refusal('"Nurse anesthetist" is not offered on this server as a kind of care provider'),
    );
    expect(decide({ providerKind: 'made_up_triage_only', trainingStage: 'qualified' }, NO_PROVIDER_KIND, CLINICIAN)).toEqual(
      refusal('"Made-up triage kind" is not offered to Clinician accounts'),
    );
    expect(decide({ providerKind: 'made_up_clinician_only', trainingStage: 'qualified' }, NO_PROVIDER_KIND, TRIAGE)).toEqual(
      refusal('"Made-up clinician kind" is not offered to Triage accounts'),
    );
    expect(decide({ providerKind: 'made_up_triage_only', trainingStage: 'qualified' }, NO_PROVIDER_KIND, TRIAGE).ok).toBe(true);
    // An account type the app does not know is offered only what everyone is.
    expect(decide({ providerKind: 'made_up_clinician_only', trainingStage: 'qualified' }, NO_PROVIDER_KIND, 'Made-up type').ok).toBe(false);
    expect(decide({ providerKind: 'nurse', trainingStage: 'qualified' }, NO_PROVIDER_KIND, 'Made-up type').ok).toBe(true);
  });

  test('junk: one sentence each, and the catalogue is asked about one short key at most', () => {
    asked.length = 0;
    for (const junk of [5, true, {}, [], ['doctor'], 'x'.repeat(65)]) {
      expect(decide({ providerKind: junk, trainingStage: 'qualified' })).toEqual(refusal(PROVIDER_KIND_MESSAGES.notAKind));
    }
    expect(asked).toEqual([]);
    for (const junk of [5, true, {}, ['student'], 'Qualified', 'resident']) {
      expect(decide({ providerKind: 'doctor', trainingStage: junk })).toEqual(
        refusal('A stage of training is one of: qualified, in_training, student'),
      );
    }
    expect(new Set(asked)).toEqual(new Set(['doctor']));
  });

  test('a profession in the person\'s own words goes only with the kind "other"', () => {
    expect(decide({ providerKind: 'doctor', trainingStage: 'qualified', providerKindOther: 'bone setter' })).toEqual(
      refusal(PROVIDER_KIND_MESSAGES.otherNeedsOtherKind),
    );
    expect(decide({ providerKindOther: 'bone setter' }, NURSE)).toEqual(refusal(PROVIDER_KIND_MESSAGES.otherNeedsOtherKind));
    expect(decide({ providerKindOther: 'bone setter' })).toEqual(refusal(PROVIDER_KIND_MESSAGES.otherNeedsOtherKind));
    expect(decide({ providerKind: 'other', trainingStage: 'qualified' })).toEqual(refusal(PROVIDER_KIND_MESSAGES.otherNeedsText));
    expect(decide({ providerKind: 'other', trainingStage: 'qualified', providerKindOther: '   ' })).toEqual(
      refusal(PROVIDER_KIND_MESSAGES.otherNeedsText),
    );
    for (const junk of ['x'.repeat(61), 5, {}, ['a']]) {
      expect(decide({ providerKind: 'other', trainingStage: 'qualified', providerKindOther: junk })).toEqual(
        refusal(PROVIDER_KIND_MESSAGES.otherTooLong),
      );
    }
    const held: HeldProviderKind = { kind: 'other', other: 'orthopaedic technologist', stage: 'in_training' };
    expect(decide({ providerKind: 'other', trainingStage: 'in_training', providerKindOther: ' orthopaedic technologist ' })).toEqual({
      ok: true,
      changed: true,
      value: held,
    });
    // Another kind drops the typed words; they are not carried over.
    expect(decide({ providerKind: 'nurse', trainingStage: 'qualified' }, held)).toEqual({ ok: true, changed: true, value: NURSE });
  });

  test('which fields a body asks to change, before anything is checked', () => {
    expect(providerKindFieldsAsked({}, NURSE)).toEqual([]);
    expect(providerKindFieldsAsked({ providerKind: 'nurse', trainingStage: 'qualified', providerKindOther: '' }, NURSE)).toEqual([]);
    expect(providerKindFieldsAsked({ providerKind: 'doctor' }, NURSE)).toEqual(['providerKind']);
    expect(providerKindFieldsAsked({ trainingStage: 'student' }, NURSE)).toEqual(['trainingStage']);
    expect(providerKindFieldsAsked({ providerKind: { junk: true }, trainingStage: 7 }, NO_PROVIDER_KIND)).toEqual(['providerKind', 'trainingStage']);
    expect(providerKindFieldsAsked({ providerKindOther: 'bone setter' }, NO_PROVIDER_KIND)).toEqual(['providerKind']);
    expect(providerKindFieldsAsked({ providerKind: null, trainingStage: null }, NO_PROVIDER_KIND)).toEqual([]);
  });
});

describe('a change request', () => {
  test('for the kind: the kind and the stage together; for the stage: the stage', () => {
    expect(sentFromProviderKindRequest('providerKind', { kind: 'doctor', stage: 'student' })).toEqual({
      providerKind: 'doctor',
      trainingStage: 'student',
      providerKindOther: null,
    });
    expect(sentFromProviderKindRequest('providerKind', { kind: 'other', stage: 'qualified', other: 'bone setter' })).toEqual({
      providerKind: 'other',
      trainingStage: 'qualified',
      providerKindOther: 'bone setter',
    });
    expect(sentFromProviderKindRequest('trainingStage', 'qualified')).toEqual({ trainingStage: 'qualified' });
    for (const junk of ['doctor', null, 5, [], ['doctor', 'student'], {}, { kind: '' }, { kind: 5 }, { stage: 'student' }]) {
      expect(sentFromProviderKindRequest('providerKind', junk)).toBeNull();
    }
    for (const junk of [null, 5, {}, ['student']]) expect(sentFromProviderKindRequest('trainingStage', junk)).toBeNull();
    // A kind without its stage is a request, and is refused by the rule above.
    expect(decide(sentFromProviderKindRequest('providerKind', { kind: 'doctor' })!)).toEqual(refusal(PROVIDER_KIND_MESSAGES.kindNeedsStage));
  });

  test('what a request row keeps', () => {
    expect(providerKindRequestValue('providerKind', NO_PROVIDER_KIND)).toBeNull();
    expect(providerKindRequestValue('providerKind', NURSE)).toEqual({ kind: 'nurse', stage: 'qualified' });
    expect(providerKindRequestValue('providerKind', { kind: 'other', other: 'bone setter', stage: 'student' })).toEqual({
      kind: 'other',
      stage: 'student',
      other: 'bone setter',
    });
    expect(providerKindRequestValue('trainingStage', NURSE)).toBe('qualified');
    expect(providerKindRequestValue('trainingStage', NO_PROVIDER_KIND)).toBeNull();
  });
});

describe('"Dr." before a name', () => {
  test('goes with the kind Doctor only, at any stage; never with no kind', () => {
    expect(providerKindTakesDr('doctor')).toBe(true);
    for (const key of ['clinical_officer', 'nurse', 'midwife', 'pharmacist', 'nurse_anesthetist', 'other', 'DOCTOR', ' doctor', '', null, undefined]) {
      expect(providerKindTakesDr(key)).toBe(false);
    }
  });
});

describe('a request or a log entry as a line of text', () => {
  test('the kind by its key with the stage after it; the stage in words; nothing: "Not stated"', () => {
    expect(describeProviderKindValue('providerKind', { kind: 'doctor', stage: 'in_training' })).toBe('doctor, in training');
    expect(describeProviderKindValue('providerKind', { kind: 'nurse', stage: 'qualified' })).toBe('nurse');
    expect(describeProviderKindValue('providerKind', { kind: 'other', stage: 'student', other: 'bone setter' })).toBe('bone setter, student');
    expect(describeProviderKindValue('providerKind', null)).toBe('Not stated');
    expect(describeProviderKindValue('trainingStage', 'in_training')).toBe('in training');
    expect(describeProviderKindValue('trainingStage', null)).toBe('Not stated');
    // Not one of the two fields, or not one of the two shapes: the caller describes it.
    expect(describeProviderKindValue('accountType', 'Triage')).toBeNull();
    expect(describeProviderKindValue('providerKind', ['doctor'])).toBeNull();
    expect(describeProviderKindValue('providerKind', 'doctor')).toBeNull();
    expect(describeProviderKindValue('trainingStage', 'resident')).toBeNull();
    expect(describeGatedValue({ kind: 'doctor', stage: 'student' }, 'providerKind')).toBe('doctor, student');
    expect(describeGatedValue(null, 'providerKind')).toBe('Not stated');
    expect(describeGatedValue(null, 'accountType')).toBe('None');
    expect(profileLogFieldLabel('providerKind')).toBe('Kind of care provider');
    expect(profileLogFieldLabel('trainingStage')).toBe('Stage of training');
  });

  test('does a held kind give a request what it asked?', () => {
    expect(providerKindRequestMet('providerKind', { kind: 'nurse', stage: 'qualified' }, NURSE)).toBe(true);
    expect(providerKindRequestMet('providerKind', { kind: 'nurse', stage: 'student' }, NURSE)).toBe(false);
    expect(providerKindRequestMet('providerKind', { kind: 'doctor', stage: 'qualified' }, NURSE)).toBe(false);
    expect(providerKindRequestMet('providerKind', 'nurse', NURSE)).toBe(false);
    expect(providerKindRequestMet('trainingStage', 'qualified', NURSE)).toBe(true);
    expect(providerKindRequestMet('trainingStage', 'student', NURSE)).toBe(false);
    expect(providerKindRequestMet('trainingStage', 'qualified', NO_PROVIDER_KIND)).toBe(false);
  });
});

describe('the profile log, as the web and the phone read it', () => {
  const entry = { changedBy: 'admin-1', changedByName: 'Amira Haddad', isAdminAction: true };
  test('a kind, a stage, and the requests about them', () => {
    expect(
      profileLogChangeLine({ field: 'providerKind', oldValue: null, newValue: { kind: 'nurse', stage: 'in_training' } }, entry),
    ).toBe('Kind of care provider changed from Not stated to nurse, in training by Amira Haddad');
    expect(profileLogChangeLine({ field: 'trainingStage', oldValue: 'in_training', newValue: 'qualified' }, entry)).toBe(
      'Stage of training changed from in training to qualified by Amira Haddad',
    );
    expect(
      profileLogChangeLine(
        { field: 'providerKind', oldValue: null, newValue: { kind: 'midwife', stage: 'qualified' }, requestId: 'r', decision: 'approved' },
        entry,
      ),
    ).toBe('Request approved by Amira Haddad: kind of care provider changed from Not stated to midwife');
    expect(
      profileLogChangeLine(
        { field: 'trainingStage', oldValue: 'student', newValue: 'student', requestId: 'r', decision: 'denied', requestedValue: 'qualified' },
        entry,
      ),
    ).toBe('Request declined by Amira Haddad (asked for: qualified)');
    expect(
      profileLogChangeLine(
        { field: 'providerKind', oldValue: null, newValue: null, requestId: 'r', decision: 'superseded', requestedValue: { kind: 'nurse', stage: 'student' } },
        entry,
      ),
    ).toBe('Open request closed because of this change (asked for: nurse, student)');
  });
});

describe('the words never say that anyone was checked', () => {
  test('no sentence or label of this file holds one of the four', () => {
    const texts = [
      ...Object.values(PROVIDER_KIND_MESSAGES).map((m) => (typeof m === 'function' ? m('Nurse', CLINICIAN) : m)),
      PROVIDER_KIND_NOT_STATED,
      ...TRAINING_STAGES.map((stage) => providerKindWords('Nurse', stage)),
    ];
    for (const text of texts) expect(text).not.toMatch(/licen[sc]ed|verified|certified|qualified to/i);
  });
});
