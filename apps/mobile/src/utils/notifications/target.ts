// Docs: https://docs.firstline.care/clinicians/mobile-app/notifications-calls-dictation/
// apps/mobile/src/utils/notifications/target.ts
//
// What a tap on a notice opens: one pure function for the list, the sheets' buttons, push
// taps and Telegram go-links (docs/features/notification-taps, D3). The link (`redirectTo`)
// decides; the type is the fallback for rows without one (D2). Admin sections follow the
// shared list's `onPhone` (D6), so a section that moves to the phone needs no change here.
//
// Pure: no React Native imports. Opening a target is `openTarget.ts`.

import { ADMIN_SECTIONS, type AdminSectionMeta } from '@firstline/shared/admin';
import { SETTINGS_PAGE_TITLE } from '@firstline/shared/anesthesia';
import { SURGERY_MODULE, isModuleOn, type ModuleKey } from '@firstline/shared/modules';
import { isSpecialtyNoCliniciansType } from '@firstline/shared/notifications';
import type { AdminWebOnlyPart } from '../admin/webOnlyParts';
import { caseNoticeTarget } from '../myCases/noticeTarget';
import { parseNoticeLink, presentString, type NoticeLink } from './linkParse';

/** What the router reads: a notifications row, or push / go-link data (all strings there). */
export interface NoticeInput {
  type?: string | null;
  redirectTo?: string | null;
  patientId?: string | null;
  /** The row's source (a thread, a mission: the server keeps the mission id here, Phase 1). */
  sourceId?: string | null;
  /** `internal_message`, `patient_message`, `patient_action`, `case_list`, … (list API, Phase 1). */
  category?: string | null;
  notificationId?: string | null;
  message?: string | null;
  /** Admin announcements, reminders and alerts (a separate table). */
  isAdminNotification?: boolean | string | null;
  /** An admin notice's own link (its "View details" button). */
  actionUrl?: string | null;
  /** Case-list push data (`kind`, `missionId`, `day`): planners' notices open the Theatre list. */
  kind?: string | null;
  missionId?: string | null;
  day?: string | null;
}

const DATA_KEYS = [
  'type',
  'redirectTo',
  'patientId',
  'sourceId',
  'category',
  'notificationId',
  'message',
  'actionUrl',
  'kind',
  'missionId',
  'day',
] as const;

/**
 * Push or go-link data as router input: only string values are read ('' and anything else
 * count as absent), so a push can't hand the router an object where it expects an id.
 */
export function noticeInputFromData(data: Record<string, unknown> | null | undefined): NoticeInput {
  const input: NoticeInput = {};
  if (!data) return input;
  for (const key of DATA_KEYS) {
    const value = presentString(data[key]);
    if (value !== undefined) input[key] = value;
  }
  return input;
}

export type AdminSectionOnPhoneRow = Pick<AdminSectionMeta, 'id' | 'appId' | 'onPhone' | 'title'>;

export interface TargetContext {
  isAdmin: boolean;
  /** The shared admin section list (`onPhone` + `appId`); tests pass their own. */
  adminSectionsOnPhone?: ReadonlyArray<AdminSectionOnPhoneRow>;
  /** The signed-in server's address: absolute links to its own pages route like their path. */
  serverBase?: string | null;
  /**
   * The modules that are on (hooks/useModule.ts: useModules, modulesOnNow). Missing: the
   * defaults (surgery on), as before the seam.
   */
  modules?: readonly ModuleKey[];
}

/** The chart's tabs (PatientChartView). */
export type ChartTab = 'patient-info' | 'notes' | 'medications' | 'images' | 'messaging' | 'video';

