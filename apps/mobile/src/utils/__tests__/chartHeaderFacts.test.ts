// What the chart header says besides the name (design-system Phase 4b): age/sex and the
// allergy line and marker. Allergies are never cut off; a missing marker must mean "no
// allergies recorded as present", never "couldn't read".
import { NO_KNOWN_ALLERGIES, type ListItemRow } from '@firstline/shared/clinical';
import { FSI, LRI, PDI, setActiveI18n, setLanguage, stripIsolates } from '@firstline/shared/i18n';
import { allergyLine, allergyMarker, ageSexFacts, chartAllergies } from '../chartHeaderFacts';

const TODAY = new Date(2026, 11, 27);

function allergy(text: string, extra: Partial<ListItemRow> = {}): ListItemRow {
  return {
    id: `a-${text}`,
    patientId: 'p1',
    kind: 'allergy',
    text,
    status: 'active',
    ...extra,
  } as ListItemRow;
}
const NKA = allergy(NO_KNOWN_ALLERGIES.text, {
  codeSystem: NO_KNOWN_ALLERGIES.codeSystem,
  code: NO_KNOWN_ALLERGIES.code,
});

describe('ageSexFacts', () => {
  it('age in years and sex, long, short and spoken', () => {
    expect(ageSexFacts(new Date(1992, 0, 10), 'Female', TODAY)).toEqual({
      long: '34 y · Female',
      short: '34 y · F',
      spoken: '34 years, Female',
    });
  });

  it('counts the birthday on the calendar date', () => {
    expect(ageSexFacts(new Date(1990, 11, 27), 'Male', TODAY)?.short).toBe('36 y · M');
    expect(ageSexFacts(new Date(1990, 11, 28), 'Male', TODAY)?.short).toBe('35 y · M');
  });

  it('babies under one year', () => {
    expect(ageSexFacts(new Date(2026, 5, 1), 'Male', TODAY)?.long).toBe('under 1 y · Male');
    expect(ageSexFacts(new Date(2025, 11, 1), '', TODAY)?.spoken).toBe('1 year');
  });

  it('sexes other than male/female stay as written', () => {
    expect(ageSexFacts(new Date(1980, 0, 1), 'Other', TODAY)?.short).toBe('46 y · Other');
  });

  it('only what is known; null when nothing is', () => {
    expect(ageSexFacts(null, 'Female', TODAY)?.long).toBe('Female');
    expect(ageSexFacts(new Date(1980, 0, 1), '', TODAY)?.long).toBe('46 y');
    expect(ageSexFacts(null, 'Not Selected', TODAY)).toBeNull();
    expect(ageSexFacts(undefined, undefined, TODAY)).toBeNull();
  });
});

describe('chartAllergies', () => {
  it('lists every active allergy with its severity, in order, never shortened', () => {
    const items = [
      allergy('Penicillin', { severity: 'severe' }),
      allergy('Latex'),
      allergy('Old one', { status: 'inactive' }),
      allergy('Sulfonamide antibiotics with a long name', { severity: 'mild' }),
    ];
    const a = chartAllergies(items, false, null);
    expect(a).toEqual({
      kind: 'allergies',
      names: ['Penicillin (severe)', 'Latex', 'Sulfonamide antibiotics with a long name (mild)'],
      line: 'Penicillin (severe), Latex, Sulfonamide antibiotics with a long name (mild)',
    });
    expect(allergyLine(a)).toBe(
      'Allergies: Penicillin (severe), Latex, Sulfonamide antibiotics with a long name (mild)',
    );
    expect(allergyMarker(a)).toEqual({
      text: '3 allergies',
      spoken: 'Allergies: Penicillin (severe), Latex, Sulfonamide antibiotics with a long name (mild)',
    });
  });

  it('one allergy', () => {
    expect(allergyMarker(chartAllergies([allergy('Latex')], false, null))?.text).toBe('1 allergy');
  });

  it('no known allergies: a line, no marker', () => {
    const a = chartAllergies([NKA], false, null);
    expect(a.kind).toBe('none-known');
    expect(allergyLine(a)).toBe('No known allergies');
    expect(allergyMarker(a)).toBeNull();
  });

  it('nothing recorded: a line, no marker', () => {
    const a = chartAllergies([], false, null);
    expect(allergyLine(a)).toBe('Allergies not recorded');
    expect(allergyMarker(a)).toBeNull();
  });

  it('a list that could not be read is marked, never shown as no allergies', () => {
    const a = chartAllergies([], false, 'SQLITE_ERROR');
    expect(a.kind).toBe('unreadable');
    expect(allergyLine(a)).toMatch(/couldn't read/);
    expect(allergyMarker(a)?.text).toBe('Allergies?');
  });

  it('while loading: nothing yet, unless allergies already arrived', () => {
    expect(allergyLine(chartAllergies([], true, null))).toBeNull();
    expect(allergyMarker(chartAllergies([], true, null))).toBeNull();
    expect(chartAllergies([allergy('Latex')], true, null).kind).toBe('allergies');
  });
});

// Stand-in catalog: the words of this file in Arabic.
const AR = {
  '{age} y': '{age} سنة',
  Male: 'ذكر',
  'M\u241fsex, short': 'ذ',
  'Allergies: {list}': 'الحساسية: {list}',
};
const RLM = '\u200F';

describe('the header line on an Arabic screen', () => {
  afterEach(() => {
    setActiveI18n(null);
  });

  it('each part is its own run, the line starts right to left, the words are Arabic', () => {
    setLanguage('ar', AR);
    const facts = ageSexFacts(new Date(1992, 0, 10), 'Male', TODAY)!;
    expect(facts.long.startsWith(RLM)).toBe(true);
    expect(stripIsolates(facts.long.slice(1))).toBe('34 سنة · ذكر');
    // "34 سنة" and "ذكر" are separate runs, so the separator stays between them.
    expect(facts.long.slice(1).split(' · ').every((p) => p.startsWith(FSI) && p.endsWith(PDI))).toBe(true);
    expect(stripIsolates(facts.short.slice(1))).toBe('34 سنة · ذ');
  });

  it('a sex written another way stays as written, held left to right', () => {
    setLanguage('ar', AR);
    const facts = ageSexFacts(null, 'Nonbinary', TODAY)!;
    expect(facts.long).toBe(`${RLM}${LRI}Nonbinary${PDI}`);
  });

  it('the allergy line in Arabic keeps the typed names as one run', () => {
    setLanguage('ar', AR);
    const a = chartAllergies([allergy('Penicillin'), allergy('Latex')], false, null);
    expect(allergyLine(a)).toBe(`الحساسية: ${LRI}Penicillin, Latex${PDI}`);
  });
});
