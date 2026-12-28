// Docs: https://docs.firstline.care/clinicians/mobile-app/
// apps/mobile/src/utils/myCases/noticeTarget.ts
// Where a case-list notice opens (contract: Notices, `pushData: { type: 'case_list', kind,
// missionId, day? }`; the local draft reminder uses the same data). Pure.

import { isValidDay, ORG_SCOPE, type CaseNoticeKind } from '@firstline/shared/my-cases';

/** Notices for planners: they open the mission's Theatre list on the notice's day. */
const PLANNER_KINDS: ReadonlySet<CaseNoticeKind> = new Set<CaseNoticeKind>([
  'draft_unpublished',
  'no_list_tomorrow',
  'before_arrival',
  'asked',
  'left',
]);

export type CaseNoticeTarget =
  | { screen: 'TheatreList'; params: { missionId: string | null; day?: string } }
  | { screen: 'MyCases'; params: { day?: string } | undefined };

export function caseNoticeTarget(data: Record<string, unknown>): CaseNoticeTarget {
  const kind = typeof data.kind === 'string' ? (data.kind as CaseNoticeKind) : null;
  const day = isValidDay(data.day) ? data.day : undefined;
  if (kind && PLANNER_KINDS.has(kind)) {
    const m = typeof data.missionId === 'string' && data.missionId !== '' && data.missionId !== ORG_SCOPE ? data.missionId : null;
    return { screen: 'TheatreList', params: { missionId: m, ...(day ? { day } : {}) } };
  }
  return { screen: 'MyCases', params: day ? { day } : undefined };
}
