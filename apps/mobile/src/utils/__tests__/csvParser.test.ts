import { CountriesList } from '@firstline/shared/constants';
import { CSV_HEADERS, VALID_COUNTRIES, parseCSV } from '../csvParser';

const header = CSV_HEADERS.join(',');

function row(overrides: Partial<Record<string, string>> = {}): string {
  const values: Record<string, string> = {
    firstName: 'Lina',
    lastName: 'Saleh',
    dob: '1991-03-04',
    gender: 'Female',
    language: 'Arabic',
    chiefComplaint: 'Knee pain',
    currentMeds: 'None',
    allergies: 'No allergies',
    city: 'Irbid',
    country: 'Jordan',
    phoneCountryCode: '+962',
    phoneNumber: '791234567',
    specialty: 'Spine',
    ...overrides,
  };
  return CSV_HEADERS.map((h) => values[h]).join(',');
}

describe('csvParser countries', () => {
  it('uses the shared country list', () => {
    expect(VALID_COUNTRIES).toEqual(CountriesList);
  });

  it('accepts Jordan', () => {
    const { rows, issues } = parseCSV(`${header}\n${row()}`);
    expect(issues.filter((i) => i.field === 'country')).toEqual([]);
    expect(rows[0].country).toBe('Jordan');
  });

  it('accepts every country the create-patient form offers', () => {
    for (const country of CountriesList) {
      const cell = country.includes(',') ? `"${country}"` : country;
      const { issues } = parseCSV(`${header}\n${row({ country: cell })}`);
      expect(issues.filter((i) => i.field === 'country')).toEqual([]);
    }
  });

  it('still flags an unknown country', () => {
    const { issues } = parseCSV(`${header}\n${row({ country: 'Atlantis' })}`);
    expect(issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'country', type: 'error', originalValue: 'Atlantis' }),
      ]),
    );
  });
});

describe('csvParser cells (RFC 4180)', () => {
  it('reads a quoted cell with a line break as one cell of one row', () => {
    const text = `${header}\n${row({ chiefComplaint: '"Knee pain\nsince March, worse at night"' })}\n${row({ firstName: 'Omar' })}`;
    const { rows } = parseCSV(text);
    expect(rows).toHaveLength(2);
    expect(rows[0].chiefComplaint).toBe('Knee pain\nsince March, worse at night');
    expect(rows[1].firstName).toBe('Omar');
    // Spreadsheet row numbers: header is row 1, the multi-line row is row 2.
    expect(rows.map((r) => r.id)).toEqual([2, 3]);
  });

  it('reads escaped quotes and CRLF files', () => {
    const text = `${header}\r\n${row({ currentMeds: '"Ibuprofen ""400"" mg"' })}\r\n`;
    const { rows } = parseCSV(text);
    expect(rows).toHaveLength(1);
    expect(rows[0].currentMeds).toBe('Ibuprofen "400" mg');
    expect(rows[0].specialty).toBe('Spine');
  });

  it('reports the spreadsheet row when a row has the wrong number of cells', () => {
    const text = `${header}\n${row({ chiefComplaint: '"a\nb"' })}\nonly,three,cells`;
    expect(() => parseCSV(text)).toThrow('Row 3 has 3 columns, expected 13');
  });

  it('builds the phone object from its two columns', () => {
    const { rows } = parseCSV(`${header}\n${row()}`);
    expect(rows[0].phone).toEqual({ countryCode: '+962', phoneNumber: '791234567' });
  });
});
