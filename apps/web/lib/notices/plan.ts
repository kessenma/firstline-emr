// apps/web/lib/notices/plan.ts
// What `firstline notices send` sends, before anything is sent (notification-taps plan, D9).
// Pure: the route resolves the accounts and their records (send.ts), this decides per kind and
// account what goes and what is skipped and why, and send.ts sends what goes.
//
//   - a kind the command never sends (a live call's ring, the device test push, announcements)
//     is skipped once, for every account, with its reason (NOTICES_NEVER_SENT);
//   - `--kind all` leaves out the kinds an account's role would not get; a kind asked for by its
//     id goes anyway, marked `outsideRole`, so the phone's "only admins can open this" can be tried;
//   - a kind whose link needs a record the account lacks (a patient, a mission, a staff chat) is
//     skipped for that account, never sent with a made-up id that opens nothing.

import {
  NOTICES_NEED_HINTS,
  NOTICE_AUDIENCE,
  NOTICE_KIND_IDS,
  buildSample,
  neverSentReason,
  outsideRoleReason,
  receivesNotice,
  type NoticeKindId,
  type NoticeRole,
  type NoticesSkippedView,
  type SampleRefs,
} from "@firstline/shared/notifications";

export interface NoticeTarget extends NoticeRole {
  userId: string;
  email: string;
  /** The account's own records a sample may point at. */
  refs: SampleRefs;
}

export interface PlannedNotice {
  kind: NoticeKindId;
  target: NoticeTarget;
  /** The row's patient, if the kind is about one. */
  patientId: string | null;
  /** The link the notice opens (undefined: the kind stores none). */
  link: string | undefined;
  outsideRole: boolean;
}

export interface NoticePlan {
  send: PlannedNotice[];
  skipped: NoticesSkippedView[];
}

export function planNotices(asked: NoticeKindId | "all", targets: readonly NoticeTarget[]): NoticePlan {
  const kinds = asked === "all" ? NOTICE_KIND_IDS : [asked];
  const plan: NoticePlan = { send: [], skipped: [] };
  for (const kind of kinds) {
    const never = neverSentReason(kind);
    if (never) {
      plan.skipped.push({ kind, email: null, reason: never });
      continue;
    }
    for (const target of targets) {
      const fits = receivesNotice(kind, target);
      if (!fits && asked === "all") {
        plan.skipped.push({ kind, email: target.email, reason: outsideRoleReason(NOTICE_AUDIENCE[kind]) });
        continue;
      }
      const built = buildSample(kind, target.refs);
      if (!built.ok) {
        plan.skipped.push({ kind, email: target.email, reason: built.missing.map((need) => NOTICES_NEED_HINTS[need]).join("; ") });
        continue;
      }
      plan.send.push({ kind, target, patientId: built.patientId, link: built.link, outsideRole: !fits });
    }
  }
  return plan;
}
