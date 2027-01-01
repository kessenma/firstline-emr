import { demoPatientsPlace } from '../demoPatientsPlace';

describe('demoPatientsPlace', () => {
  it('puts the strip in the card list on a phone that has patients', () => {
    expect(demoPatientsPlace({ isTablet: false, showsEmptyState: false })).toBe('listHeader');
  });

  it('keeps the strip on screen when a phone shows the empty state (a new telehealth visitor)', () => {
    expect(demoPatientsPlace({ isTablet: false, showsEmptyState: true })).toBe('aboveContent');
  });

  it('keeps the strip above the table on a tablet, with or without patients', () => {
    expect(demoPatientsPlace({ isTablet: true, showsEmptyState: false })).toBe('aboveContent');
    expect(demoPatientsPlace({ isTablet: true, showsEmptyState: true })).toBe('aboveContent');
  });
});
