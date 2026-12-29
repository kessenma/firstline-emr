// packages/shared/src/anesthesia/webAssessment.test.ts
// The assessment before, as a web form: its lists, its draft, what it sends and how it reads.
import { describe, expect, test } from 'bun:test';
import type { AnesthesiaAssessmentRow } from './api';
import { TECHNIQUES } from './catalog';
import { at, iso } from './testing/fixtures';
import {
  AIRWAY_EXPECTED_DIFFICULT_KEY,
  AIRWAY_ITEMS,
  ASA_CLASS_OPTIONS,
  ASA_NUMERALS,
  ASSESSMENT_EMPTY_ERROR,
  ASSESSMENT_NOTE_KEY,
  ASSESSMENT_READY_NEEDS,
  HISTORY_ITEMS,
  MALLAMPATI_OPTIONS,
  WEB_DEVICE_ID,
  asaClassText,
  assessmentDraftFrom,
  assessmentLines,
  emptyAssessmentDraft,
  expectedDifficultAirway,
  fastingText,
  isAnesthesiaReady,
  isoToLocalInput,
  localInputToIso,
  newestAssessment,
  planParts,
  planText,
  readAssessmentDraft,
  readyLine,
  withHistoryAnswer,
  type AssessmentDraft,
} from './webAssessment';

/** A made-up id in the shape of a UUID, built here so the file holds no long literal. */
const madeUpId = (d: string) => `${d.repeat(8)}-${d.repeat(4)}-4${d.repeat(3)}-8${d.repeat(3)}-${d.repeat(12)}`;
const PATIENT = madeUpId('1');
const ID = madeUpId('2');
const context = (over: Partial<Parameters<typeof readAssessmentDraft>[1]> = {}) => ({
  id: ID,
  patientId: PATIENT,
  nowMs: at('09:00'),
  ...over,
});

function row(clock: string, over: Partial<AnesthesiaAssessmentRow> = {}): AnesthesiaAssessmentRow {
  return {
    id: `a-${clock}`,
    caseId: null,
    patientId: PATIENT,
    happenedAt: iso(clock),
    enteredAt: iso(clock),
    authorId: 'user-1',
    authorName: 'Dr Test',
    deviceId: 'web',
    status: 'final',
    struckAt: null,
    struckByName: null,
    asaClass: null,
    asaEmergency: false,
    airway: {},
    lastSolidsAt: null,
    lastClearFluidsAt: null,
    history: {},
    plan: null,
    consentNoted: false,
    ready: false,
    note: null,
    ...over,
  } as AnesthesiaAssessmentRow;
}

const filled = (over: Partial<AssessmentDraft> = {}): AssessmentDraft => ({
  ...emptyAssessmentDraft(),
  asaClass: 2,
  technique: TECHNIQUES[0],
  ...over,
});

