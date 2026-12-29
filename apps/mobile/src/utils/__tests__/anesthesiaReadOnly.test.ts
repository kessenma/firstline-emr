// The phone's read-only pieces of the anesthesia record (utils/anesthesia/readOnly.ts): the
// assessment's key facts on an open case, "Given in theatre" and the text "Fill from the case"
// writes into a procedure note. Held here, on the rows as the phone's tables hold them:
// - every word and the order come from the shared rules the web reads too, and the sentences
//   the phone repeats from the web are the web's, letter for letter;
// - nothing is worked out, added up, converted or sorted by a value; a struck entry is left out;
// - a case that is not on the phone fills nothing.
// Made-up people and numbers only.
import * as fs from 'fs';
import * as path from 'path';
import {
  caseDay,
  fillNoteFromCase,
  formatClock,
  formatDay,
  noteHasCaseLines,
  NO_ASSESSMENT,
  NO_KEY_FACTS,
} from '@firstline/shared/anesthesia';
import { iso } from '@firstline/shared/anesthesia/testing';
import {
  FILL_AGAIN,
  FILL_BUTTON,
  FILL_FAILED,
  FILL_KEEPS_NO_LINK,
  FILL_LEAVE,
  FILL_NOT_ON_PHONE,
  FILL_PICK,
  GIVEN_EMPTY,
  GIVEN_INTRO,
  GIVEN_LOADING,
  GIVEN_NOT_ON_PHONE,
  GIVEN_NO_ROUTE,
  GIVEN_TITLE,
  KEY_FACTS_LABEL,
  NOTE_CASE_READS,
  PATIENT_ASSESSMENTS_SQL,
  PATIENT_DOSES_SQL,
  assessmentsFromRows,
  fillAskMessage,
  fillChoices,
  fillDoneMessage,
  givenInTheatreOnPhone,
  keyFactsOfCase,
  noteFillFromRows,
} from '../anesthesia/readOnly';
import { casesFromRows, dosesFromRows } from '../anesthesia/rows';
import {
  CASE_ID,
  NEWER_CASE_ID,
  PLANNED_CASE_ID,
  assessmentRows,
  caseRows,
  doseRows,
  noteCaseRows,
} from '../../testing/anesthesiaCaseRows';

const WEB = path.join(__dirname, '../../../../web/components/patient-chart');
const web = (file: string) => fs.readFileSync(path.join(WEB, file), 'utf8');

