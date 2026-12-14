import { describe, expect, test } from 'bun:test';
import { cardSummaryLines } from './summary';

describe('cardSummaryLines', () => {
  test('status, priority, hospital and specialties; no clinical text', () => {
    const lines = cardSummaryLines({
      patientId: 'p1',
      firstName: 'Testa',
      lastName: 'Patientson',
      status: 'Pre-Op / Cleared',
      priority: 'Not Selected',
      specialties: ['Cardiology', 'Spine'],
      hospital: 'Made-up Hospital',
      chiefComplaint: 'Made-up complaint',
      diagnosis: 'Made-up diagnosis',
    });
    expect(lines).toEqual(['Pre-Op / Cleared · Made-up Hospital', 'Specialties: Cardiology, Spine']);
    expect(lines.join(' ')).not.toContain('Made-up complaint');
  });
});