export type ScreenTarget =
  | { screen: 'PatientChart'; params: { patientId: string; initialTab?: ChartTab } }
  | { screen: 'MyCases'; params: { day?: string } }
  | { screen: 'TheatreList'; params: { missionId: string | null; day?: string } }
  /** A mission's Anesthesia settings (`missionId` null: an organization that keeps no missions). */
  | { screen: 'AnesthesiaSettings'; params: { missionId: string | null } }
  /** A notice of a module that is switched off: the "switched off" screen (org-modules D12). */
  | { screen: 'ModuleOff'; params: { module: ModuleKey } }
  | { screen: 'Messages'; params: { openThreadId?: string } }
  /** The admin dashboard; `section` is the phone's id (the shared list's appId). Admins only. */
  | { screen: 'AdminSection'; params: { section?: string; email?: string } }
  | { screen: 'Profile'; params: { open?: 'twoFactor' | 'missions' } };

/** A page on the web: a server path (`/admin?section=…`) or an absolute address. */
export interface WebTarget {
  web: string;
}

export interface ListTarget {
  list: true;
}

export type SheetKind =
  | 'newSignups'
  | 'unassignedPatient'
  | 'onboarding'
  | 'announcement'
  | 'feedback'
  | 'mission'
  | 'account'
  | 'webOnly'
  | 'adminOnly';

export interface SheetTarget {
  sheet: SheetKind;
  /** The sheet's primary button: where the full screen is (none: the sheet has no such button). */
  full?: Target;
  patientId?: string;
  /**
   * mission: the row's sourceId (where the server keeps the mission id), else the push data's
   * missionId (a push routed without its row), looked up first.
   */
  missionId?: string;
  /** mission: the id in an old `/missions/<id>` link, looked up next. */
  missionLinkId?: string;
  /** mission: the name in an old row's message, looked up last. */
  missionName?: string;
  /** webOnly: what the row names, and the shared part whose line says why (if any). */
  webTitle?: string;
  webPart?: AdminWebOnlyPart;
}

export type Target = SheetTarget | ScreenTarget | WebTarget | ListTarget;

export const isSheetTarget = (t: Target): t is SheetTarget => 'sheet' in t;
export const isScreenTarget = (t: Target): t is ScreenTarget => 'screen' in t;
export const isWebTarget = (t: Target): t is WebTarget => 'web' in t;

const LIST: ListTarget = { list: true };

/** Web chart section names (and the phone's own ids) -> the phone chart's tab. */
const CHART_TABS: Record<string, ChartTab> = {
  'patient-info': 'patient-info',
  info: 'patient-info',
  'patient-information': 'patient-info',
  notes: 'notes',
  'clinical-notes': 'notes',
  medications: 'medications',
  meds: 'medications',
  prescriptions: 'medications',
  images: 'images',
  media: 'images',
  photos: 'images',
  messaging: 'messaging',
  messages: 'messaging',
  telegram: 'messaging',
  video: 'video',
};

export function chartTabFor(section: string | undefined): ChartTab | undefined {
  if (!section) return undefined;
  return CHART_TABS[section.toLowerCase()];
}

function chartTarget(patientId: string, section?: string): ScreenTarget {
  const initialTab = chartTabFor(section);
  return { screen: 'PatientChart', params: initialTab ? { patientId, initialTab } : { patientId } };
}

/** The shared section a link names: by web id, or by phone id (the old dashboard form). */
function findSection(
  sections: ReadonlyArray<AdminSectionOnPhoneRow>,
  ref: string,
): AdminSectionOnPhoneRow | undefined {
  return sections.find((s) => s.id === ref) ?? sections.find((s) => s.appId === ref);
}

/** The phone's own answer for an admin section, or the web when the phone hasn't it (D6). */
function adminSectionTarget(
  ref: string | undefined,
  email: string | undefined,
  ctx: TargetContext,
): Target {
  if (!ctx.isAdmin) return { sheet: 'adminOnly' };
  if (!ref) return { screen: 'AdminSection', params: {} };
  const sections = ctx.adminSectionsOnPhone ?? ADMIN_SECTIONS;
  const meta = findSection(sections, ref);
  if (!meta) return { sheet: 'webOnly', full: { web: `/admin?section=${encodeURIComponent(ref)}` } };
  if (meta.onPhone !== 'section') {
    return {
      sheet: 'webOnly',
      webTitle: meta.title,
      full: { web: `/admin?section=${encodeURIComponent(meta.id)}` },
    };
  }
  const screen: ScreenTarget = {
    screen: 'AdminSection',
    params: email ? { section: meta.appId, email } : { section: meta.appId },
  };
  // Q4: new sign-ups and feedback open a quick sheet; its button opens the section.
  if (meta.id === 'new-signups') return { sheet: 'newSignups', full: screen };
  if (meta.id === 'user-feedback') return { sheet: 'feedback', full: screen };
  return screen;
}