describe('the reads', () => {
  test('single-table selects by patient or case, with no ORDER BY on a time and nothing that writes', () => {
    expect(PATIENT_ASSESSMENTS_SQL).toBe('SELECT * FROM anesthesia_assessments WHERE patient_id = ?');
    expect(PATIENT_DOSES_SQL).toBe('SELECT * FROM case_doses WHERE patient_id = ?');
    for (const sql of [PATIENT_ASSESSMENTS_SQL, PATIENT_DOSES_SQL, ...Object.values(NOTE_CASE_READS)]) {
      expect(sql).toMatch(/^SELECT \* FROM \w+ WHERE (id|case_id|patient_id) = \?( LIMIT 1)?$/);
    }
  });

  test('nothing in the phone’s read-only code writes to the local database', () => {
    const src = path.join(__dirname, '..', '..');
    for (const file of [
      'utils/anesthesia/readOnly.ts',
      'hooks/useAnesthesiaReadOnly.ts',
      'components/patient-chart/anesthesia/KeyFactsLine.tsx',
      'components/patient-chart/medications/GivenInTheatre.tsx',
      'components/patient-chart/notes/forms/FillFromCase.tsx',
    ]) {
      const code = fs.readFileSync(path.join(src, file), 'utf8');
      expect({ file, writes: /\b(INSERT INTO|UPDATE \w+ SET|DELETE FROM|writeTransaction|\.execute\()/.test(code) }).toEqual({ file, writes: false });
    }
  });
});

describe('the words the phone repeats from the web', () => {
  test('are the web’s, letter for letter', () => {
    const keyFactsFile = web('anesthesia/KeyFacts.tsx');
    const given = web('Medications/GivenInTheatre.tsx');
    const fill = web('PatientNotes/forms/FillFromCase.tsx');
    const quoted = (s: string) => `"${s}"`;
    expect(keyFactsFile).toContain(`KEY_FACTS_LABEL = ${quoted(KEY_FACTS_LABEL)}`);
    expect(given).toContain(`GIVEN_TITLE = ${quoted(GIVEN_TITLE)}`);
    expect(given).toContain(`GIVEN_INTRO = ${quoted(GIVEN_INTRO)}`);
    expect(given).toContain(`GIVEN_EMPTY = ${quoted(GIVEN_EMPTY)}`);
    expect(given).toContain(`GIVEN_LOADING = ${quoted(GIVEN_LOADING)}`);
    expect(given).toContain(quoted(GIVEN_NO_ROUTE));
    expect(fill).toContain(`FILL_BUTTON = ${quoted(FILL_BUTTON)}`);
    expect(fill).toContain(`FILL_PICK = ${quoted(FILL_PICK)}`);
    expect(fill).toContain(`FILL_KEEPS_NO_LINK = ${quoted(FILL_KEEPS_NO_LINK)}`);
    expect(fill).toContain(`FILL_AGAIN = ${quoted(FILL_AGAIN)}`);
    expect(fill).toContain(`FILL_LEAVE = ${quoted(FILL_LEAVE)}`);
    expect(fill).toContain(`FILL_FAILED = ${quoted(FILL_FAILED)}`);
    // The two sentences with a day in them: the web's templates, with the day put in.
    expect(fill).toContain('`Procedure Name and Notes filled from the case of ${day}.`');
    expect(fill).toContain('`Notes filled from the case of ${day}. Procedure Name was left as it is.`');
    expect(fill).toContain('`The Notes already have lines from the case of ${day}. Nothing was added.`');
    expect(fillDoneMessage('3 Mar 2026', true)).toBe('Procedure Name and Notes filled from the case of 3 Mar 2026.');
    expect(fillDoneMessage('3 Mar 2026', false)).toBe('Notes filled from the case of 3 Mar 2026. Procedure Name was left as it is.');
    expect(fillAskMessage('3 Mar 2026')).toBe('The Notes already have lines from the case of 3 Mar 2026. Nothing was added.');
  });

  test('"Given in theatre" says these are not prescriptions or medication orders', () => {
    expect(GIVEN_INTRO).toBe('Read from the anesthesia record. These are not prescriptions or medication orders.');
  });

  test('the phone’s own two sentences say the phone has nothing to read, never that nothing was given or charted', () => {
    expect(GIVEN_NOT_ON_PHONE).toContain('not on this phone');
    expect(GIVEN_NOT_ON_PHONE).toContain('does not mean nothing was given');
    expect(GIVEN_NOT_ON_PHONE).not.toBe(GIVEN_EMPTY);
    expect(FILL_NOT_ON_PHONE).toBe('This case is not on this phone. Nothing in the note was changed.');
  });
});

describe('the assessment as the phone holds it', () => {
  test('reads the class, the emergency mark and the two sets of answers; never throws on a bad row', () => {
    const read = assessmentsFromRows(assessmentRows);
    expect(read.map((a) => [a.id, a.caseId, a.status, a.asaClass, a.asaEmergency])).toEqual([
      ['a1', CASE_ID, 'final', 3, false],
      ['a2', null, 'final', 2, true],
      ['a3', null, 'entered_in_error', 5, false],
    ]);
    expect(read[0].airway).toMatchObject({ mallampati: '3', expected_difficult: 'yes' });
    expect(read[0].history).toMatchObject({ diabetes: 'yes' });
    expect(assessmentsFromRows(undefined)).toEqual([]);
    expect(assessmentsFromRows([{ id: 'x' }, { happened_at: iso('12:00') }])).toEqual([]);
    const odd = assessmentsFromRows([{ id: 'y', happened_at: iso('12:00'), airway: '{broken', history: '[]', asa_class: 'three' }]);
    expect(odd[0]).toMatchObject({ airway: {}, history: {}, asaClass: null, enteredAt: iso('12:00') });
  });
});

describe('the key facts of an open case', () => {
  const all = assessmentsFromRows(assessmentRows);

  test('read from the assessment made for this case: the class, the airway findings, the history answered yes, in the form’s order', () => {
    expect(keyFactsOfCase(CASE_ID, all).line).toBe(
      'ASA III · Mallampati III · Mouth opening limited · Loose teeth · Airway expected to be difficult · Diabetes · Reflux',
    );
  });

  test('a case with no assessment of its own reads the patient’s newest one that is not struck', () => {
    const facts = keyFactsOfCase(NEWER_CASE_ID, all);
    expect(facts.assessmentId).toBe('a2');
    // "Normal" and "Nothing to note" are not listed; a Mallampati class always is.
    expect(facts.line).toBe('ASA II E · Mallampati I · Asthma or lung disease');
  });

  test('a struck assessment is never read, also when it is the newest', () => {
    expect(keyFactsOfCase(NEWER_CASE_ID, all).line).not.toContain('ASA V');
    expect(keyFactsOfCase('x', all.filter((a) => a.id === 'a3')).line).toBe(NO_ASSESSMENT);
  });

  test('no assessment: "No assessment"; one with nothing to list says that, and no finding is made up', () => {
    expect(keyFactsOfCase(CASE_ID, []).line).toBe('No assessment');
    const empty = assessmentsFromRows([{ id: 'e', happened_at: iso('12:00'), airway: '{"mouth_opening":"normal"}', history: '{"heart":"no"}' }]);
    expect(keyFactsOfCase('x', empty).line).toBe(NO_KEY_FACTS);
  });

  test('the tick is listed only when a person answered yes; a no, or no answer, lists nothing and is not worked out', () => {
    const tick = (answer: unknown) =>
      keyFactsOfCase('x', assessmentsFromRows([{ id: 't', happened_at: iso('12:00'), airway: JSON.stringify({ mallampati: '4', expected_difficult: answer }) }])).line;
    expect(tick('yes')).toBe('Mallampati IV · Airway expected to be difficult');
    expect(tick('no')).toBe('Mallampati IV');
    expect(tick(undefined)).toBe('Mallampati IV');
  });

  test('the same line as the shared rule gives for the same assessment (the web reads that rule too)', () => {
    const { keyFacts } = jest.requireActual('@firstline/shared/anesthesia');
    expect(keyFactsOfCase(CASE_ID, all).line).toBe(keyFacts([all[0]]).line);
  });
});

describe('given in theatre, from the phone’s rows', () => {
  const groups = givenInTheatreOnPhone(casesFromRows(caseRows), dosesFromRows(doseRows));

  test('one group per case with a dose left, newest case first, under the case’s day and operation', () => {
    expect(groups.map((g) => [g.caseId, g.day, g.operation])).toEqual([
      [NEWER_CASE_ID, formatDay('2026-03-09T08:00:00.000Z'), 'Made-up wound washout'],
      [CASE_ID, formatDay('2026-03-03T08:00:00.000Z'), 'Made-up tibial nail'],
    ]);
    // The planned case has no dose: it is not listed.
    expect(groups.some((g) => g.caseId === PLANNED_CASE_ID)).toBe(false);
  });

  test('within a case in the order given; the time, the drug, the dose and unit as typed, the route', () => {
    const older = groups.find((g) => g.caseId === CASE_ID)!;
    expect(older.lines.map((l) => [l.time, l.drug, l.amount, l.route])).toEqual([
      [formatClock(iso('14:05')), 'Bupivacaine heavy', '12.5 mg', 'Spinal'],
      [formatClock(iso('14:25')), 'Samplecillin', '1.5 g', 'IV'],
      [formatClock(iso('14:50')), 'Noroutine', '4 mcg', null],
    ]);
  });

  test('a struck dose is not shown', () => {
    expect(JSON.stringify(groups)).not.toContain('Struckamine');
  });

  test('nothing is added up and no unit is converted: grams stay grams, each dose is its own line', () => {
    const text = JSON.stringify(groups);
    expect(text).toContain('1.5 g');
    expect(text).not.toContain('1500');
    expect(Object.keys(groups[0]).sort()).toEqual(['caseId', 'day', 'lines', 'operation']);
  });

  test('a dose whose case is not on the phone is not listed; no cases, nothing listed', () => {
    expect(givenInTheatreOnPhone([], dosesFromRows(doseRows))).toEqual([]);
    expect(givenInTheatreOnPhone(casesFromRows(caseRows), [])).toEqual([]);
  });
});

describe('fill from the case, from the phone’s rows', () => {
  const read = noteFillFromRows(CASE_ID, noteCaseRows)!;

  test('the operation for Procedure Name, and the block: day, charted times, technique, class, people, fluids', () => {
    expect(read.day).toBe(caseDay({ createdAt: '2026-03-03T08:00:00.000Z' }));
    expect(read.fill.procedureName).toBe('Made-up tibial nail');
    expect(read.fill.lines).toEqual([
      `From the anesthesia record, ${read.day}`,
      `Anesthesia start ${formatClock(iso('14:00'))} · Incision ${formatClock(iso('14:20'))} · Surgery end ${formatClock(iso('15:05'))} · Anesthesia end ${formatClock(iso('15:15'))}`,
      'Technique: Spinal',
      'ASA class: III',
      'Surgeon: Dr Omar Khalil',
      'Anesthesia provider: Dr Amira Haddad',
      'Fluid in: 750 ml',
      'Blood loss: 300 ml',
    ]);
    expect(read.fill.notes).toBe(read.fill.lines.join('\n'));
  });

  test('the text names no dose and no drug, whatever was given; a struck person is not named', () => {
    for (const word of ['Bupivacaine', 'Samplecillin', 'Struckamine', 'Noroutine', 'mg', 'mcg', 'Struck Name']) {
      expect(read.fill.notes).not.toContain(word);
    }
  });

  test('a case that is not among the phone’s rows fills nothing', () => {
    expect(noteFillFromRows('case-nowhere', noteCaseRows)).toBeNull();
    expect(noteFillFromRows(CASE_ID, { ...noteCaseRows, case: [] })).toBeNull();
  });

  test('only what was charted gets a line: a case with nothing charted gives the day and its technique', () => {
    const bare = noteFillFromRows(NEWER_CASE_ID, {
      case: caseRows.filter((r) => r.id === NEWER_CASE_ID),
      staff: [],
      events: [],
      doses: [],
      fluids: [],
      readings: [],
      checklists: [],
      assessments: [],
    })!;
    expect(bare.fill.lines).toEqual([`From the anesthesia record, ${bare.day}`, 'Technique: Sedation']);
  });

  test('the note: Procedure Name only when empty; the block once; a second fill is seen and adds nothing unless asked', () => {
    const first = fillNoteFromCase({ procedureName: '', notes: 'Typed before.' }, read.fill);
    expect(first).toMatchObject({ procedureName: 'Made-up tibial nail', nameFilled: true, notesAdded: true });
    expect(first.notes).toBe(`Typed before.\n\n${read.fill.notes}`);
    expect(noteHasCaseLines(first.notes, read.fill)).toBe(true);
    const second = fillNoteFromCase(first, read.fill);
    expect(second).toMatchObject({ nameFilled: false, notesAdded: false, notes: first.notes });
    const again = fillNoteFromCase(first, read.fill, { again: true });
    expect(again.notes).toBe(`${first.notes}\n\n${read.fill.notes}`);
    const named = fillNoteFromCase({ procedureName: 'Typed name', notes: '' }, read.fill);
    expect(named).toMatchObject({ procedureName: 'Typed name', nameFilled: false, notesAdded: true });
  });

  test('the cases offered: the ones that have started, newest first, by day and operation; a planned one is not offered', () => {
    expect(fillChoices(casesFromRows(caseRows))).toEqual([
      { id: NEWER_CASE_ID, label: `${formatDay('2026-03-09T08:00:00.000Z')} · Made-up wound washout` },
      { id: CASE_ID, label: `${formatDay('2026-03-03T08:00:00.000Z')} · Made-up tibial nail` },
    ]);
    expect(fillChoices([])).toEqual([]);
  });
});
