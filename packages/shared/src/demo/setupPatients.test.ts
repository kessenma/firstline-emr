// packages/shared/src/demo/setupPatients.test.ts
import { describe, expect, test } from 'bun:test';
import { DEMO_SETUPS } from './setup';
import { listedForSetup, patientIdsLeftOut, setupLeavesOutSeedCopies } from './setupPatients';

const COPY_1 = '0b1e6a52-6f1a-5c0e-8a3b-111111111111';
const COPY_2 = '0b1e6a52-6f1a-5c0e-8a3b-222222222222';
const OWN = '7d0c2f4e-1a2b-4c3d-9e8f-333333333333';
const rows = [{ id: COPY_1, name: 'seed copy' }, { id: OWN, name: 'own' }, { id: COPY_2, name: 'seed copy' }];

describe('a demo visitor\'s lists and the seeded (surgical) patients', () => {
  test('only telehealth leaves the seed copies out', () => {
    expect(DEMO_SETUPS.filter((s) => setupLeavesOutSeedCopies(s))).toEqual(['telehealth']);
    expect(setupLeavesOutSeedCopies(null)).toBe(false);
    expect(setupLeavesOutSeedCopies(undefined)).toBe(false);
  });

  test('telehealth: the server\'s ids are left out; the visitor\'s own patients stay', () => {
    const demo = { setup: 'telehealth' as const, leftOutPatients: [COPY_1, COPY_2] };
    expect(patientIdsLeftOut(demo)).toEqual([COPY_1, COPY_2]);
    expect(listedForSetup(rows, demo).map((r) => r.id)).toEqual([OWN]);
  });

  test('surgical, no answer, no list and no demo leave every row listed', () => {
    const ids = [COPY_1, COPY_2];
    for (const demo of [
      { setup: 'surgical' as const, leftOutPatients: ids },
      { setup: null, leftOutPatients: ids },
      { leftOutPatients: ids },
      { setup: 'telehealth' as const },
      null,
      undefined,
    ]) {
      expect(patientIdsLeftOut(demo)).toEqual([]);
      expect(listedForSetup(rows, demo)).toEqual(rows);
    }
  });

  test('anything in the list that is not an id is ignored', () => {
    const demo = { setup: 'telehealth' as const, leftOutPatients: [COPY_1, '', 42, null] as unknown as string[] };
    expect(patientIdsLeftOut(demo)).toEqual([COPY_1]);
    expect(patientIdsLeftOut({ setup: 'telehealth', leftOutPatients: 'x' as unknown as string[] })).toEqual([]);
  });

  test('the rows given are not changed', () => {
    const before = rows.map((r) => r.id);
    listedForSetup(rows, { setup: 'telehealth', leftOutPatients: [COPY_1] });
    expect(rows.map((r) => r.id)).toEqual(before);
  });
});
