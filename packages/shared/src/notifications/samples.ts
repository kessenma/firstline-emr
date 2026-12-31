// packages/shared/src/notifications/samples.ts
// Sample notices built from the catalog (docs/features/notification-taps/plan.md, D9 and D10):
// who of a test account or a demo visitor would get each kind, and the link values a sample
// needs from that person's own records. `firstline notices send` (apps/web/lib/notices) and the
// demo's per-visitor samples (apps/web/lib/demo/sampleNotices.ts) both read this, so the two
// can't disagree about which kinds fit a role or what a kind needs.
import { NOTICE_KIND_IDS, noticeKind, type NoticeKindId } from './catalog';

/** Who a kind of notice goes to, by role. `everyone`: any staff account can get it. */
export type NoticeAudience = 'everyone' | 'admins' | 'clinicians' | 'triage';

/** The parts of a role that decide which kinds a person gets. */
export interface NoticeRole {
  admin: boolean;
  kind: 'clinician' | 'triage';
}

/**
 * One line per kind, read from the catalog's `recipients`. A kind a whole role may get ("All
 * admins", "Triage staff") is that role; a kind that goes to the person something happened to
 * (their account, a mission they are on, a chat they are in) is `everyone`. The type check fails
 * when a kind is added to the catalog without a line here.
 */
export const NOTICE_AUDIENCE: Readonly<Record<NoticeKindId, NoticeAudience>> = {
  'admin.new_signup': 'admins',
  'admin.profile_update_request': 'admins',
  'admin.feedback': 'admins',
  'admin.two_factor_reset_request': 'admins',
  'admin.two_factor_reset_decided': 'admins',
  'admin.two_factor_policy_changed': 'admins',
  'admin.cli_key_expiry': 'admins',
  'admin.fhir_handover': 'admins',
  'admin.fhir_import_finished': 'admins',
  'admin.autosend_stuck': 'admins',
  'admin.push_problem': 'admins',
  'admin.medgemma_waited': 'admins',
  'admin.custom': 'everyone',
  'admin.announcement': 'everyone',
  'account.approved': 'everyone',
  'account.profile_update_approved': 'everyone',
  'account.profile_update_denied': 'everyone',
  'account.two_factor_again': 'everyone',
  'account.telegram_remind': 'everyone',
  'account.telegram_connected': 'everyone',
  'account.telegram_disconnected': 'everyone',
  'account.sign_in_denied': 'everyone',
  'mission.updated': 'everyone',
  'mission.member_added': 'everyone',
  'mission.member_removed': 'everyone',
  'mission.deleted': 'everyone',
  'mission.join_request_reviewed': 'everyone',
  'patient.created': 'triage',
  'patient.intake_form': 'triage',
  'patient.telegram_linked': 'everyone',
  'patient.specialty_case': 'clinicians',
  'patient.specialty_no_doctors': 'triage',
  'patient.prescription_cancelled': 'clinicians',
  'patient.telegram_message': 'everyone',
  'care_team.lead_conflict': 'clinicians',
  'care_team.lead_conflict_admin': 'admins',
  'care_team.lead_conflict_resolved': 'clinicians',
  'care_team.lead_request_accepted': 'clinicians',
  'care_team.lead_request_declined': 'clinicians',
  'messages.staff_message': 'everyone',
  'call.missed': 'everyone',
  'call.ringing': 'everyone',
  'call.stopped': 'everyone',
  'push.test': 'everyone',
  'case_list.put_on': 'clinicians',
  'case_list.taken_off': 'clinicians',
  'case_list.moved': 'clinicians',
  'case_list.cancelled': 'clinicians',
  'case_list.published': 'clinicians',
  'case_list.asked': 'clinicians',
  'case_list.left': 'clinicians',
  'case_list.call': 'clinicians',
  'case_list.call_taken': 'clinicians',
  'case_list.care_team_added': 'clinicians',
  'case_list.draft_unpublished': 'clinicians',
  'case_list.no_list_tomorrow': 'clinicians',
  'case_list.before_arrival': 'clinicians',
  'case_list.call_already_taken': 'clinicians',
  'anesthesia.request_asked': 'clinicians',
  'anesthesia.request_nobody_told': 'admins',
  'anesthesia.request_told_again': 'clinicians',
  'anesthesia.request_passed_up': 'clinicians',
  'anesthesia.request_taken': 'clinicians',
  'anesthesia.request_given_back': 'clinicians',
  'anesthesia.request_given_to': 'clinicians',
  'anesthesia.request_closed': 'clinicians',
  'anesthesia.request_withdrawn': 'clinicians',
  'anesthesia.lead_marked': 'clinicians',
  'anesthesia.list_changed': 'admins',
};

