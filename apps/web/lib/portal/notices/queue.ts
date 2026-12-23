// apps/web/lib/portal/notices/queue.ts
//
// The doorbell queue (docs/features/patient-portal/README.md → Flows → Doorbell). Phase 4 calls
// these from the portal path of deliverToPatient() and from the settings saves; Phase 6 replaces
// this file with the real queue (portal_notices rows, sent by the tick). Until then nothing is
// queued and nothing is skipped: no notice reaches Telegram from here.

/**
 * A staff message was stored for a portal patient: gather it into the patient's one pending
 * doorbell. No-op until Phase 6. Never throws (the message is already stored).
 */
export async function queueDoorbell(_patientId: string): Promise<void> {
  // Phase 6.
}

/**
 * These patients left the portal (their mission or the organization default changed): their
 * pending doorbells are skipped. Runs inside the settings save's transaction (`tx`). Returns how
 * many were skipped; 0 until Phase 6.
 */
export async function skipPendingDoorbells(_patientIds: string[], _tx?: unknown): Promise<number> {
  // Phase 6.
  return 0;
}
