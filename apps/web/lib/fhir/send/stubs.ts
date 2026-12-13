// lib/fhir/send/stubs.ts
// Stand-ins for P3-G's note and surgery senders until they merge: every note and surgery is
// reported as not sent yet. The lead swaps these for send/notes.ts and send/surgeries.ts in
// send/index.ts.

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
