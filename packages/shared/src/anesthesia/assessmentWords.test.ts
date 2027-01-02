// The words and sentences the phone shows for the assessment before anesthesia and for the two
// marks. The web chart writes the same texts in its own files, where the build-time marker
// reads them. The last group below reads those files and fails when the two differ, so a
// screen cannot word one of these by itself, and both apps share one row per text to translate.
import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';
import { createI18n, type I18n } from '../i18n';
import { iso } from './testing/fixtures';
import {
  ASSESSMENT_WORDS,
  HISTORY_SIGNS,
  asaChoiceLabel,
  assessmentByLine,
  assessmentDraftLine,
  assessmentOpenLabel,
  assessmentWeightLine,
  assessmentWords,
  historyAnswerLabel,
  showEarlierLabel,
} from './webAssessment';
import {
  CLEARANCES_TITLE,
  CLEARANCE_MARK_TEXT,
  CLEARANCE_NOT_ASKED,
  CLEARED_STATUS,
  clearanceMarkViews,
  clearanceRuleLine,
  clearanceStatusLine,
  clearanceWords,
  type PatientClearanceResponse,
} from './webClearance';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const marker = require('../../i18n-tools/automark.cjs');

const madeUp = (over: Partial<PatientClearanceResponse> = {}): PatientClearanceResponse => ({
  rule: 'both',
  needed: ['triage', 'anesthesia'],
  status: 'Pre-Op / Not Cleared',
  triage: { cleared: false, fromStatus: false, markedByName: null, markedAt: null },
  anesthesia: { ready: false, assessmentId: null, byName: null, at: null },
  missing: ['triage', 'anesthesia'],
  triageMarkByHand: true,
  ...over,
});

describe('the words of a stored assessment', () => {
  it('says who wrote it and when', () => {
    const line = assessmentByLine({
      authorName: 'Dr Made-up Tester',
      happenedAt: iso('09:00'),
      status: 'final',
      struckByName: null,
      struckAt: null,
    });
    expect(line).toBe('Dr Made-up Tester, 3 Mar 2026 09:00.');
  });

  it('a struck one also says who struck it, when, and that a newer one replaced it', () => {
    const line = assessmentByLine({
      authorName: '',
      happenedAt: iso('09:00'),
      status: 'entered_in_error',
      struckByName: 'Dr Made-up Second',
      struckAt: iso('10:00'),
    });
    expect(line).toBe(
      'Unknown, 3 Mar 2026 09:00. Struck through by Dr Made-up Second, 3 Mar 2026 10:00: a newer assessment replaced it.',
    );
  });

  it('names the form by what it does', () => {
    expect(assessmentOpenLabel(false)).toBe(ASSESSMENT_WORDS.openNew);
    expect(assessmentOpenLabel(true)).toBe(ASSESSMENT_WORDS.openCorrection);
    expect(showEarlierLabel(2)).toBe('Show the earlier ones (2)');
    expect(asaChoiceLabel({ numeral: 'II', label: 'Test label' })).toBe('II: Test label');
    expect(HISTORY_SIGNS.map((h) => h.answer)).toEqual(['yes', 'no']);
    expect(historyAnswerLabel('Test item', 'yes')).toBe('Test item: yes');
    expect(historyAnswerLabel('Test item', 'no')).toBe('Test item: no');
    expect(assessmentDraftLine()).toBe('Draft, not yet checked by a clinician: the wording of these lists.');
    expect(assessmentWeightLine('1 test kg')).toBe('Weight: 1 test kg');
  });
});

