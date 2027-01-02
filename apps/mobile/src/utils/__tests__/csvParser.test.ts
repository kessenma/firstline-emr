import { NO_KNOWN_ALLERGIES } from '@firstline/shared/clinical';
import { CSV_HEADERS, CSV_TEMPLATE_COLUMNS, csvRowPayload, parseCSV, TEMPLATE_DATA } from '../csvParser';
import { TELEHEALTH_STATUSES } from '@firstline/shared/patient';

const HEADER =
  'firstName,lastName,dob,gender,language,chiefComplaint,currentMeds,allergies,city,country,phoneCountryCode,phoneNumber,specialty';

function csv(...rows: string[]): string {
  return [HEADER, ...rows].join('\n');
}

function row(currentMeds: string, allergies: string): string {
  return `Test,Patient,1990-01-15,Male,English,Cough,${currentMeds},${allergies},Testville,Palestine - Gaza,+970,591234567,Spine`;
}

describe('parseCSV', () => {
  it('keeps the medicines and allergies cells as typed', () => {
    const { rows } = parseCSV(csv(row('Ibuprofen; Paracetamol', 'Penicillin')));
    expect(rows[0].currentMeds).toBe('Ibuprofen; Paracetamol');
    expect(rows[0].allergies).toBe('Penicillin');
  });

  it('an empty allergies cell stays empty (no "Unknown")', () => {
    const { rows } = parseCSV(csv(row('', '')));
    expect(rows[0].allergies).toBe('');
    expect(rows[0].currentMeds).toBe('');
  });

  it('reads CRLF files', () => {
    const { rows } = parseCSV(csv(row('Aspirin', 'No allergies')).replace(/\n/g, '\r\n'));
    expect(rows).toHaveLength(1);
    expect(rows[0].allergies).toBe('No allergies');
  });

  it('the template parses without errors', () => {
    const { rows, issues } = parseCSV(TEMPLATE_DATA);
    expect(rows).toHaveLength(2);
    expect(issues.filter((i) => i.type === 'error')).toEqual([]);
  });
});

describe('csvRowPayload', () => {
  const payloadOf = (meds: string, allergies: string) => csvRowPayload(parseCSV(csv(row(meds, allergies))).rows[0]);

  it('sends listItems and never the old text fields', () => {
    const body = payloadOf('Aspirin', 'Penicillin');
    expect(body).not.toHaveProperty('currentMeds');
    expect(body).not.toHaveProperty('allergies');
    expect(body.listItems).toEqual([
      { kind: 'allergy', text: 'Penicillin', status: 'active' },
      { kind: 'medication', text: 'Aspirin', status: 'active' },
    ]);
    expect(body.firstName).toBe('Test');
  });

  it('two medicines in one cell give two rows, an empty allergies cell gives none', () => {
    const body = payloadOf('Ibuprofen; Paracetamol', '');
    expect(body.listItems).toEqual([
      { kind: 'medication', text: 'Ibuprofen', status: 'active' },
      { kind: 'medication', text: 'Paracetamol', status: 'active' },
    ]);
  });

  it('"None" medicines and an empty allergies cell send no listItems at all', () => {
    expect(payloadOf('None', '')).not.toHaveProperty('listItems');
  });

  it('"No allergies" sends the no-known-allergies row', () => {
    const body = payloadOf('None', 'No allergies');
    expect(body.listItems).toEqual([
      expect.objectContaining({ kind: 'allergy', code: NO_KNOWN_ALLERGIES.code, text: NO_KNOWN_ALLERGIES.text }),
    ]);
  });

  it('the template rows give the documented rows', () => {
    const [a, b] = parseCSV(TEMPLATE_DATA).rows.map(csvRowPayload);
    expect((a.listItems as { kind: string; text: string }[]).map((i) => [i.kind, i.text])).toEqual([
      ['problem', 'Asthma'],
      ['surgery', 'Appendectomy'],
      ['family_history', 'Diabetes (father)'],
      ['family_history', 'Hypertension (mother)'],
      ['allergy', 'Penicillin'],
      ['medication', 'Ibuprofen'],
      ['medication', 'Paracetamol'],
    ]);
    expect((b.listItems as { code?: string }[]).map((i) => i.code)).toEqual([NO_KNOWN_ALLERGIES.code]);
  });
});

