import { describe, expect, test } from 'bun:test';
import { explainPlan } from './explainPlan';
import { suggestPlan } from './suggest';

const P = (patientId: string, day: string, reasons: string[]) => ({ patientId, day, reasons, people: [] });

describe('explainPlan', () => {
  test('the sentence the plans worker asked for', () => {
    const s = explainPlan({
      placements: [
        P('a', '2027-01-04', ['Spread: least full day', '60 min: no minutes known', 'Youngest first']),
        P('b', '2027-01-05', ['Spread: least full day', 'Youngest first']),
        P('c', '2027-01-06', ['Spread: least full day', 'Youngest first']),
      ],
      misses: [{ patientId: 'd', reason: 'No Spine surgeon on this mission' }],
      patients: [
        { id: 'a', specialties: ['Ortho'] },
        { id: 'b', specialties: ['Ortho'] },
        { id: 'c', specialties: ['Ortho'] },
        { id: 'd', specialties: ['Spine'] },
      ],
      packing: 'spread',
    });
    expect(s).toBe('Youngest first in each room; Ortho cases spread over 3 days; 1 left waiting: no Spine surgeon on this mission.');
  });

  test('urgent, complex, surgeons left open and mixed reasons for waiting', () => {
    const s = explainPlan({
      placements: [
        P('a', '2027-01-04', ['Urgent: first day with time', 'Surgeon left open (no room team)']),
        P('b', '2027-01-04', ['Complex case: early in the trip', 'In the order planned']),
      ],
      misses: [
        { patientId: 'x', reason: 'Days full' },
        { patientId: 'y', reason: 'Days full' },
        { patientId: 'z', reason: 'Longer than a whole day (600 min)' },
      ],
      patients: [],
      packing: 'fill',
    });
    expect(s).toBe('1 urgent case on the first day with time; 1 complex case early in the trip; 1 case with the surgeon left open; 3 left waiting: 2 days full, 1 other reasons.');
  });

  test('fill names the first days; one day says so; nothing placed says nothing', () => {
    const patients = [
      { id: 'a', specialties: ['Plastics'] },
      { id: 'b', specialties: ['Plastics'] },
      { id: 'c', specialties: ['ENT'] },
      { id: 'd', specialties: ['ENT'] },
    ];
    const s = explainPlan({
      placements: [P('a', 'd1', ['First day with time']), P('b', 'd2', []), P('c', 'd1', []), P('d', 'd1', [])],
      misses: [],
      patients,
      packing: 'fill',
    });
    expect(s).toBe('ENT cases on one day; Plastics cases from the first days, over 2 days.');
    expect(explainPlan({ placements: [], misses: [], patients, packing: 'spread' })).toBe('');
    expect(explainPlan({ placements: [P('a', 'd1', [])], misses: [], patients: [], packing: 'spread' })).toBe('1 case placed.');
  });

  test('reads what suggestPlan writes', () => {
    const out = suggestPlan({
      pool: [
        { id: 'p1', dob: '2015-01-01', specialties: ['Ortho'] },
        { id: 'p2', dob: '2019-01-01', specialties: ['Ortho'] },
        { id: 'p3', dob: '2012-01-01', specialties: ['Ortho'] },
      ],
      existing: [],
      days: ['2027-01-04', '2027-01-05', '2027-01-06'],
      rooms: ['OR 1'],
      firstMissionDay: '2027-01-01',
      missionSurgeons: [{ userId: 's1', name: 'Sam Test', specialties: ['Ortho'] }],
    });
    const s = explainPlan({ placements: out.placements, misses: out.misses, patients: [{ id: 'p1', specialties: ['Ortho'] }, { id: 'p2', specialties: ['Ortho'] }, { id: 'p3', specialties: ['Ortho'] }], packing: 'spread' });
    expect(s.startsWith('Youngest first in each room; Ortho cases spread over')).toBe(true);
    expect(s.endsWith('.')).toBe(true);
  });
});