describe('the lists', () => {
  test('six classes, I to VI, each with a short label of our own', () => {
    expect(ASA_CLASS_OPTIONS.map((o) => o.value)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(ASA_CLASS_OPTIONS.map((o) => o.numeral)).toEqual([...ASA_NUMERALS]);
    for (const o of ASA_CLASS_OPTIONS) {
      expect(o.label.length).toBeGreaterThan(0);
      expect(o.label.length).toBeLessThanOrEqual(45);
    }
  });

  test('the airway findings: Mallampati I to IV, mouth opening, neck movement, teeth, and the tick', () => {
    expect(AIRWAY_ITEMS.map((i) => i.key)).toEqual(['mallampati', 'mouth_opening', 'neck_movement', 'teeth', 'expected_difficult']);
    expect(MALLAMPATI_OPTIONS.map((o) => o.value)).toEqual(['1', '2', '3', '4']);
  });

  test('the tick "Airway expected to be difficult" is a yes or a no a person gives, under a key of its own', () => {
    const tick = AIRWAY_ITEMS.find((i) => i.key === AIRWAY_EXPECTED_DIFFICULT_KEY);
    expect(tick?.label).toBe('Airway expected to be difficult');
    expect(tick?.options).toEqual([
      { value: 'yes', label: 'Yes' },
      { value: 'no', label: 'No' },
    ]);
    expect(AIRWAY_EXPECTED_DIFFICULT_KEY).not.toBe(ASSESSMENT_NOTE_KEY);
    expect(AIRWAY_ITEMS.filter((i) => i.key === AIRWAY_EXPECTED_DIFFICULT_KEY)).toHaveLength(1);
  });

  test('history items have distinct keys', () => {
    const keys = HISTORY_ITEMS.map((i) => i.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).not.toContain('note');
  });

  test('nothing in the form names a dose', () => {
    const words = [...ASA_CLASS_OPTIONS, ...HISTORY_ITEMS, ...AIRWAY_ITEMS].map((i) => i.label).join(' ');
    expect(words).not.toMatch(/\bmg\b|\bdose\b/i);
  });
});

describe('times typed in the form', () => {
  test('a field value and an ISO time read back the same on this clock', () => {
    const typed = '2026-03-02T22:15';
    const asIso = localInputToIso(typed);
    expect(asIso).not.toBeNull();
    expect(isoToLocalInput(asIso)).toBe(typed);
  });

  test('empty or unreadable gives nothing', () => {
    for (const bad of ['', '  ', '22:15', '2026-03-02', 'yesterday']) expect(localInputToIso(bad)).toBeNull();
    expect(isoToLocalInput(null)).toBe('');
    expect(isoToLocalInput('not a time')).toBe('');
  });
});

describe('the plan', () => {
  test('is the technique, then anything typed beside it', () => {
    expect(planText('Spinal', '')).toBe('Spinal');
    expect(planText('Spinal', 'sitting')).toBe('Spinal: sitting');
    expect(planText('', 'to be decided on the day')).toBe('to be decided on the day');
    expect(planText(' ', ' ')).toBeNull();
  });

  test('reads back into the two fields', () => {
    const technique = TECHNIQUES[0];
    expect(planParts(planText(technique, 'sitting'))).toEqual({ technique, planNote: 'sitting' });
    expect(planParts(technique)).toEqual({ technique, planNote: '' });
    expect(planParts('something of their own')).toEqual({ technique: '', planNote: 'something of their own' });
    expect(planParts(null)).toEqual({ technique: '', planNote: '' });
  });
});

describe('reading the form', () => {
  test('an empty form is not saved', () => {
    const read = readAssessmentDraft(emptyAssessmentDraft(), context());
    expect(read).toEqual({ ok: false, errors: [ASSESSMENT_EMPTY_ERROR] });
  });

  test('a half-done assessment saves as not ready', () => {
    const read = readAssessmentDraft({ ...emptyAssessmentDraft(), history: { diabetes: 'yes' } }, context());
    expect(read.ok).toBe(true);
    if (read.ok) {
      expect(read.value.ready).toBe(false);
      expect(read.value.history).toEqual({ diabetes: 'yes' });
      expect(read.value.asaClass).toBeNull();
    }
  });

  test('Ready needs the class and the plan', () => {
    for (const draft of [filled({ ready: true, asaClass: null }), filled({ ready: true, technique: '' })]) {
      const read = readAssessmentDraft(draft, context());
      expect(read.ok).toBe(false);
      if (!read.ok) expect(read.errors).toContain(ASSESSMENT_READY_NEEDS);
    }
    expect(readAssessmentDraft(filled({ ready: true }), context()).ok).toBe(true);
  });

  test('what is sent: the time is now, the device is the web, the author is left to the server', () => {
    const read = readAssessmentDraft(
      filled({
        asaEmergency: true,
        airway: { mallampati: '2', teeth: 'loose', made_up: 'x' },
        airwayNote: ' small jaw ',
        lastSolidsAt: isoToLocalInput(iso('01:00')),
        lastClearFluidsAt: isoToLocalInput(iso('07:00')),
        history: { heart: 'no', smoker: 'yes' },
        historyNote: 'inhaler daily',
        planNote: 'sitting',
        consentNoted: true,
        ready: true,
        note: ' call if late ',
      }),
      context({ replaces: 'old-id', caseId: 'case-id' }),
    );
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    const v = read.value;
    expect(v.id).toBe(ID);
    expect(v.patientId).toBe(PATIENT);
    expect(v.replaces).toBe('old-id');
    expect(v.caseId).toBe('case-id');
    expect(v.happenedAt).toBe(iso('09:00'));
    expect(v.enteredAt).toBe(iso('09:00'));
    expect(v.deviceId).toBe(WEB_DEVICE_ID);
    expect(v.asaClass).toBe(2);
    expect(v.asaEmergency).toBe(true);
    expect(v.airway).toEqual({ mallampati: '2', teeth: 'loose', note: 'small jaw' });
    expect(v.lastSolidsAt).toBe(iso('01:00'));
    expect(v.lastClearFluidsAt).toBe(iso('07:00'));
    expect(v.history).toEqual({ heart: 'no', smoker: 'yes', note: 'inhaler daily' });
    expect(v.plan).toBe(`${TECHNIQUES[0]}: sitting`);
    expect(v.consentNoted).toBe(true);
    expect(v.ready).toBe(true);
    expect(v.note).toBe('call if late');
    expect('authorId' in v).toBe(false);
    expect('authorName' in v).toBe(false);
  });

  test('a fasting time later than now, or half typed, is refused in plain words', () => {
    const later = readAssessmentDraft(filled({ lastSolidsAt: isoToLocalInput(iso('09:30')) }), context());
    expect(later).toEqual({ ok: false, errors: ["Last solid food: the time can't be later than now."] });
    const half = readAssessmentDraft(filled({ lastClearFluidsAt: '07:00' }), context());
    expect(half).toEqual({ ok: false, errors: ['Last clear fluid: give a date and a time.'] });
  });

  test('a class outside I to VI is refused', () => {
    const read = readAssessmentDraft(filled({ asaClass: 7 }), context());
    expect(read.ok).toBe(false);
  });

  test('picking the same plus or minus again clears it', () => {
    const once = withHistoryAnswer({}, 'heart', 'yes');
    expect(once).toEqual({ heart: 'yes' });
    expect(withHistoryAnswer(once, 'heart', 'no')).toEqual({ heart: 'no' });
    expect(withHistoryAnswer(once, 'heart', 'yes')).toEqual({});
  });
});

describe('a correction starts from what was written', () => {
  test('a stored assessment reads back into the same draft', () => {
    const draft = filled({
      asaEmergency: true,
      airway: { mallampati: '3', neck_movement: 'limited' },
      airwayNote: 'beard',
      lastSolidsAt: isoToLocalInput(iso('01:00')),
      history: { reflux: 'yes', kidney: 'no' },
      historyNote: 'on dialysis',
      planNote: 'sitting',
      consentNoted: true,
      ready: true,
      note: 'interpreter needed',
    });
    const read = readAssessmentDraft(draft, context());
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(assessmentDraftFrom(read.value)).toEqual(draft);
  });

  test('answers the form does not know are left out of the draft', () => {
    const draft = assessmentDraftFrom(row('08:00', { airway: { mallampati: '9', teeth: 4 }, history: { heart: 'maybe', lungs: 'yes' } }));
    expect(draft.airway).toEqual({});
    expect(draft.history).toEqual({ lungs: 'yes' });
  });

  test('a class a phone kept as a number reads the same as one a form kept as text', () => {
    const fromPhone = row('08:00', { airway: { mallampati: 2 } });
    expect(assessmentDraftFrom(fromPhone).airway).toEqual({ mallampati: '2' });
    expect(assessmentLines(fromPhone).find((l) => l.label === 'Airway')?.value).toBe('Mallampati II: uvula partly seen');
  });
});

describe('reading stored assessments', () => {
  test('the newest one that is not struck is in use', () => {
    const rows = [
      row('08:00', { ready: true }),
      row('08:30', { ready: false }),
      row('08:45', { ready: true, status: 'entered_in_error' }),
    ];
    expect(newestAssessment(rows)?.id).toBe('a-08:30');
    expect(isAnesthesiaReady(rows)).toBe(false);
    expect(isAnesthesiaReady([rows[0]])).toBe(true);
    expect(newestAssessment([])).toBeNull();
    expect(isAnesthesiaReady([])).toBe(false);
    expect(isAnesthesiaReady([rows[2]])).toBe(false);
  });

  test('the class as text', () => {
    expect(asaClassText({ asaClass: 2, asaEmergency: false })).toBe('II');
    expect(asaClassText({ asaClass: 4, asaEmergency: true })).toBe('IV E');
    expect(asaClassText({ asaClass: null, asaEmergency: false })).toBe('');
    expect(asaClassText({ asaClass: null, asaEmergency: true })).toBe('E');
  });

  test('a fasting time is a time and a length, never a judgement', () => {
    const text = fastingText(iso('01:00'), iso('09:05'));
    expect(text).toContain('01:00');
    expect(text).toContain('before the assessment');
    expect(text).not.toMatch(/ok|enough|safe|too|short|long/i);
    expect(fastingText(null, iso('09:05'))).toBe('not recorded');
    // A time after the assessment gets no length.
    expect(fastingText(iso('10:00'), iso('09:05'))).not.toContain('before');
  });

  test('labelled lines for the chart and the printed page', () => {
    const lines = assessmentLines(
      row('09:00', {
        asaClass: 3,
        asaEmergency: true,
        airway: { mallampati: '2', mouth_opening: 'limited', note: 'beard' },
        history: { heart: 'yes', diabetes: 'no', note: 'pacemaker' },
        plan: 'Spinal: sitting',
        consentNoted: true,
        note: 'interpreter needed',
      }),
    );
    const by = Object.fromEntries(lines.map((l) => [l.label, l.value]));
    expect(by['ASA class']).toBe('III E (Serious illness that limits daily life, emergency)');
    expect(by['Airway']).toBe('Mallampati II: uvula partly seen · Mouth opening: limited · beard');
    expect(by['History']).toBe('Yes: Heart disease · No: Diabetes · pacemaker');
    expect(by['Plan']).toBe('Spinal: sitting');
    expect(by['Consent']).toBe('Noted');
    expect(by['Note']).toBe('interpreter needed');
    expect(by['Last solid food']).toBe('not recorded');
  });

  test('an empty assessment says "not recorded", not a blank', () => {
    const by = Object.fromEntries(assessmentLines(row('09:00')).map((l) => [l.label, l.value]));
    expect(by['ASA class']).toBe('not recorded');
    expect(by['Airway']).toBe('not recorded');
    expect(by['History']).toBe('not recorded');
    expect(by['Plan']).toBe('not recorded');
    expect(by['Consent']).toBe('Not noted');
    expect('Note' in by).toBe(false);
  });

  test('ready or not, with who and when', () => {
    expect(readyLine(row('09:00', { ready: true }))).toMatch(/^Ready · Dr Test, 3 Mar 2026 09:00$/);
    expect(readyLine(row('09:00', { ready: false }))).toMatch(/^Not ready · Dr Test, /);
  });
});

describe('the tick "Airway expected to be difficult"', () => {
  test('the form sends the answer under its own key, beside the other findings', () => {
    const read = readAssessmentDraft(filled({ airway: { mallampati: '3', expected_difficult: 'yes' } }), context());
    expect(read.ok && read.value.airway).toEqual({ mallampati: '3', expected_difficult: 'yes' });
    const no = readAssessmentDraft(filled({ airway: { expected_difficult: 'no' } }), context());
    expect(no.ok && no.value.airway).toEqual({ expected_difficult: 'no' });
  });

  test('left alone, nothing is sent for it: no answer is not a "no"', () => {
    const read = readAssessmentDraft(filled({ airway: { mallampati: '3' } }), context());
    expect(read.ok && Object.keys(read.value.airway)).toEqual(['mallampati']);
    const odd = readAssessmentDraft(filled({ airway: { expected_difficult: 'maybe' } }), context());
    expect(odd.ok && odd.value.airway).toEqual({});
  });

  test('a correction starts from the answer that was stored, and from none when none was', () => {
    expect(assessmentDraftFrom(row('08:00', { airway: { expected_difficult: 'yes' } })).airway).toEqual({ expected_difficult: 'yes' });
    expect(assessmentDraftFrom(row('08:00', { airway: { mallampati: '4' } })).airway).toEqual({ mallampati: '4' });
    expect(assessmentDraftFrom(row('08:00', { airway: { expected_difficult: true } })).airway).toEqual({});
  });

  test('read back as given: yes, no, or nothing for an assessment without it', () => {
    expect(expectedDifficultAirway(row('08:00', { airway: { expected_difficult: 'yes' } }))).toBe('yes');
    expect(expectedDifficultAirway(row('08:00', { airway: { expected_difficult: 'no' } }))).toBe('no');
    expect(expectedDifficultAirway(row('08:00', { airway: { mallampati: '4', mouth_opening: 'limited' } }))).toBeNull();
    expect(expectedDifficultAirway(row('08:00', { airway: {} }))).toBeNull();
    expect(expectedDifficultAirway(row('08:00', { airway: { expected_difficult: 'YES' } }))).toBeNull();
  });

  test('nothing works it out: the worst findings without the tick give no answer', () => {
    const worst = row('08:00', { airway: { mallampati: '4', mouth_opening: 'limited', neck_movement: 'limited', teeth: 'loose' } });
    expect(expectedDifficultAirway(worst)).toBeNull();
    expect(assessmentLines(worst).find((l) => l.label === 'Airway')?.value).not.toContain('expected to be difficult');
  });

  test('the stored assessment reads it in the form\'s words, yes or no', () => {
    const airwayOf = (airway: Record<string, unknown>) => assessmentLines(row('08:00', { airway })).find((l) => l.label === 'Airway')?.value;
    expect(airwayOf({ mallampati: '3', expected_difficult: 'yes' })).toBe('Mallampati III: only the base of the uvula seen · Airway expected to be difficult: yes');
    expect(airwayOf({ expected_difficult: 'no' })).toBe('Airway expected to be difficult: no');
  });
});