describe('problems, surgeries and family history columns (Q67)', () => {
  const NEW_HEADER = CSV_TEMPLATE_COLUMNS.join(',');
  const newRow = (problems: string, surgeries: string, famhx: string) =>
    `Test,Patient,1990-01-15,Male,English,Cough,${problems},${surgeries},${famhx},,,Testville,Palestine - Gaza,+970,591234567,Spine`;

  it('the template has the three columns, and they are optional', () => {
    expect(TEMPLATE_DATA.split('\n')[0]).toBe(NEW_HEADER);
    expect(CSV_HEADERS).not.toContain('problems');
    expect(CSV_HEADERS).not.toContain('familyHistory');
  });

  it('keeps the cells as typed and sends one row per item, split on ";"', () => {
    const { rows } = parseCSV([NEW_HEADER, newRow('Asthma; Gout', 'Appendectomy', 'Diabetes (father)')].join('\n'));
    expect(rows[0].problems).toBe('Asthma; Gout');
    const body = csvRowPayload(rows[0]);
    expect(body).not.toHaveProperty('pmhx');
    expect(body).not.toHaveProperty('problems');
    expect(body.listItems).toEqual([
      { kind: 'problem', text: 'Asthma', status: 'active' },
      { kind: 'problem', text: 'Gout', status: 'active' },
      { kind: 'surgery', text: 'Appendectomy', status: 'active' },
      { kind: 'family_history', text: 'Diabetes (father)', status: 'active' },
    ]);
  });

  it('empty or "None" history cells send nothing', () => {
    const { rows } = parseCSV([NEW_HEADER, newRow('', 'None', '-')].join('\n'));
    expect(csvRowPayload(rows[0])).not.toHaveProperty('listItems');
  });

  it('a file from the older template still loads, with empty history cells', () => {
    const { rows } = parseCSV(csv(row('Aspirin', '')));
    expect([rows[0].problems, rows[0].surgeries, rows[0].familyHistory]).toEqual(['', '', '']);
  });
});

describe("the organization's status set and specialty names (org-modules D5, D7, Phase 5)", () => {
  const telehealthRow = (specialty: string) =>
    `Test,Patient,1990-01-15,Female,English,Low mood,,,Testville,Palestine - Gaza,+970,591234567,${specialty}`;

  it('starts every row at the surgical default when no set is given, as before', () => {
    const { rows } = parseCSV(csv(row('', '')));
    expect(rows[0].status).toBe('Pre-Op / Not Cleared');
    expect(csvRowPayload(rows[0]).status).toBe('Pre-Op / Not Cleared');
  });

  it('starts every row at New in a telehealth organization', () => {
    const { rows } = parseCSV(csv(telehealthRow('Psychiatry')), {
      statusSet: TELEHEALTH_STATUSES,
      specialtyNames: ['Family medicine', 'Psychiatry'],
    });
    expect(rows[0].status).toBe('New');
    expect(rows[0].specialty).toBe('Psychiatry');
    expect(csvRowPayload(rows[0])).toMatchObject({ status: 'New', specialty: 'Psychiatry' });
  });

  it("flags a specialty the organization doesn't offer", () => {
    const { issues } = parseCSV(csv(telehealthRow('Spine')), {
      statusSet: TELEHEALTH_STATUSES,
      specialtyNames: ['Family medicine', 'Psychiatry'],
    });
    expect(issues.some((i) => i.field === 'specialty' && i.originalValue === 'Spine')).toBe(true);
  });
});
