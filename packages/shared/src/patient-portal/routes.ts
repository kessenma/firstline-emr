// packages/shared/src/patient-portal/routes.ts
//
// Every address of the patient portal, as path builders (docs/features/patient-portal/
// contract.md). Ids are encoded, so a builder never makes a path with a stray "/" or "?".
// Changed only by the lead (single-writer file).

const id = (value: string) => encodeURIComponent(value);

/** The patient's pages and the portal API (`/api/portal/*`, the portal cookie only). */
export const PORTAL_ROUTES = {
  pages: {
    home: "/portal",
    /** The sign-in link from the bot; the token rides in the fragment, never sent on GET. */
    open: "/portal/open",
    openWithToken: (token: string) => `/portal/open#${id(token)}`,
    signIn: "/portal/sign-in",
    signedOut: "/portal/signed-out",
  },
  api: {
    signInLink: "/api/portal/sign-in/link",
    pairing: "/api/portal/sign-in/pairing",
    pairingStatus: (pairingId: string) => `/api/portal/sign-in/pairing/${id(pairingId)}`,
    session: "/api/portal/session",
    signOut: "/api/portal/sign-out",
    messages: "/api/portal/messages",
    uploadPhoto: "/api/portal/messages/upload-photo",
    uploadAudio: "/api/portal/messages/upload-audio",
    read: "/api/portal/read",
    presence: "/api/portal/presence",
    media: (key: string) => `/api/portal/media?key=${id(key)}`,
    me: "/api/portal/me",
    language: "/api/portal/language",
    channel: "/api/portal/channel",
    documents: "/api/portal/documents",
    prescription: (prescriptionId: string) => `/api/portal/prescriptions/${id(prescriptionId)}`,
    intake: "/api/portal/intake",
    health: "/api/portal/health",
    healthItems: "/api/portal/health/items",
    healthItem: (itemId: string) => `/api/portal/health/items/${id(itemId)}`,
  },
} as const;

/** Bot-facing routes (`/api/portal-bot/*`): the Go telegram-bots container, service key only. */
export const PORTAL_BOT_ROUTES = {
  link: "/api/portal-bot/link",
  pairingClaim: "/api/portal-bot/pairing/claim",
  callback: "/api/portal-bot/callback",
  tick: "/api/portal-bot/tick",
} as const;

/** Staff and admin routes (staff session or Bearer; admin routes need an admin). */
export const PORTAL_STAFF_ROUTES = {
  patientChannel: (patientId: string) => `/api/patient/${id(patientId)}/channel`,
  chartChanges: (patientId: string, targetId?: string) =>
    `/api/patient/${id(patientId)}/chart-changes` +
    (targetId === undefined ? "" : `?target=${id(targetId)}`),
  orgSettings: "/api/admin/portal/settings",
  missionSettings: (missionId: string) => `/api/admin/portal/missions/${id(missionId)}`,
  noticeTexts: (scope: "org" | string) => `/api/admin/portal/notice-texts?scope=${id(scope)}`,
  noticeTextsPreview: "/api/admin/portal/notice-texts/preview",
  missionInvite: (missionId: string) => `/api/admin/portal/missions/${id(missionId)}/invite`,
} as const;
