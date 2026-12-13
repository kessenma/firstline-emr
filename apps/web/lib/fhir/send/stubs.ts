// lib/fhir/send/stubs.ts
// Stand-ins for P3-G's note and surgery senders: every note and surgery is reported as not sent
// yet. The app uses send/notes.ts and send/surgeries.ts (send/index.ts); these remain for
// send.db.test.ts, which checks the job without OpenEMR's own API.

import type { SendNotes, SendSurgery } from "./types";

export const NOT_YET_REASON = "Not sent yet: this version doesn't send notes and surgeries";

export const notesNotYetSent: SendNotes = async ({ notes }) =>
  notes.map((n) => ({ kind: "note", localId: n.id, outcome: "not_sent", reason: NOT_YET_REASON }));

export const surgeryNotYetSent: SendSurgery = async ({ item }) => ({
  kind: "surgery",
  localId: item.id,
  outcome: "not_sent",
  reason: NOT_YET_REASON,
});