/** A case-list notice: the Theatre list or My cases, or the switched-off screen (org-modules D12). */
function caseTarget(n: NormalizedInput, ctx: TargetContext): ScreenTarget {
  if (isModuleOn({ modules: ctx.modules }, SURGERY_MODULE)) {
    const t = caseNoticeTarget({ kind: n.kind, missionId: n.missionId, day: n.day });
    return t.screen === 'TheatreList'
      ? { screen: 'TheatreList', params: t.params }
      : { screen: 'MyCases', params: t.params ?? {} };
  }
  return SURGERY_OFF;
}

const SURGERY_OFF: ScreenTarget = { screen: 'ModuleOff', params: { module: SURGERY_MODULE } };

/** Where a link opens, without the notice's kind (an admin notice's own button, a sheet's). */
function linkTarget(
  link: NoticeLink,
  input: NormalizedInput,
  ctx: TargetContext,
): Target | null {
  switch (link.kind) {
    case 'patient':
      return chartTarget(link.patientId, link.section);
    case 'messages':
      return { screen: 'Messages', params: link.threadId ? { openThreadId: link.threadId } : {} };
    case 'adminNotices':
      return LIST;
    case 'myCases':
      // Planners' case-list pushes carry kind/missionId/day: the Theatre list on that day.
      if (input.kind) return caseTarget(input, ctx);
      return isModuleOn({ modules: ctx.modules }, SURGERY_MODULE) ? { screen: 'MyCases', params: {} } : SURGERY_OFF;
    case 'profile':
      return {
        sheet: 'account',
        full: { screen: 'Profile', params: link.twoFactorAgain ? { open: 'twoFactor' } : {} },
      };
    case 'admin':
      return adminSectionTarget(link.section, link.email, ctx);
    case 'mission':
      return missionSheet({ missionLinkId: link.missionId });
    case 'anesthesiaSettings':
      // Q10: admins open the phone's admin section that holds the record. Everyone else opens
      // the mission's Anesthesia settings screen on the phone (anesthesia round 2, phase 13),
      // which asks the server what the person may do there.
      if (ctx.isAdmin) {
        const t = adminSectionTarget('beta-features', undefined, ctx);
        if (isScreenTarget(t)) return t;
      }
      // The record needs surgery: with it off, the switched-off screen (org-modules D12).
      if (!isModuleOn({ modules: ctx.modules }, SURGERY_MODULE)) return SURGERY_OFF;
      return { screen: 'AnesthesiaSettings', params: { missionId: link.scope === 'org' ? null : link.scope } };
    case 'web':
      return { sheet: 'webOnly', full: { web: link.url } };
    case 'unknown':
      return { sheet: 'webOnly', full: { web: link.path } };
    case 'notifications':
    case 'patientDashboard':
      // Fallback links the server writes when it has nothing better: the type decides.
      return null;
  }
}

function missionSheet(ids: { missionId?: string; missionLinkId?: string; missionName?: string }): SheetTarget {
  return {
    sheet: 'mission',
    ...(ids.missionId ? { missionId: ids.missionId } : {}),
    ...(ids.missionLinkId ? { missionLinkId: ids.missionLinkId } : {}),
    ...(ids.missionName ? { missionName: ids.missionName } : {}),
    full: { screen: 'Profile', params: { open: 'missions' } },
  };
}

interface NormalizedInput {
  type?: string;
  redirectTo?: string;
  patientId?: string;
  sourceId?: string;
  category?: string;
  message?: string;
  isAdminNotification: boolean;
  actionUrl?: string;
  kind?: string;
  missionId?: string;
  day?: string;
}

