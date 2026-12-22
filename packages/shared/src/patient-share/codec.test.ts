import { describe, expect, test } from 'bun:test';
import { buildPatientCardPayload, parsePatientCard, serializePatientCard } from './codec';

const source = {
  id: 'p1',
  firstName: 'Testa',
  lastName: 'Patientson',
  status: 'Pre-Op / Cleared',
  priority: 'High',
  specialties: ['Spine'],
  hospital: 'Made-up Hospital',
  chiefComplaint: 'Made-up complaint',
  diagnosis: 'Made-up diagnosis',
};

describe('patient card codec: no diagnosis', () => {
  test('a new card leaves the diagnosis out, even when the patient has one', () => {
    const card = buildPatientCardPayload(source);
    expect(card).not.toBeNull();
    expect(Object.keys(card!)).not.toContain('diagnosis');
    expect(serializePatientCard(card!)).not.toContain('Made-up diagnosis');
    expect(card!.chiefComplaint).toBe('Made-up complaint');
  });

  test('an older card that still holds a diagnosis is read without it', () => {
    const old = JSON.stringify({ ...source, patientId: 'p1', id: undefined });
    const card = parsePatientCard(old);
    expect(card?.patientId).toBe('p1');
    expect(card?.firstName).toBe('Testa');
    expect(Object.keys(card!)).not.toContain('diagnosis');
    expect(JSON.stringify(card)).not.toContain('Made-up diagnosis');
  });
});
