// Dates of birth must show the stored calendar day in every time zone (Mahmoud, born 10 January
// 1992, showed "January 9th" west of UTC). Runs in the process time zone: `pnpm test:tz` runs it
// with TZ=America/New_York and TZ=Asia/Amman (jest ignores a TZ change made inside a test).
import { ageFromDob, dobToLocalDate, localDateToDateOnly } from '@firstline/shared/patient-utils';
import { dobDisplay } from '../dobDisplay';

const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;

describe(`date of birth (TZ=${zone})`, () => {
  it.each([
    '1992-01-10 00:00:00Z', // synced from Postgres (space, as PowerSync sends it)
    '1992-01-10T00:00:00.000Z',
    '1992-01-10',
    '1992-01-09T22:00:00.000Z', // written by an older phone build in Amman
    '1992-01-10T05:00:00.000Z', // written by a browser in New York
  ])('chart and staff-chat card show January 10th for %s', (stored) => {
    // Q12: written with the month by name in English too (was "January 10th, 1992")
    expect(dobDisplay(stored)).toBe('10 Jan 1992');
  });

  it('the chart context date is local midnight of the same day', () => {
    const d = dobToLocalDate('1992-01-10 00:00:00Z')!;
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([1992, 0, 10, 0]);
    // and showing it again keeps the day
    expect(dobDisplay(d)).toBe('10 Jan 1992');
  });

  it('a date picked in the create form is saved as that calendar date and reopens the same', () => {
    const picked = new Date(1992, 0, 10); // the picker returns local midnight
    const saved = localDateToDateOnly(picked);
    expect(saved).toBe('1992-01-10');
    expect(dobToLocalDate(saved)!.getDate()).toBe(10);
  });

  it('age changes on the birthday, not a day early', () => {
    expect(ageFromDob('1992-01-10 00:00:00Z', new Date(2026, 0, 9))).toBe(33);
    expect(ageFromDob('1992-01-10 00:00:00Z', new Date(2026, 0, 10))).toBe(34);
  });

  it('no date of birth shows the fallback', () => {
    expect(dobDisplay(null)).toBe('N/A');
    expect(dobDisplay('', '—')).toBe('—');
  });
});