function normalize(input: NoticeInput): NormalizedInput {
  return {
    type: presentString(input.type),
    redirectTo: presentString(input.redirectTo),
    patientId: presentString(input.patientId),
    sourceId: presentString(input.sourceId),
    category: presentString(input.category),
    message: presentString(input.message),
    isAdminNotification: input.isAdminNotification === true || input.isAdminNotification === 'true',
    actionUrl: presentString(input.actionUrl),
    kind: presentString(input.kind),
    missionId: presentString(input.missionId),
    day: presentString(input.day),
  };
}

/**
 * The mission a mission notice is about: the row's sourceId, else the push data's `missionId`
 * (mission.updated sends it, so a push whose row can't be loaded still finds the mission by id
 * before falling back on the name in its text).
 */
function noticeMissionId(n: NormalizedInput): string | undefined {
  return n.sourceId ?? n.missionId;
}

/** The mission name in a legacy update message (`Mission "Gaza 2025" updated: …`). */
export function missionNameFromMessage(message: string | null | undefined): string | undefined {
  return /^Mission "([^"]+)"/.exec(message ?? '')?.[1];
}

/** What tapping this notice opens. */
export function targetFor(raw: NoticeInput, ctx: TargetContext): Target {
  const n = normalize(raw);
  const link = parseNoticeLink(n.redirectTo, ctx.serverBase);

  // Announcements, reminders and admin alerts: their sheet; its button is the notice's own link.
  if (n.isAdminNotification || n.type === 'announcement' || n.type === 'reminder') {
    const action = n.actionUrl ? linkOnly(n.actionUrl, n, ctx) : undefined;
    return action ? { sheet: 'announcement', full: action } : { sheet: 'announcement' };
  }

  // A patient whose specialty has no clinicians: the sheet, with the chart behind its button.
  if (isSpecialtyNoCliniciansType(n.type) && n.patientId) {
    const section = link?.kind === 'patient' ? link.section : undefined;
    return { sheet: 'unassignedPatient', patientId: n.patientId, full: chartTarget(n.patientId, section) };
  }

  // Welcome after approval (catalog kind account.approved): the approval row, a system notice
  // with no link, and its push type.
  if (n.type === 'account_approved' || (n.type === 'system_notification' && !link)) {
    return { sheet: 'onboarding' };
  }

  // An admin announcement's push (no notifications row): its sheet, with the push's text.
  if (n.type === 'admin_notification') return n.message ? { sheet: 'announcement' } : LIST;

  // Mission updates (catalog kind mission.updated): the row keeps the mission id in sourceId
  // and links to /my-profile; its push carries the id as missionId. Old rows link to
  // /missions/<id> or only name the mission.
  const name = missionNameFromMessage(n.message);
  const missionId = noticeMissionId(n);
  if (link?.kind === 'mission') {
    return missionSheet({ missionId, missionLinkId: link.missionId, missionName: name });
  }
  if (
    (n.type === 'alert' || n.type === 'mission_updated') &&
    link?.kind === 'profile' &&
    !link.twoFactorAgain
  ) {
    return missionSheet({ missionId, missionName: name });
  }
  if (n.type === 'mission_updated' && !link) return missionSheet({ missionId, missionName: name });
  if (n.type === 'alert' && !link && name) return missionSheet({ missionName: name });

  if (link) {
    const t = linkTarget(link, n, ctx);
    if (t) return t;
  }
  return typeFallback(n, ctx);
}

/** A link on its own (an admin notice's button): the link's target, else the web. */
function linkOnly(url: string, n: NormalizedInput, ctx: TargetContext): Target {
  const link = parseNoticeLink(url, ctx.serverBase);
  if (!link) return { web: url };
  if (link.kind === 'notifications' || link.kind === 'adminNotices') return LIST;
  if (link.kind === 'patientDashboard') return { web: url };
  if (link.kind === 'web') return { web: link.url };
  if (link.kind === 'unknown') return { web: link.path };
  const t = linkTarget(link, { ...n, kind: undefined }, ctx);
  if (!t) return { web: url };
  // A sheet's button must open something: a link that would open another sheet opens what
  // that sheet's button opens.
  if (isSheetTarget(t)) return t.full ?? (t.sheet === 'adminOnly' ? t : { web: url });
  return t;
}

