// apps/mobile/src/utils/anesthesia/caseMission.ts
// The mission a case started from a patient's chart goes on, from the rows this phone holds,
// so the start form asks (or says) the same thing with and without a connection. Pure.
//
// The rule itself is shared with the server (@firstline/shared/anesthesia caseMission.ts); this
// file only reads the phone's rows into what the rule takes:
//   * the patient's cases: the full rows of a chart the phone holds (`surgical_cases`) and the
//     slim rows of the case lists the person may read (`case_list`);
//   * the missions (`missions`, every approved account holds them);
//   * who is on which mission (`team_members`, current rows only).
// The phone decides no right here: the server decides what it stores.
import { missionChoiceForNewCase, type CaseMissionChoice, type CaseMissionFacts } from '@firstline/shared/anesthesia';
import { membershipByUser } from '../missionMembership';

type Row = Record<string, unknown>;

/** The patient's cases on the chart the phone holds. */
export const PATIENT_PLANS_SQL = 'SELECT mission_id, status, cancelled_at FROM surgical_cases WHERE patient_id = ?';
/** The patient's cases on the case lists the person may read (a chart the phone does not hold in full). */
export const PATIENT_LISTED_PLANS_SQL = 'SELECT mission_id, status, cancelled_at FROM case_list WHERE patient_id = ?';
/** Every mission, in the order My cases lists them. */
export const CASE_MISSIONS_SQL = 'SELECT id, name, status FROM missions ORDER BY start_date DESC, name';

const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v : null);

function plansFromRows(rows: readonly Row[] | null | undefined): CaseMissionFacts['patientCases'] {
  return (rows ?? []).map((r) => ({ missionId: text(r.mission_id), status: text(r.status), cancelledAt: text(r.cancelled_at) }));
}

/** What the shared rule reads, from the phone's rows. */
export function caseMissionFacts(input: {
  cases: readonly Row[] | null | undefined;
  listed: readonly Row[] | null | undefined;
  missions: readonly Row[] | null | undefined;
  members: readonly Row[] | null | undefined;
  /** Who is signed in. Null: on no mission. */
  userId: string | null;
}): CaseMissionFacts {
  const missions: CaseMissionFacts['missions'][number][] = [];
  for (const r of input.missions ?? []) {
    const id = text(r.id);
    if (id) missions.push({ id, name: text(r.name) ?? 'Mission', status: text(r.status) });
  }
  return {
    patientCases: [...plansFromRows(input.cases), ...plansFromRows(input.listed)],
    missions,
    memberOf: input.userId ? (membershipByUser(input.members).get(input.userId) ?? []) : [],
  };
}

/** The start form's question about the mission, from the phone's rows. */
export function caseMissionChoice(input: Parameters<typeof caseMissionFacts>[0]): CaseMissionChoice {
  return missionChoiceForNewCase(caseMissionFacts(input));
}