/** Whether a person of this role gets this kind of notice. */
export function receivesNotice(id: NoticeKindId, role: NoticeRole): boolean {
  const audience = NOTICE_AUDIENCE[id];
  if (audience === 'everyone') return true;
  if (audience === 'admins') return role.admin;
  if (audience === 'clinicians') return role.kind === 'clinician';
  return role.kind === 'triage';
}

/** Every kind a person of this role gets, in catalog order. */
export function noticeKindsFor(role: NoticeRole): NoticeKindId[] {
  return NOTICE_KIND_IDS.filter((id) => receivesNotice(id, role));
}

/** Records of the person's own that a sample may point at. */
export interface SampleRefs {
  /** A patient the person may open (a set's made-up patient, a visitor's copy). */
  patientId?: string | null;
  /** A mission of theirs. */
  missionId?: string | null;
  /** A staff chat they are in. */
  threadId?: string | null;
  /** An address for links that name a person (the two-factor reset pages). */
  email?: string | null;
}

export type SampleNeed = 'patient' | 'mission' | 'thread';

/**
 * Kinds whose link takes a patient but works without one (the patient list, or no link), as
 * their senders do when the patient isn't known.
 */
const PATIENT_OPTIONAL: ReadonlySet<NoticeKindId> = new Set(['patient.specialty_case', 'patient.telegram_message']);

/** What a kind's sample needs from the person's records, read from the sample's link values. */
export function sampleNeeds(id: NoticeKindId): SampleNeed[] {
  const params = noticeKind(id).sample.params;
  const needs: SampleNeed[] = [];
  if ('patientId' in params && !PATIENT_OPTIONAL.has(id)) needs.push('patient');
  if ('missionId' in params) needs.push('mission');
  if ('threadId' in params) needs.push('thread');
  return needs;
}

/** Why a kind can't be built from these records, in a few words. */
export const SAMPLE_NEED_REASONS: Readonly<Record<SampleNeed, string>> = {
  patient: 'needs a patient of the account\'s own',
  mission: 'needs a mission of the account\'s own',
  thread: 'needs a staff chat the account is in',
};

export type SampleBuild =
  | { ok: true; params: Record<string, unknown>; patientId: string | null; link: string | undefined }
  | { ok: false; missing: SampleNeed[] };

/**
 * The link values of a kind's sample with the person's own records in place of the catalog's
 * made-up ids, the patient the row is about, and the link. Refused when a record the link
 * needs is missing: a link to a made-up id would open nothing.
 */
export function buildSample(id: NoticeKindId, refs: SampleRefs): SampleBuild {
  const missing = sampleNeeds(id).filter((need) => !refs[need === 'patient' ? 'patientId' : need === 'mission' ? 'missionId' : 'threadId']);
  if (missing.length) return { ok: false, missing };
  const entry = noticeKind(id);
  const params: Record<string, unknown> = { ...entry.sample.params };
  let patientId: string | null = null;
  if ('patientId' in params) {
    patientId = refs.patientId ?? null;
    params.patientId = patientId;
  }
  if ('missionId' in params) params.missionId = refs.missionId;
  if ('threadId' in params) params.threadId = refs.threadId;
  if ('email' in params && refs.email) params.email = refs.email;
  return { ok: true, params, patientId, link: entry.link ? entry.link(params) : undefined };
}
