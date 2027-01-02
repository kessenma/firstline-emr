// packages/shared/src/org/missionPhrases.ts
//
// The sentences a staff member reads about missions on the patient dashboard (its empty state)
// and in Profile (My Missions, Available Missions, the phone's Edit Missions sheet), in the
// organisation's word for "mission" (programs D2: the profile's `missionWord`). A demo visitor
// who answered "Telehealth" gets Program there (org-modules D14), so they read "Join a program",
// "My Programs". The admin dashboard's words are in ../admin/missionWords.ts.
//
// With the default word (and with no word at all) every sentence is exactly the one the screens
// showed before (missionPhrases.test.ts holds them). Web and phone read the same table.

import { MISSION_WORDS, missionWordOr, type MissionWordKey } from './workStyle';

export interface MissionPhrases {
  /** The empty patient dashboard (web and phone). */
  emptyDashboardBody: string;
  /** Its button on the web (to Profile). */
  emptyDashboardButtonWeb: string;
  /** Its button on the phone (to Profile). */
  emptyDashboardButtonPhone: string;

  /** Profile's section of the person's own missions (web and phone; the phone's sheet too). */
  myTitle: string;
  /** Under it on the web. */
  myHint: string;
  /** The web's leave button on one of them: its tooltip, and its name for a screen reader. */
  leaveTooltip: string;
  leaveLabel: (name: string | null | undefined) => string;
  /** The web's confirmation, and the phone's alert, before leaving. */
  leaveTitle: string;

  /** The section of missions open to join (web, and the phone's sheet). */
  availableTitle: string;
  /** Web: while they load; nothing open. */
  availableLoading: string;
  availableNoneWeb: string;

  /** Phone Profile: the pencil's name, while sync loads, none yet. */
  editLabel: string;
  syncLoading: string;
  notEnrolledTapPencil: string;

  /** The phone's Edit sheet. */
  sheetTitle: string;
  sheetOffline: string;
  notEnrolled: string;
  leaveFailed: string;
  requestsSent: string;
  availableHint: string;
  availableNonePhone: string;
}

/** Every sentence above in the organisation's word; the default word gives today's sentences. */
export function missionPhrases(word?: MissionWordKey | null): MissionPhrases {
  const w = MISSION_WORDS[missionWordOr(word)];
  const one = w.one.toLowerCase();
  const other = w.other.toLowerCase();
  return {
    emptyDashboardBody: `Join a ${one} with active patients, or confirm with your admin that your ${one} has active patients in it.`,
    emptyDashboardButtonWeb: `View Available ${w.other}`,
    emptyDashboardButtonPhone: `View ${w.other} in Profile`,

    myTitle: `My ${w.other}`,
    myHint: `Click a ${one} to see team members`,
    leaveTooltip: `Leave ${one}`,
    leaveLabel: (name) => `Leave ${name || one}`,
    leaveTitle: `Leave ${w.one}`,

    availableTitle: `Available ${w.other}`,
    availableLoading: `Loading ${other}...`,
    availableNoneWeb: `No available ${other} to join at this time.`,

    editLabel: `Edit ${other}`,
    syncLoading: `Loading ${other} from offline sync...`,
    notEnrolledTapPencil: `You're not enrolled in any ${other} yet. Tap the pencil to request to join one.`,

    sheetTitle: `Edit ${w.other}`,
    sheetOffline: `You're offline — joining and leaving ${other} requires a connection.`,
    notEnrolled: `You're not enrolled in any ${other} yet.`,
    leaveFailed: `Failed to leave ${one}`,
    requestsSent: `Your ${one} join requests were sent for admin approval.`,
    availableHint: `Select ${other} and request to join. Requests are reviewed by an admin.`,
    availableNonePhone: `No ${other} are open for enrollment right now.`,
  };
}
