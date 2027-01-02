// Docs: https://docs.firstline.care/developers/notifications/
// packages/shared/src/notifications/catalog.ts
// Every kind of notice the server sends, in one list (docs/features/notification-taps/plan.md, D1).
// One entry per kind: the `notifications.type` it is stored with, the push `data.type`, who gets
// it, where a tap goes (`opens`, Kyle's Q4 picks in the plan's Flows table), how its link is
// built, and a made-up sample for tests, the command line and the demo.
//
// A new kind of notice is a new entry here first. Senders take their link from `noticeLink`
// and their push type from the entry; the developer page's kind table is generated from this
// list (scripts/notice-kinds-doc.ts) and a test fails when the page is behind.
import type { CaseNoticeKind } from '../my-cases/api';
import type { ModuleKey } from '../modules';
import { noticeLinks } from './links';

/** `notifications.type` (apps/web/db/schema/notifications.ts; a web test keeps the two equal). */
export const NOTICE_ROW_TYPES = [
  'message',
  'alert',
  'profile_update_approved',
  'profile_update_denied',
  'profile_update_request',
  'patient_update',
  'system_notification',
  'new_user_signup',
  'specialty_no_clinicians',
  'missed_call',
] as const;
export type NoticeRowType = (typeof NOTICE_ROW_TYPES)[number];

/**
 * The type of "a patient was given a specialty nobody holds". The cutover renamed the stored
 * value (plan docs/features/specialties-and-demo-entry, D22). A phone may still hold a row
 * under the name from before until its one download, so a reader asks this and never
 * compares with one name. Nothing is written under the old name.
 */
export const SPECIALTY_NO_CLINICIANS_TYPE = 'specialty_no_clinicians' satisfies NoticeRowType;
export const SPECIALTY_NO_CLINICIANS_TYPE_BEFORE = 'specialty_no_doctors';
export function isSpecialtyNoCliniciansType(type: unknown): boolean {
  return type === SPECIALTY_NO_CLINICIANS_TYPE || type === SPECIALTY_NO_CLINICIANS_TYPE_BEFORE;
}

/** `notifications.category`: which of a person's notification settings applies outside the app. */
export const NOTICE_CATEGORIES = [
  'internal_message',
  'patient_message',
  'patient_action',
  'call',
  'missed_call',
  'case_list',
] as const;
export type NoticeCategory = (typeof NOTICE_CATEGORIES)[number];

/** Quick sheets on the phone (plan D5). */
export type NoticeSheet =
  | 'newSignups'
  | 'unassignedPatient'
  | 'onboarding'
  | 'announcement'
  | 'feedback'
  | 'mission'
  | 'account';

/** Full screens on the phone. */
export type NoticeScreen = 'PatientChart' | 'MyCases' | 'Messages' | 'AdminSection' | 'Profile' | 'Call' | 'AnesthesiaSettings';

/**
 * What a tap on the phone opens: a sheet, a screen, the web (a sheet with an Open on the web
 * button, plan Q5), the Notifications list, or nothing (a notice nobody taps, such as a call
 * that stopped ringing).
 */
export type NoticeOpens = `sheet:${NoticeSheet}` | `screen:${NoticeScreen}` | 'web' | 'list' | 'none';

/**
 * Where the notice lives: a `notifications` row (with a `user_notifications` row per person),
 * an `admin_notifications` row (announcements), or nowhere (push or a call ring only).
 */
export type NoticeStore = 'notifications' | 'admin_notifications' | 'push_only';

type NoParams = Record<string, never>;

