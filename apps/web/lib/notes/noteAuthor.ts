// Who wrote a note, as the doctor-notes route reads it from a request body.
//
// The web sends `authorID`; the phone's upload connector camelCases the local column
// `author_id` into `authorId`. The route read only `authorID`, so every note written on a
// phone was stored without an author (and its "created" edit without an editor).

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The author id a body carries: `authorID` (web) or `authorId` (phone), in that order.
 * `undefined` when the body names no author at all (a phone PATCH carries only the columns
 * that changed), `null` when it sends an empty one.
 */
export function noteAuthorFromBody(body: Record<string, unknown> | null | undefined): string | null | undefined {
  if (!body) return undefined;
  const raw = body.authorID !== undefined ? body.authorID : body.authorId;
  if (raw === undefined) return undefined;
  if (raw === null || raw === "") return null;
  return typeof raw === "string" ? raw : null;
}

/** True when the value is usable as an author id (a uuid). */
export function isNoteAuthorId(value: unknown): value is string {
  return typeof value === "string" && UUID_REGEX.test(value);
}

/**
 * The author of a note being created: the one the body names when it is a valid id, else the
 * signed-in user who sends it (a note always has a writer; the session is that person).
 */
export function createdNoteAuthor(
  body: Record<string, unknown> | null | undefined,
  sessionUserId: string | null | undefined,
): string | null {
  const named = noteAuthorFromBody(body);
  if (isNoteAuthorId(named)) return named;
  return isNoteAuthorId(sessionUserId) ? sessionUserId : null;
}
