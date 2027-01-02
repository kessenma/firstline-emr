// @firstline/shared/user — the data shape number.
//
// One whole number for the shape of the data a server holds and an app reads: which tables
// and columns exist and what the stored words are. A server and the app build made with it
// share this constant. An app whose number is lower than a server's cannot read that server's
// data, so the server does not let it sign in or use a session
// (docs/features/specialties-and-demo-entry, "Old apps: a clean break").
//
// It was 1 for everything released before the cutover, and a build from before the number
// existed sends none, which counts as 1. The cutover raised it to 2 (specialties as rows,
// the stored account word, five renamed columns): a clean break, so a server of shape 2
// refuses every build of shape 1 (packages/shared/src/version/compat.json).

/** This code's data shape. Raised only by a release that changes what phones download. */
export const DATA_SHAPE = 2;

/** What a server answers (HTTP 426) to a sign-in from an app whose number is lower than its own. */
export const APP_TOO_OLD_MESSAGE = 'This app is too old for this server. Update the app.';