export interface NoticeKind<P extends object = NoParams> {
  /** What makes the server send it, in a few plain words. */
  about: string;
  store: NoticeStore;
  /** `notifications.type`; null when nothing is stored in `notifications`. */
  rowType: NoticeRowType | null;
  /** Push `data.type`; null when it is never pushed. */
  pushDataType: string | null;
  category: NoticeCategory | null;
  /**
   * The organization module the notice belongs to (docs/features/org-modules/README.md, D12):
   * while that module is off the server doesn't send it. Missing: core, always sent.
   */
  module?: ModuleKey;
  /** Who gets it, in short text. */
  recipients: string;
  opens: NoticeOpens;
  /** Where it goes for an admin when that differs from `opens`. */
  opensForAdmins?: NoticeOpens;
  /** The web path stored as `redirectTo`; null when the sender stores none. */
  link: ((params: P) => string | undefined) | null;
  /** Made-up values for tests, the command line and the demo. */
  sample: { params: NoInfer<P>; message: string };
}

function kind<P extends object = NoParams>(k: NoticeKind<P>): NoticeKind<P> {
  return k;
}

/** Made-up ids for samples. Never ids of real rows. */
export const SAMPLE_IDS = {
  patient: '00000000-0000-4000-8000-00000000a001',
  mission: '00000000-0000-4000-8000-00000000a002',
  thread: '00000000-0000-4000-8000-00000000a003',
} as const;
const SAMPLE_EMAIL = 'sara@demo.firstline.local';

const patientParams = { patientId: SAMPLE_IDS.patient };
const patientLink = (p: { patientId: string }) => noticeLinks.patient(p.patientId);

/** My cases notices: one kind per `pushData.kind` (CASE_NOTICE_KINDS), all opening My cases. */
function caseList(about: string, recipients: string, message: string, module: ModuleKey = 'surgery'): NoticeKind {
  return kind({
    about,
    store: 'notifications',
    rowType: 'patient_update',
    pushDataType: 'case_list',
    category: 'case_list',
    module,
    recipients,
    opens: 'screen:MyCases',
    link: () => noticeLinks.myCases(),
    sample: { params: {}, message },
  });
}

/**
 * Anesthesia request notices (round 2): case-list notices too, opening My cases, in the
 * anesthesia record's module (which needs surgery).
 */
function anesthesia(about: string, recipients: string, message: string): NoticeKind {
  return caseList(about, recipients, message, 'anesthesia_record');
}

/** Notices about the person's own account, shown in the phone's account sheet. */
function account(
  about: string,
  recipients: string,
  message: string,
  push: { rowType?: NoticeRowType; pushDataType: string | null },
): NoticeKind {
  return kind({
    about,
    store: 'notifications',
    rowType: push.rowType ?? 'system_notification',
    pushDataType: push.pushDataType,
    category: null,
    recipients,
    opens: 'sheet:account',
    link: () => noticeLinks.myProfile(),
    sample: { params: {}, message },
  });
}

/** Admin tasks that open the admin dashboard with no section (`/admin`). */
function adminTask(about: string, message: string, pushDataType: string | null): NoticeKind {
  return kind({
    about,
    store: 'notifications',
    rowType: 'system_notification',
    pushDataType,
    category: null,
    recipients: 'All admins',
    opens: 'screen:AdminSection',
    link: () => noticeLinks.admin(),
    sample: { params: {}, message },
  });
}

