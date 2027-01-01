// packages/shared/src/demo/setupMissions.test.ts
import { describe, expect, test } from 'bun:test';
import { missionIdsLeftOut, missionsListedForSetup } from './setupMissions';

const AMMAN = '5a1e6a52-6f1a-5c0e-8a3b-111111111111';
const IRBID = '5a1e6a52-6f1a-5c0e-8a3b-222222222222';
const OWN = '7d0c2f4e-1a2b-4c3d-9e8f-333333333333';
const rows = [{ id: AMMAN, name: 'seeded' }, { id: OWN, name: 'a program a visitor made' }, { id: IRBID, name: 'seeded' }];

describe("a demo visitor's mission lists and the seeded (surgical) missions", () => {
  test("telehealth: the server's ids are left out; other missions stay, in their order", () => {
    const demo = { setup: 'telehealth' as const, leftOutMissions: [AMMAN, IRBID] };
    expect(missionIdsLeftOut(demo)).toEqual([AMMAN, IRBID]);
    expect(missionsListedForSetup(rows, demo)).toEqual([rows[1]]);
  });

  test('a surgical visitor, no answer, no list, or no demo: nothing is left out', () => {
    for (const demo of [
      { setup: 'surgical' as const, leftOutMissions: [AMMAN] },
      { setup: null, leftOutMissions: [AMMAN] },
      { leftOutMissions: [AMMAN] },
      { setup: 'telehealth' as const },
      null,
      undefined,
    ]) {
      expect(missionIdsLeftOut(demo)).toEqual([]);
      expect(missionsListedForSetup(rows, demo)).toEqual(rows);
    }
  });

  test('what is not an id is ignored, and the rows passed in are not changed', () => {
    const demo = { setup: 'telehealth' as const, leftOutMissions: [AMMAN, '', 7, null] as unknown as string[] };
    expect(missionIdsLeftOut(demo)).toEqual([AMMAN]);
    expect(missionIdsLeftOut({ setup: 'telehealth', leftOutMissions: 'x' as unknown as string[] })).toEqual([]);
    const copy = [...rows];
    missionsListedForSetup(rows, demo);
    expect(rows).toEqual(copy);
  });
});
