/**
 * Feature tags. A section of a staff guide carries them on the line under its `##` heading:
 *
 *   ## History, allergies and medicines
 *   <Tags of="syncs-later chart" />
 *
 * The badges link to the Offline capabilities page (`/offline-capabilities/`), which lists every
 * tagged section and filters by these tags; voice badges link to the Voice features page
 * (`/voice-features/`). Plain data, safe to import from client components.
 * `scripts/tags.mjs` checks the rules below (it runs before `pnpm build`).
 *
 * Rules:
 * - Exactly one offline tag per section: how it behaves in the iPhone app without a connection.
 *   `offline` (reading or using it works), `syncs-later` (changes made offline wait on the phone
 *   and upload later), `partly` (some of it; the text says which part needs a connection),
 *   `online` (needs a connection everywhere), `web-only` (not in the iPhone app at all).
 * - One or more feature types. The first one is where the section is listed on the
 *   Offline capabilities page.
 * - `on-device` only when the section runs on a model downloaded to the phone.
 * - Voice tags (`dictation`, `voice-notes`, `voice-calls`, `transcripts`) when the section's
 *   feature is used by speaking or listening. The first one is where the section is listed on the
 *   Voice features page, and such a section also gets one plain line for that page:
 *     <Tags of="partly notes on-device dictation" voice="Speak a note; the iPhone types it." />
 *   The line says what it does, not whether it works offline: the offline tag says that.
 * - Each tag is a claim about the app: check it in the code, not only in other pages.
 */
export type TagGroup = "offline" | "type" | "voice" | "other";

export type TagDef = { group: TagGroup; label: string; title: string };

export const TAGS = {
  // Offline: in the iPhone app without a connection (exactly one)
  offline: {
    group: "offline",
    label: "Works offline",
    title: "Works in the iPhone app without a connection, after the first sync",
  },
  "syncs-later": {
    group: "offline",
    label: "Offline, syncs later",
    title: "Works in the iPhone app without a connection; changes wait on the phone and upload once it is back online",
  },
  partly: {
    group: "offline",
    label: "Partly offline",
    title: "Part of it works in the iPhone app without a connection; the section says which part needs one",
  },
  online: {
    group: "offline",
    label: "Needs a connection",
    title: "Needs a connection, in the web app and in the iPhone app",
  },
  "web-only": {
    group: "offline",
    label: "Web app only",
    title: "Only in the web app, which needs a connection",
  },
  // Feature type (one or more; the first one groups the section on the Offline capabilities page)
  triage: { group: "type", label: "Patients and triage", title: "The patient list, adding patients and triage" },
  chart: { group: "type", label: "Chart", title: "The patient chart: history, allergies, medicines, visits, vitals and media" },
  notes: { group: "type", label: "Notes", title: "Clinical notes, templates and codes" },
  cases: { group: "type", label: "Cases and theatre", title: "My cases, the Theatre list and planning" },
  anesthesia: { group: "type", label: "Anesthesia record", title: "The anesthesia record (in review)" },
  messaging: { group: "type", label: "Messaging", title: "Telegram chats with patients and messages between staff" },
  prescriptions: { group: "type", label: "Prescriptions", title: "Prescriptions and medicine requests" },
  calls: { group: "type", label: "Calls", title: "Video consults and staff calls" },
  language: { group: "type", label: "Translation", title: "Translating messages between Arabic and English" },
  notifications: { group: "type", label: "Notifications", title: "In-app notices, pushes and the staff Telegram bot" },
  account: { group: "type", label: "Account and sign-in", title: "Signing up, signing in, your profile and the phone's data" },
  export: { group: "type", label: "Export and sharing", title: "Exporting charts and sharing patients" },
  // Voice (any number; the first one groups the section on the Voice features page)
  dictation: {
    group: "voice",
    label: "Dictation",
    title: "Speak a note in English and the iPhone types it into the note",
  },
  "voice-notes": {
    group: "voice",
    label: "Voice notes",
    title: "Record a short voice message and send it to a patient or a colleague",
  },
  "voice-calls": {
    group: "voice",
    label: "Voice calls",
    title: "Talk to a patient in a video consult, or to a colleague in an audio call",
  },
  transcripts: {
    group: "voice",
    label: "Call transcripts",
    title: "The iPhone turns a video consult into a transcript note, recognising the speech on the phone",
  },
  // Other
  "on-device": {
    group: "other",
    label: "On-device model",
    title: "Runs on the phone with a model downloaded to it",
  },
} satisfies Record<string, TagDef>;

export type TagId = keyof typeof TAGS;

export const GROUP_LABEL: Record<TagGroup, string> = {
  offline: "Without a connection",
  type: "Feature type",
  voice: "Voice",
  other: "Other",
};

export const OFFLINE_TAGS = ["offline", "syncs-later", "partly", "online", "web-only"] as const satisfies readonly TagId[];
export type OfflineTag = (typeof OFFLINE_TAGS)[number];

export const TYPE_TAGS = (Object.keys(TAGS) as TagId[]).filter((id) => TAGS[id].group === "type");
export const VOICE_TAGS = (Object.keys(TAGS) as TagId[]).filter((id) => TAGS[id].group === "voice");

/** Where the badges link: voice tags to the Voice features page, the rest to Offline capabilities. */
export const CAPABILITIES_PATH = "/offline-capabilities/";
export const VOICE_PATH = "/voice-features/";

export function tagHref(id: TagId) {
  return TAGS[id].group === "voice" ? `${VOICE_PATH}#${id}` : `${CAPABILITIES_PATH}?tag=${id}`;
}

export function isTag(id: string): id is TagId {
  return Object.prototype.hasOwnProperty.call(TAGS, id);
}

export function parseTags(of: string): TagId[] {
  return of.split(/\s+/).filter(isTag);
}

export function offlineOf(tags: readonly TagId[]): OfflineTag | undefined {
  return OFFLINE_TAGS.find((t) => tags.includes(t));
}

/** The first voice tag, which groups the section on the Voice features page. */
export function voiceOf(tags: readonly TagId[]): TagId | undefined {
  return tags.find((t) => TAGS[t].group === "voice");
}

/** Badges in a fixed order: offline state, then types as written, then voice, then the rest. */
export function badges(ids: readonly TagId[]) {
  const off = offlineOf(ids);
  const types = ids.filter((t) => TAGS[t].group === "type");
  const voice = ids.filter((t) => TAGS[t].group === "voice");
  const other = ids.filter((t) => TAGS[t].group === "other");
  return [...(off ? [off] : []), ...types, ...voice, ...other].map((id) => ({ id, ...TAGS[id] }));
}

/** The tags as one line of text, for the Markdown copies of pages. */
export function tagsLine(ids: readonly TagId[]) {
  const list = badges(ids).map((b) => b.label);
  return list.length ? `*Tags: ${list.join(" · ")}*` : "";
}
