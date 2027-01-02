// @firstline/shared/messaging — the staff group chats and their titles.
//
// The server makes one group chat per kind of account and stores its title in
// internal_message_threads.title. The title is also how the server finds the chat again and
// how both apps tell a system group from a chat people made, so the titles are written here
// and nowhere else.
//
// The cutover (plan docs/features/specialties-and-demo-entry, D22) renamed the two stored
// titles that said "Doctors"; its migration rewrote the rows. The titles from before are kept
// here for one reason: a row written before it that is met again (a backup, a phone that has
// not downloaded again yet) is still known as a system group and read with today's words.

/** The group of every clinician, as stored. */
export const ALL_CLINICIANS_CHAT_TITLE = 'All Clinicians';
/** The group of every triage account, as stored. */
export const ALL_TRIAGE_CHAT_TITLE = 'All Triage';
/** The group of everyone, as stored. */
export const ALL_STAFF_CHAT_TITLE = 'All Triage and Clinicians';

/** A title stored before the cutover to the title stored, and read, today. */
export const GROUP_CHAT_TITLE_WORDS: Readonly<Record<string, string>> = {
  'All Doctors': ALL_CLINICIANS_CHAT_TITLE,
  'All Triage and Doctors': ALL_STAFF_CHAT_TITLE,
};

/** The stored titles of the groups the server makes: today's, and the two from before. */
export const SYSTEM_GROUP_CHAT_TITLES: readonly string[] = [
  ALL_CLINICIANS_CHAT_TITLE,
  ALL_TRIAGE_CHAT_TITLE,
  ALL_STAFF_CHAT_TITLE,
  ...Object.keys(GROUP_CHAT_TITLE_WORDS),
];

/** True for the title of one of the three groups the server makes for kinds of account. */
export function isAccountGroupChatTitle(title: string | null | undefined): boolean {
  return !!title && SYSTEM_GROUP_CHAT_TITLES.includes(title);
}

/** A chat's stored title as people read it. Chats people named themselves are not touched. */
export function groupChatTitleWord<T extends string | null | undefined>(title: T): T | string {
  if (!title) return title;
  return GROUP_CHAT_TITLE_WORDS[title] ?? title;
}