describe('the two marks as a screen shows them', () => {
  it('lists triage first, then anesthesia, each with where it comes from', () => {
    const views = clearanceMarkViews(madeUp());
    expect(views.map((v) => v.mark)).toEqual(['triage', 'anesthesia']);
    expect(views.map((v) => v.text)).toEqual([CLEARANCE_MARK_TEXT.triage.no, CLEARANCE_MARK_TEXT.anesthesia.no]);
    expect(views.map((v) => v.detail)).toEqual(['Not given yet.', 'No assessment yet.']);
    expect(views.every((v) => v.asked)).toBe(true);
  });

  it('a mark that is in says who and when', () => {
    const views = clearanceMarkViews(
      madeUp({
        triage: { cleared: true, fromStatus: false, markedByName: 'Made-up Triage', markedAt: iso('08:00') },
        anesthesia: { ready: true, assessmentId: 'a1', byName: 'Dr Made-up Tester', at: iso('09:00') },
        missing: [],
      }),
    );
    expect(views.map((v) => v.yes)).toEqual([true, true]);
    expect(views[0].detail).toBe('Given by Made-up Triage, 3 Mar 2026 08:00.');
    expect(views[1].detail).toBe('Newest assessment by Dr Made-up Tester, 3 Mar 2026 09:00.');
    expect(views.map((v) => v.text)).toEqual([CLEARANCE_MARK_TEXT.triage.yes, CLEARANCE_MARK_TEXT.anesthesia.yes]);
  });

  it('a mark the setting does not ask for is flagged, never hidden', () => {
    const views = clearanceMarkViews(madeUp({ rule: 'triage', needed: ['triage'], missing: [], triageMarkByHand: false }));
    expect(views.map((v) => v.asked)).toEqual([true, false]);
  });

  it('the rule sentence: nothing with the default setting, else what is missing', () => {
    expect(clearanceRuleLine(madeUp({ rule: 'triage', needed: ['triage'], missing: [] }))).toBeNull();
    expect(clearanceRuleLine(madeUp())).toBe(
      `This organization asks for: both. Still missing before the status can be set to ${CLEARED_STATUS}: "${CLEARANCE_MARK_TEXT.triage.yes}" and "${CLEARANCE_MARK_TEXT.anesthesia.yes}".`,
    );
    expect(clearanceRuleLine(madeUp({ missing: [] }))).toBe(
      `This organization asks for: both. Everything asked for is in. The status can now be set to ${CLEARED_STATUS}.`,
    );
    expect(
      clearanceRuleLine(
        madeUp({ status: CLEARED_STATUS, triage: { cleared: true, fromStatus: true, markedByName: null, markedAt: null }, missing: [] }),
      ),
    ).toBe('This organization asks for: both. The patient is past this step.');
  });

  it('the status line', () => {
    expect(clearanceStatusLine(null)).toBe('Status: not set');
    expect(clearanceStatusLine('Pre-Op / Not Cleared')).toBe('Status: Pre-Op / Not Cleared');
  });
});

describe('a reader of another language', () => {
  // Made-up words, so a test never looks like a real translation.
  const reader = createI18n('de', {
    'Before: assessment': 'W-section',
    'Show the earlier ones ({length})': 'W-earlier {length}',
    '{item}: yes': 'W-yes {item}',
    'Struck through by {name}, {when}: a newer assessment replaced it.': 'W-struck {name} {when}',
    'Given by {name}, {when}.': 'W-given {name} {when}',
    'Status: {status}': 'W-status {status}',
    'Clearances before surgery': 'W-title',
  });

  it('gets the words in that language, and the record keeps its English', () => {
    expect(assessmentWords(reader).section).toBe('W-section');
    expect(ASSESSMENT_WORDS.section).toBe('Before: assessment');
    expect(showEarlierLabel(2, reader)).toBe('W-earlier 2');
    expect(historyAnswerLabel('Made-up item', 'yes', reader)).toBe('W-yes Made-up item');
    expect(clearanceWords(reader).title).toBe('W-title');
    expect(CLEARANCES_TITLE).toBe('Clearances before surgery');
  });

  it('a name a person typed is written as typed inside a translated sentence', () => {
    const line = assessmentByLine(
      { authorName: 'Dr Made-up Tester', happenedAt: iso('09:00'), status: 'entered_in_error', struckByName: 'Dr Made-up Second', struckAt: iso('10:00') },
      reader,
    );
    expect(line).toContain('Dr Made-up Tester');
    expect(line).toContain('W-struck Dr Made-up Second');
    const views = clearanceMarkViews(
      madeUp({ triage: { cleared: true, fromStatus: false, markedByName: 'Made-up Triage', markedAt: iso('08:00') } }),
      reader,
    );
    expect(views[0].detail).toContain('W-given Made-up Triage');
  });

  it("the patient's status is drawn by the screen's own reader of that list, never changed here", () => {
    expect(clearanceStatusLine('Pre-Op / Not Cleared', reader)).toBe('W-status Pre-Op / Not Cleared');
    expect(clearanceStatusLine('Pre-Op / Not Cleared', reader, () => 'W-stored')).toBe('W-status W-stored');
  });
});