export const NOTICE_KINDS = {
  // ── Admin tasks ──
  'admin.new_signup': kind({
    about: 'Someone signs up and waits for approval',
    store: 'notifications',
    rowType: 'new_user_signup',
    pushDataType: 'new_user_signup',
    category: null,
    recipients: 'All admins',
    opens: 'sheet:newSignups',
    link: () => noticeLinks.adminSection('new-signups'),
    sample: { params: {}, message: 'New Clinician signup: Nadia Fares (nadia@demo.firstline.local)' },
  }),
  'admin.profile_update_request': kind({
    about: 'Someone asks to change a profile field',
    store: 'notifications',
    rowType: 'profile_update_request',
    pushDataType: null,
    category: null,
    recipients: 'All admins',
    opens: 'screen:AdminSection',
    link: () => noticeLinks.adminSection('profile-update-requests'),
    sample: { params: {}, message: 'Nadia Fares (nadia@demo.firstline.local) has requested to update their Phone to: +1 555 0100' },
  }),
  'admin.feedback': kind({
    about: 'Someone sends feedback or a bug report',
    store: 'notifications',
    rowType: 'alert',
    pushDataType: 'alert',
    category: null,
    recipients: 'All admins',
    opens: 'sheet:feedback',
    link: () => noticeLinks.adminSection('user-feedback'),
    sample: { params: {}, message: 'New bug report from nadia@demo.firstline.local: "The list does not scroll"' },
  }),
  'admin.two_factor_reset_request': kind({
    about: 'An admin asks for a two-factor reset that needs a second admin',
    store: 'notifications',
    rowType: 'system_notification',
    pushDataType: 'two_factor_reset_request',
    category: null,
    recipients: 'Other admins (not the asker, not the person)',
    opens: 'screen:AdminSection',
    link: (p: { email: string }) => noticeLinks.adminSection('password-reset', { email: p.email }),
    sample: { params: { email: SAMPLE_EMAIL }, message: 'Omar asks to reset two-factor sign-in for Sara Haddad.' },
  }),
  'admin.two_factor_reset_decided': kind({
    about: 'A second admin approves or declines a two-factor reset',
    store: 'notifications',
    rowType: 'system_notification',
    pushDataType: 'two_factor_reset_decided',
    category: null,
    recipients: 'The admin who asked',
    opens: 'screen:AdminSection',
    link: (p: { email: string }) => noticeLinks.adminSection('password-reset', { email: p.email }),
    sample: { params: { email: SAMPLE_EMAIL }, message: 'Amira approved your reset for Sara Haddad.' },
  }),
  'admin.two_factor_policy_changed': kind({
    about: 'An admin changes who may reset two-factor sign-in',
    store: 'notifications',
    rowType: 'system_notification',
    pushDataType: 'system_notification',
    category: null,
    recipients: 'Other admins',
    opens: 'screen:AdminSection',
    link: () => noticeLinks.adminSection('organization-profile'),
    sample: { params: {}, message: 'Omar changed who may reset two-factor sign-in to: two admins.' },
  }),
  'admin.cli_key_expiry': adminTask(
    'A command-line key expires soon or has expired',
    'The command-line key "nightly import" expires in 3 days.',
    'system_notification',
  ),
  'admin.fhir_handover': adminTask(
    'An import or pull waits for an admin to confirm it',
    'An import waits for an admin: 2 patients may already be here.',
    'system_notification',
  ),
  'admin.fhir_import_finished': adminTask('A FHIR file import finished', 'Import finished: 12 patients added.', 'system_notification'),
  'admin.autosend_stuck': adminTask(
    'Sending to OpenEMR has stopped working',
    'Sending to OpenEMR has failed for an hour.',
    'system_notification',
  ),
  'admin.push_problem': adminTask(
    'iPhone push stopped working (in the app only)',
    'iPhone push is not working: the push gateway does not answer.',
    null,
  ),
  'admin.medgemma_waited': kind({
    about: 'A MedGemma batch on this server waited for free memory (once a day, in the app only)',
    store: 'notifications',
    rowType: 'system_notification',
    pushDataType: null,
    category: null,
    recipients: 'All admins',
    opens: 'screen:AdminSection',
    // The phone has no MedGemma admin section (ADMIN_SECTIONS onPhone 'none'): an admin's tap
    // opens the sheet with Open on the web at the MedGemma section, where the admin can act.
    opensForAdmins: 'web',
    link: () => noticeLinks.adminSection('medgemma'),
    sample: { params: {}, message: 'MedGemma waited: 2 GB free, it needs 4.' },
  }),
  'admin.custom': kind({
    about: 'An admin tool writes a notice by hand (any type, its own link)',
    store: 'notifications',
    rowType: 'message',
    pushDataType: null,
    category: null,
    recipients: 'The people named in the request',
    opens: 'list',
    link: null,
    sample: { params: {}, message: 'A notice written by an admin tool.' },
  }),
  'admin.announcement': kind({
    about: 'An admin sends an announcement, alert or reminder',
    store: 'admin_notifications',
    rowType: null,
    pushDataType: 'admin_notification',
    category: null,
    recipients: 'Everyone of the roles the admin picked',
    opens: 'sheet:announcement',
    link: () => noticeLinks.adminNotifications(),
    sample: { params: {}, message: 'Surgery lists for day 3 are final.' },
  }),

  // ── The person's account ──
  'account.approved': kind({
    about: 'An admin approves a new account',
    store: 'notifications',
    rowType: 'system_notification',
    pushDataType: 'account_approved',
    category: null,
    recipients: 'The people approved',
    opens: 'sheet:onboarding',
    link: null,
    sample: { params: {}, message: 'Your Firstline Demo Clinic account has been approved. You can now access the app.' },
  }),
  'account.profile_update_approved': account(
    'An admin approves a profile change',
    'The person who asked',
    'Your request to update your Phone to "+1 555 0100" has been approved by Amira Saleh.',
    { rowType: 'profile_update_approved', pushDataType: null },
  ),
  'account.profile_update_denied': account(
    'An admin denies a profile change',
    'The person who asked',
    'Your request to update your Phone to "+1 555 0100" has been denied by Amira Saleh.',
    { rowType: 'profile_update_denied', pushDataType: null },
  ),
  'account.two_factor_again': kind({
    about: 'The time to set up two-factor sign-in again is almost over',
    store: 'notifications',
    rowType: 'system_notification',
    pushDataType: 'system_notification',
    category: null,
    recipients: 'The person',
    opens: 'sheet:account',
    link: () => noticeLinks.myProfileTwoFactorAgain(),
    sample: { params: {}, message: 'Set up two-factor sign-in again by tomorrow.' },
  }),
  'account.telegram_remind': account(
    'An admin reminds people to connect Telegram (in the app only)',
    'People an admin picked who have no Telegram connected',
    'You can get notices in Telegram when the app is closed. Connect it in Profile → Notification settings.',
    { pushDataType: null },
  ),
  'account.telegram_connected': account(
    'Telegram is connected to the staff bot (in the app only)',
    'The person',
    'Telegram connected (@sara). Notices can now reach you there.',
    { pushDataType: null },
  ),
  'account.telegram_disconnected': account(
    '/stop was sent to the staff bot (in the app only)',
    'The person',
    'Telegram was disconnected (/stop was sent in Telegram). You can reconnect in your notification settings.',
    { pushDataType: null },
  ),
  'account.sign_in_denied': account(
    'A sign-in was denied in Telegram with "Not me" (in the app only)',
    'The person',
    'A sign-in on an iPhone was denied in Telegram (Not me). If it wasn\'t you, change your password.',
    { pushDataType: null },
  ),

  // ── Missions ──
  'mission.updated': kind({
    about: 'An admin changes a mission',
    store: 'notifications',
    rowType: 'alert',
    pushDataType: 'mission_updated',
    category: null,
    recipients: 'Everyone on the mission',
    opens: 'sheet:mission',
    link: () => noticeLinks.myProfile(),
    sample: { params: {}, message: 'Mission "Gaza Spring" updated: the end date is now 12 May.' },
  }),
  'mission.member_added': account(
    'An admin adds people to a mission',
    'The people added',
    "You've been added to Gaza Spring by Amira Saleh.",
    { pushDataType: 'mission_member_added' },
  ),
  'mission.member_removed': account(
    'An admin takes people off a mission',
    'The people taken off',
    "You've been removed from Gaza Spring by Amira Saleh.",
    { pushDataType: 'mission_member_removed' },
  ),
  'mission.deleted': account(
    'An admin deletes a mission',
    'Everyone who was on it',
    'The mission "Gaza Spring" has been deleted by Amira Saleh and removed from your profile.',
    { pushDataType: 'mission_deleted' },
  ),
  'mission.join_request_reviewed': account(
    'An admin approves or denies a request to join a mission',
    'The person who asked',
    'Your request to join Gaza Spring has been approved.',
    { pushDataType: 'mission_request_review' },
  ),

  // ── Patients ──
  'patient.created': kind({
    about: 'A patient is created on the web or a phone',
    store: 'notifications',
    rowType: 'patient_update',
    pushDataType: 'patient_update',
    category: 'patient_action',
    recipients: 'Triage staff',
    opens: 'screen:PatientChart',
    link: patientLink,
    sample: { params: patientParams, message: 'New patient created: Yusuf Saad' },
  }),
  'patient.intake_form': kind({
    about: 'A patient sends the Telegram intake form',
    store: 'notifications',
    rowType: 'alert',
    pushDataType: 'alert',
    category: 'patient_action',
    recipients: 'Triage staff (clinicians when there are none)',
    opens: 'screen:PatientChart',
    link: patientLink,
    sample: { params: patientParams, message: 'New patient registration: Yusuf Saad via Telegram' },
  }),
  'patient.telegram_linked': kind({
    about: 'A patient uses a link code to connect their Telegram',
    store: 'notifications',
    rowType: 'message',
    pushDataType: null,
    category: null,
    recipients: 'The person who made the code',
    opens: 'screen:PatientChart',
    link: patientLink,
    sample: { params: patientParams, message: 'Patient Yusuf Saad has linked their Telegram account' },
  }),
  'patient.specialty_case': kind({
    about: 'A patient is given a specialty: its clinicians are told',
    store: 'notifications',
    rowType: 'alert',
    pushDataType: 'notification',
    category: 'patient_action',
    recipients: 'Clinicians of the specialty',
    opens: 'screen:PatientChart',
    link: (p: { patientId?: string | null }) => (p.patientId ? noticeLinks.patient(p.patientId) : undefined),
    sample: { params: patientParams, message: 'New Trauma case. Patient from Syria speaking Arabic.' },
  }),
  'patient.specialty_no_doctors': kind({
    about: 'A patient is given a specialty that has no clinicians',
    store: 'notifications',
    rowType: 'specialty_no_clinicians',
    pushDataType: 'specialty_no_clinicians',
    category: 'patient_action',
    recipients: 'Approved triage staff',
    opens: 'sheet:unassignedPatient',
    link: patientLink,
    sample: { params: patientParams, message: 'Patient Fatima Noori has been assigned the specialty "Oncology" which currently has no clinicians available in the system.' },
  }),
  'patient.prescription_cancelled': kind({
    about: 'A prescription is cancelled',
    store: 'notifications',
    rowType: 'patient_update',
    pushDataType: 'patient_update',
    category: 'patient_action',
    recipients: 'The care team, not the person who cancelled',
    opens: 'screen:PatientChart',
    link: (p: { patientId: string }) => noticeLinks.patientSection(p.patientId, 'medications'),
    sample: { params: patientParams, message: "Yusuf Saad's prescription was cancelled." },
  }),
  'patient.telegram_message': kind({
    about: 'A patient writes in Telegram (push and staff bot only)',
    store: 'push_only',
    rowType: null,
    pushDataType: 'patient_message',
    category: 'patient_message',
    recipients: 'The care team, else triage staff',
    opens: 'screen:PatientChart',
    link: (p: { patientId?: string | null }) =>
      p.patientId ? noticeLinks.patient(p.patientId) : noticeLinks.patientDashboard(),
    sample: { params: patientParams, message: 'New patient message' },
  }),

  // ── Care team ──
  'care_team.lead_conflict': kind({
    about: 'Two clinicians claim lead for the same patient',
    store: 'notifications',
    rowType: 'alert',
    pushDataType: 'alert',
    category: null,
    recipients: 'The clinicians who claimed lead',
    opens: 'screen:PatientChart',
    link: patientLink,
    sample: { params: patientParams, message: 'Multiple clinicians claimed lead for the same patient. Please coordinate to resolve.' },
  }),
  'care_team.lead_conflict_admin': kind({
    about: 'Two clinicians claim lead for the same patient (copy for admins)',
    store: 'notifications',
    rowType: 'alert',
    pushDataType: 'alert',
    category: null,
    recipients: 'All admins',
    opens: 'screen:PatientChart',
    link: patientLink,
    sample: { params: patientParams, message: 'Care team conflict: 2 clinicians claimed lead for a patient. Resolution needed.' },
  }),
  'care_team.lead_conflict_resolved': kind({
    about: 'An admin settles who is lead',
    store: 'notifications',
    rowType: 'alert',
    pushDataType: 'alert',
    category: null,
    recipients: 'The clinicians who claimed lead',
    opens: 'screen:PatientChart',
    link: null,
    sample: { params: {}, message: 'Care team conflict resolved. Omar Khalil has been confirmed as lead.' },
  }),
  'care_team.lead_request_accepted': kind({
    about: 'A request to become lead is accepted',
    store: 'notifications',
    rowType: 'alert',
    pushDataType: 'alert',
    category: null,
    recipients: 'The person who asked',
    opens: 'screen:PatientChart',
    link: null,
    sample: { params: {}, message: 'Your lead request has been accepted. You are now the lead surgeon.' },
  }),
  'care_team.lead_request_declined': kind({
    about: 'A request to become lead is declined',
    store: 'notifications',
    rowType: 'alert',
    pushDataType: 'alert',
    category: null,
    recipients: 'The person who asked',
    opens: 'screen:PatientChart',
    link: null,
    sample: { params: {}, message: 'Your lead request has been declined.' },
  }),

  // ── Staff chat and calls ──
  'messages.staff_message': kind({
    about: 'Someone writes in a staff chat',
    store: 'notifications',
    rowType: 'message',
    pushDataType: 'message',
    category: 'internal_message',
    recipients: 'The others in the chat',
    opens: 'screen:Messages',
    link: (p: { threadId: string }) => noticeLinks.messagesThread(p.threadId),
    sample: { params: { threadId: SAMPLE_IDS.thread }, message: 'Omar Khalil: Can you look at bed 4?' },
  }),
  'call.missed': kind({
    about: 'A call ends before someone answered',
    store: 'notifications',
    rowType: 'missed_call',
    pushDataType: 'missed_call',
    category: 'missed_call',
    recipients: 'The people it was still ringing for',
    opens: 'screen:Messages',
    link: () => noticeLinks.messages(),
    sample: { params: {}, message: 'You missed a call from Omar Khalil' },
  }),
  'call.ringing': kind({
    about: 'A staff call rings (VoIP push, no row)',
    store: 'push_only',
    rowType: null,
    pushDataType: null,
    category: 'call',
    recipients: 'The people called',
    opens: 'screen:Call',
    link: null,
    sample: { params: {}, message: 'Omar Khalil is calling' },
  }),
  'call.stopped': kind({
    about: 'A call is answered elsewhere or ends: other phones stop ringing',
    store: 'push_only',
    rowType: null,
    pushDataType: null,
    category: 'call',
    recipients: 'The phones still ringing',
    opens: 'none',
    link: null,
    sample: { params: {}, message: 'The call ended' },
  }),
  'push.test': kind({
    about: 'An admin sends a test push to one device',
    store: 'push_only',
    rowType: null,
    pushDataType: 'test',
    category: null,
    recipients: "The device's owner",
    opens: 'list',
    link: null,
    sample: { params: {}, message: 'Test push from Firstline' },
  }),

  // ── My cases (pushData.kind = the part after the dot) ──
  'case_list.put_on': caseList(
    'Someone puts a person on a case or a room team, or a setting does',
    'The person put on',
    'Omar Khalil put you on a case: Mon 4 May, Room 2, Hernia repair (Y.S.).',
  ),
  'case_list.taken_off': caseList(
    'Someone takes a person off a case',
    'The person taken off',
    'Omar Khalil took you off a case: Mon 4 May, Hernia repair (Y.S.).',
  ),
  'case_list.moved': caseList('A case moves to another day or room', 'The people on the case', 'Your case Hernia repair (Y.S.) moved to Tue 5 May, Room 1.'),
  'case_list.cancelled': caseList('A case is cancelled', 'The people on the case', 'Omar Khalil cancelled Hernia repair (Y.S.), Mon 4 May: patient unwell.'),
  'case_list.published': caseList(
    'A day list is published',
    'Each person on the list',
    'Omar Khalil published the list for Mon 4 May. Your cases: Room 2, Hernia repair (Y.S.).',
  ),
  'case_list.asked': caseList(
    'Someone asks to be on a case, or answers a call for cover',
    'Planners (else admins)',
    'Sara Haddad asked to be on Hernia repair (Y.S.), Mon 4 May.',
  ),
  'case_list.left': caseList('Someone takes themselves off a case', 'Planners (else admins)', 'Sara Haddad took themselves off Hernia repair (Y.S.), Mon 4 May.'),
  'case_list.call': caseList(
    'A call for cover goes out',
    'The people called',
    'Can you take this? A surgeon needed: Mon 4 May, Room 2, Hernia repair (Y.S.).',
  ),
  'case_list.call_taken': caseList(
    'Someone takes the place a call asked for',
    'The person who sent the call',
    'Sara Haddad took the surgeon place on Hernia repair (Y.S.).',
  ),
  'case_list.care_team_added': caseList(
    'Someone adds a person to a patient\'s care team',
    'The person added',
    'Omar Khalil added you to the care team of Y.S. as surgeon.',
  ),
  'case_list.draft_unpublished': caseList(
    'A day list is still not published (sweep)',
    'The last person who edited it',
    "Your list for Mon 4 May isn't published yet.",
  ),
  'case_list.no_list_tomorrow': caseList(
    'Tomorrow has no published list (sweep)',
    'Mission planners',
    'Tomorrow (Mon 4 May) has no published list yet for Gaza Spring.',
  ),
  'case_list.before_arrival': caseList(
    'A mission starts soon with patients who have no case (sweep)',
    'Mission planners',
    'Gaza Spring starts in 3 days and 2 cleared patients have no case.',
  ),
  'case_list.call_already_taken': caseList(
    'An answer to a call arrives after the place was filled',
    'The person who answered',
    'Someone else took the surgeon place on Hernia repair (Y.S.), Mon 4 May, before your answer arrived.',
  ),

  // ── Anesthesia (round 2; pushData.kind = the part after the dot) ──
  'anesthesia.request_asked': anesthesia(
    'Someone asks for anesthesia now',
    'Anesthesia staff and heads of anesthesia of the mission',
    'Omar Khalil asked for anesthesia (Y.S.): general, now.',
  ),
  'anesthesia.request_nobody_told': anesthesia(
    'A request for anesthesia now could reach nobody',
    'All admins, not the asker',
    'Omar Khalil asked for anesthesia (Y.S.) on Gaza Spring, now. Nobody could be told.',
  ),
  'anesthesia.request_told_again': anesthesia(
    'A request for anesthesia is still not taken (sweep)',
    'Mission roles that are told again',
    'Not taken after 15 minutes: Omar Khalil asked for anesthesia (Y.S.): general.',
  ),
  'anesthesia.request_passed_up': anesthesia(
    'Nobody took a request yet (sweep)',
    'The person who asked',
    'Nobody has taken your request for anesthesia (Y.S.) yet.',
  ),
  'anesthesia.request_taken': anesthesia('Someone takes a request for anesthesia', 'The person who asked', 'Sara Haddad took your request for anesthesia (Y.S.).'),
  'anesthesia.request_given_back': anesthesia(
    'Someone gives a request back',
    'The person who asked',
    'Sara Haddad gave back your request for anesthesia (Y.S.). It is open again.',
  ),
  'anesthesia.request_given_to': anesthesia(
    'Someone hands a request to a colleague',
    'The colleague',
    'Sara Haddad gave you a request for anesthesia (Y.S.): general, now.',
  ),
  'anesthesia.request_closed': anesthesia(
    'A request is closed, by a person or by a new case',
    'The person who asked',
    'Sara Haddad closed your request for anesthesia (Y.S.).',
  ),
  'anesthesia.request_withdrawn': anesthesia(
    'A request is withdrawn',
    'The person holding it and the person who asked',
    'Omar Khalil withdrew the request for anesthesia (Y.S.).',
  ),
  'anesthesia.lead_marked': kind({
    about: 'An admin marks someone as head of anesthesia for a mission',
    store: 'notifications',
    rowType: 'patient_update',
    pushDataType: 'case_list',
    category: 'case_list',
    module: 'anesthesia_record',
    recipients: 'The person marked',
    opens: 'screen:AnesthesiaSettings',
    opensForAdmins: 'screen:AdminSection',
    link: (p: { missionId: string | null }) => noticeLinks.anesthesiaSettings(p.missionId),
    sample: { params: { missionId: SAMPLE_IDS.mission }, message: 'Amira Saleh marked you as head of anesthesia for Gaza Spring.' },
  }),
  'anesthesia.list_changed': kind({
    about: 'A head of anesthesia changes the drug list or a case template',
    store: 'notifications',
    rowType: 'system_notification',
    pushDataType: 'system_notification',
    category: null,
    module: 'anesthesia_record',
    recipients: 'All admins, not the person who changed it',
    opens: 'screen:AdminSection',
    link: () => noticeLinks.adminSection('beta-features'),
    sample: { params: {}, message: 'Sara Haddad changed the drug list.' },
  }),
} as const;

