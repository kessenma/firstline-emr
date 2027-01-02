// apps/mobile/src/i18n/__tests__/words.test.ts
//
// Labels that live in lists of constants: every one the phone draws through `shown()` has a
// row for the translators, English comes out as it was, and the per-list sentences equal
// what the parts gave before.
import { KIND_COPY, LIST_ITEM_KINDS, SEVERITY_LABELS } from '@firstline/shared/clinical';
import { setActiveI18n, setLanguage } from '@firstline/shared/i18n';
import { VITAL_SIGNS } from '@firstline/shared/visits';
import { CLASS_LABELS, STATUS_LABELS, VISIT_NOUNS } from '../../components/patient-chart/visits/visitsLogic';
import {
  addAnotherLabel,
  addItemLabel,
  editItemLabel,
  removeItemQuestion,
} from '../../components/patient-chart/clinical-lists/listWords';
import { LISTED_LABELS, SEVERITY, countShown, shown, shownInSentence } from '../words';
import { ROLE_WORDS } from '../../utils/myCases/rows';
import { TEAM_ROLE_WORDS } from '../../utils/myCases/plannerTools';
import { ACCOUNT_TYPE_WORDS, PATIENT_PRIORITY_VALUES, PATIENT_STATUS_VALUES } from '@firstline/shared/patient';

const listed = new Set(LISTED_LABELS.map((m) => m.message));
// One English word may be listed once per meaning ("Moderate": a priority, and how bad an allergy is).
const listedWithMeaning = new Set(LISTED_LABELS.map((m) => `${m.message}\u0000${m.context ?? ''}`));

afterEach(() => {
  setActiveI18n(null);
});

describe('labels kept in lists of constants', () => {
  it('lists every vital sign', () => {
    for (const def of Object.values(VITAL_SIGNS)) expect(listed).toContain(def.label);
  });

  it('lists the kinds, states and nouns of a visit', () => {
    for (const text of [...Object.values(CLASS_LABELS), ...Object.values(STATUS_LABELS), ...Object.values(VISIT_NOUNS)]) {
      expect(listed).toContain(text);
    }
  });

  it("lists every text of the chart's lists that a screen draws", () => {
    for (const kind of LIST_ITEM_KINDS) {
      const copy = KIND_COPY[kind];
      const drawn = [
        copy.title,
        copy.textLabel,
        copy.textPlaceholder,
        copy.empty,
        copy.inactiveTitle,
        copy.markInactive,
        copy.markActive,
        copy.startDateLabel,
        copy.endDateLabel,
      ];
      for (const text of drawn) if (text) expect(listed).toContain(text);
    }
    // How bad an allergy is has its own meaning: "Moderate" alone is a patient's priority.
    for (const text of Object.values(SEVERITY_LABELS)) expect(listedWithMeaning).toContain(`${text}\u0000${SEVERITY}`);
  });

  it("lists a patient's statuses and priorities, and the kinds of account", () => {
    for (const text of PATIENT_STATUS_VALUES) expect(listed).toContain(text);
    // Marked plainly, as on the web: one translation row for both apps.
    for (const text of PATIENT_PRIORITY_VALUES) expect(listedWithMeaning).toContain(`${text}\u0000`);
    // The triage word too: listed once, with an entry in the stored-word guard's list.
    for (const text of Object.values(ACCOUNT_TYPE_WORDS)) expect(listed).toContain(text);
  });

  it('lists the role words of My cases', () => {
    for (const text of Object.values(ROLE_WORDS)) expect(listed).toContain(text);
    for (const text of Object.values(TEAM_ROLE_WORDS)) expect(listed).toContain(text);
  });

  it('holds no label twice', () => {
    expect(listedWithMeaning.size).toBe(LISTED_LABELS.length);
  });
});

describe('shown', () => {
  it('gives English back as it is', () => {
    expect(shown('Temperature')).toBe('Temperature');
    expect(shown('Hemoglobin {a}')).toBe('Hemoglobin {a}');
    expect(shown('')).toBe('');
    expect(shownInSentence('Blood pressure')).toBe('blood pressure');
  });

  it('gives the translation where there is one, and the stored text where there is none', () => {
    setLanguage('de', { Temperature: 'Temperatur' });
    expect(shown('Temperature')).toBe('Temperatur');
    expect(shown('Hemoglobin')).toBe('Hemoglobin');
    // A German noun keeps its capital inside a sentence.
    expect(shownInSentence('Temperature')).toBe('Temperatur');
  });

  it('prints a count with Latin digits and no grouping outside English', () => {
    setLanguage('ar', {});
    expect(countShown(12345)).toBe('12345');
  });
});

describe("sentences that name one of the chart's lists", () => {
  it('are in English what the verb and the noun gave before', () => {
    for (const kind of LIST_ITEM_KINDS) {
      const noun = KIND_COPY[kind].noun;
      expect(addItemLabel(kind)).toBe(`Add ${noun}`);
      expect(editItemLabel(kind)).toBe(`Edit ${noun}`);
      expect(removeItemQuestion(kind)).toBe(`Remove this ${noun}?`);
      expect(addAnotherLabel(kind)).toBe(`Add another ${noun}`);
    }
  });
});