/** Rows and pushes without a usable link: as the phone routed them before (notificationRouting). */
function typeFallback(n: NormalizedInput, ctx: TargetContext): Target {
  switch (n.type) {
    case 'new_user_signup':
      return adminSectionTarget('new-signups', undefined, ctx);
    case 'profile_update_request':
      return adminSectionTarget('profile-update-requests', undefined, ctx);
    case 'two_factor_reset_request':
    case 'two_factor_reset_decided':
      return adminSectionTarget('password-reset', undefined, ctx);
    // Account notices (catalog: profile changes open the account sheet, link or not).
    case 'profile_update_approved':
    case 'profile_update_denied':
      return { sheet: 'account', full: { screen: 'Profile', params: {} } };
    // A staff chat row without a link (rows before links). Any other message row without one is
    // an admin tool's notice (catalog admin.custom): the list.
    case 'message':
      return n.category === 'internal_message' ? { screen: 'Messages', params: {} } : LIST;
    case 'missed_call':
      return { screen: 'Messages', params: {} };
    case 'case_list':
      return caseTarget(n, ctx);
    case 'alert':
      if (n.patientId) return chartTarget(n.patientId);
      // An admin alert with no patient and no link: the feedback alert (rows before links). A
      // specialty case alert without a patient says patient_action (list API from Phase 1).
      if (ctx.isAdmin && n.category !== 'patient_action') {
        return adminSectionTarget('user-feedback', undefined, ctx);
      }
      return LIST;
    case 'patient_update':
    case 'specialty_no_clinicians':
    // The same notice under the name stored before the cutover (a row held from before).
    case 'specialty_no_doctors':
    case 'notification':
    case 'transcription_complete':
    case 'patient_message':
      if (n.patientId) return chartTarget(n.patientId);
      if (n.type === 'patient_message') return { screen: 'Messages', params: {} };
      return LIST;
    default:
      return LIST;
  }
}

/** The line on a card that says what a tap opens; null when it opens nothing more. */
export function targetActionText(target: Target, input?: NoticeInput): string | null {
  if (isSheetTarget(target)) {
    switch (target.sheet) {
      case 'newSignups':
        return 'Review signups';
      case 'unassignedPatient':
        return 'View unassigned patient';
      case 'onboarding':
        return 'Get started';
      case 'announcement':
        return target.full ? 'View details' : null;
      case 'feedback':
        return 'View feedback';
      case 'mission':
        return 'View mission';
      case 'account':
        return target.full && isScreenTarget(target.full) && target.full.screen === 'Profile' &&
          target.full.params.open === 'twoFactor'
          ? 'Set up two-factor sign-in'
          : 'View profile';
      case 'webOnly':
        return 'Open on the web';
      case 'adminOnly':
        return null;
    }
  }
  if (isScreenTarget(target)) {
    switch (target.screen) {
      case 'PatientChart':
        return 'View patient';
      case 'MyCases':
        return 'Open My cases';
      case 'TheatreList':
        return 'Open the Theatre list';
      case 'AnesthesiaSettings':
        return `Open ${SETTINGS_PAGE_TITLE}`;
      case 'ModuleOff':
        return null;
      case 'Messages':
        if (target.params.openThreadId) return 'Open the chat';
        return presentString(input?.type) === 'missed_call' ? 'Call back' : 'View messages';
      case 'AdminSection': {
        const section = target.params.section;
        const meta = section ? ADMIN_SECTIONS.find((s) => s.appId === section) : undefined;
        return meta ? `Open in ${meta.title}` : 'Open the admin dashboard';
      }
      case 'Profile':
        return 'View profile';
    }
  }
  if (isWebTarget(target)) return 'Open on the web';
  return null;
}