export type NoticeKindId = keyof typeof NOTICE_KINDS;

/** The link parameters a kind's builder takes. */
export type NoticeLinkParams<K extends NoticeKindId> = (typeof NOTICE_KINDS)[K] extends NoticeKind<infer P> ? P : never;

/** The arguments after the id: none for builders that take no values (spread over unions of ids). */
export type NoticeLinkArgs<K extends NoticeKindId> = K extends NoticeKindId
  ? NoticeLinkParams<K> extends NoParams
    ? [NoticeLinkParams<K>?]
    : [NoticeLinkParams<K>]
  : never;

/** Every kind id, in catalog order. */
export const NOTICE_KIND_IDS = Object.keys(NOTICE_KINDS) as NoticeKindId[];

/** The entry for an id (typed loosely, for code that walks the whole list). */
export function noticeKind(id: NoticeKindId): NoticeKind<Record<string, unknown>> {
  return NOTICE_KINDS[id] as unknown as NoticeKind<Record<string, unknown>>;
}

/**
 * The `redirectTo` a sender stores for this kind, or undefined when the kind stores none.
 * Kinds whose builder takes no values need no second argument.
 */
export function noticeLink<K extends NoticeKindId>(id: K, ...params: NoticeLinkArgs<K>): string | undefined {
  const entry = noticeKind(id);
  return entry.link ? entry.link((params[0] ?? {}) as Record<string, unknown>) : undefined;
}

/** The module a kind belongs to (D12), or null for a core notice that is always sent. */
export function noticeModuleOf(id: NoticeKindId): ModuleKey | null {
  return noticeKind(id).module ?? null;
}

/** The push `data.type` for this kind (undefined when it is never pushed). */
export function noticePushType(id: NoticeKindId): string | undefined {
  return NOTICE_KINDS[id].pushDataType ?? undefined;
}

/** The catalog id of a My cases notice (`pushData.kind`). */
export function caseListNoticeId(k: CaseNoticeKind): `case_list.${CaseNoticeKind}` {
  return `case_list.${k}`;
}

// Every My cases kind has its entry (a missing one fails the type check here).
const _caseListCovered: Record<`case_list.${CaseNoticeKind}`, NoticeKind> = NOTICE_KINDS;
void _caseListCovered;
