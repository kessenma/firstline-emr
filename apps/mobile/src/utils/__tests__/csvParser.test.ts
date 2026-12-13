import { NO_KNOWN_ALLERGIES } from '@firstline/shared/clinical';
import { csvRowPayload, parseCSV, TEMPLATE_DATA } from '../csvParser';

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
    expect((a.listItems as { text: string }[]).map((i) => i.text)).toEqual(['Penicillin', 'Ibuprofen', 'Paracetamol']);
    expect((b.listItems as { code?: string }[]).map((i) => i.code)).toEqual([NO_KNOWN_ALLERGIES.code]);
  });
});
