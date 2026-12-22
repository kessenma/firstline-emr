// @firstline/shared/messaging — the staff group chats and how their titles read.
//
// The server makes one group chat per kind of account and stores its title in
// internal_message_threads.title: "All Doctors", "All Triage", "All Triage and Doctors". The
// title is also how the server finds the chat again, so the stored titles are never rewritten.
// People read them through this map (plan docs/features/specialties-and-demo-entry, D9).

/** Stored title to the title people read. A title not listed here reads as stored. */
export const GROUP_CHAT_TITLE_WORDS: Readonly<Record<string, string>> = {
  'All Doctors': 'All Clinicians',
  'All Triage and Doctors': 'All Triage and Clinicians',
};

/** A chat's stored title as people read it. Chats people named themselves are not touched. */
export function groupChatTitleWord<T extends string | null | undefined>(title: T): T | string {
  if (!title) return title;
  return GROUP_CHAT_TITLE_WORDS[title] ?? title;
}