describe("every text here is one the web chart's own files hold", () => {
  const WEB = join(import.meta.dir, '../../../../apps/web/components/patient-chart/anesthesia');
  const files = ['AnesthesiaSectionView.tsx', 'AssessmentForm.tsx', 'AssessmentCard.tsx', 'ClearanceMarks.tsx'];
  const sources = files.map((f) => ({ file: join(WEB, f), source: readFileSync(join(WEB, f), 'utf8') }));
  /** What the marker marks in the web's files, and what is marked there by hand. */
  const webTexts = new Set<string>();
  for (const { file, source } of sources) {
    const found = marker.transform(source, file) as { error?: boolean; messages: { message: string }[]; handMarks: { message: string }[] };
    if (found.error) throw new Error(`the marker could not read ${file}`);
    for (const m of [...found.messages, ...found.handMarks]) webTexts.add(m.message);
  }
  const inWeb = (message: string) => webTexts.has(message) || sources.some((s) => s.source.includes(`"${message}"`));

  /** A reader that writes English and keeps every text it was asked for. */
  const asked: string[] = [];
  const english = createI18n('en');
  const listening: I18n = { ...english, t: (message, values, opts) => (asked.push(message), english.t(message, values, opts)) };

  it('the words, and every shape of every sentence', () => {
    assessmentWords(listening);
    clearanceWords(listening);
    assessmentOpenLabel(true, listening);
    assessmentOpenLabel(false, listening);
    showEarlierLabel(1, listening);
    assessmentDraftLine(listening);
    assessmentWeightLine('1 test kg', listening);
    historyAnswerLabel('Made-up item', 'yes', listening);
    historyAnswerLabel('Made-up item', 'no', listening);
    for (const authorName of ['Dr Made-up Tester', '']) {
      for (const struckByName of ['Dr Made-up Second', null]) {
        for (const struckAt of [iso('10:00'), null]) {
          assessmentByLine({ authorName, happenedAt: iso('09:00'), status: 'entered_in_error', struckByName, struckAt }, listening);
        }
      }
    }
    const given = (cleared: boolean, markedByName: string | null) => ({ cleared, fromStatus: false, markedByName, markedAt: iso('08:00') });
    const clearances = [
      madeUp(),
      madeUp({ status: null, missing: ['anesthesia'] }),
      madeUp({ missing: [] }),
      madeUp({ status: CLEARED_STATUS, triage: { cleared: true, fromStatus: true, markedByName: null, markedAt: null }, missing: [] }),
      madeUp({ triage: given(true, 'Made-up Triage'), anesthesia: { ready: true, assessmentId: 'a1', byName: 'Dr Made-up Tester', at: iso('09:00') } }),
      madeUp({ triage: given(true, null), anesthesia: { ready: false, assessmentId: 'a1', byName: null, at: iso('09:00') } }),
      madeUp({ triage: given(false, 'Made-up Triage') }),
      madeUp({ triage: given(false, null) }),
    ];
    for (const c of clearances) {
      clearanceStatusLine(c.status, listening);
      clearanceMarkViews(c, listening);
      clearanceRuleLine(c, listening);
    }
    const texts = [...new Set(asked)];
    expect(texts.filter((m) => !inWeb(m))).toEqual([]);
    // Every text written in the two parts was asked for above: a new sentence, or a new shape
    // of one, has to be reached here before it can pass.
    const written = [
      ['webAssessment.ts', '// --- The words of the form and of the card ---'],
      ['webClearance.ts', '// --- The two marks as a screen shows them ---'],
    ].flatMap(([file, from]) => {
      const source = readFileSync(join(import.meta.dir, file), 'utf8');
      expect(source).toContain(from);
      return [...source.slice(source.indexOf(from)).matchAll(/\bt\(\s*'((?:[^'\\]|\\.)*)'/g)].map((m) => m[1].replace(/\\'/g, "'"));
    });
    expect(written.length).toBeGreaterThan(50);
    expect(written.filter((m) => !texts.includes(m))).toEqual([]);
  });

  it('the two words kept as constants are the same texts', () => {
    expect(inWeb(CLEARANCES_TITLE)).toBe(true);
    expect(inWeb(CLEARANCE_NOT_ASKED)).toBe(true);
  });
});
