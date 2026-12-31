// Docs: https://docs.firstline.care/patients/for-pharmacists/
// apps/web/lib/rx/pharmacyMode.ts
//
// How pharmacists reach a prescription: the one switch point (docs/features/org-modules/README.md,
// D15; Kyle, ORG14: "Keep today's link and code; plan only the switch point; decide after talking
// to the telehealth client"). Today there is one mode and no setting:
//
//   link   no pharmacist accounts. The pharmacist opens the patient's prescription link or QR,
//          unlocks it with the 6-digit code and records what was given (app/rx-order/pharmacy,
//          app/api/rx-order-qr-code/pharmacy)
//
// A later mode with pharmacist accounts (plan Phase 9) joins PHARMACY_MODES and is read from a
// setting here; the two pharmacy page routes already ask this file, so nothing else decides.
// No imports: safe for server and client code alike.

export const PHARMACY_MODES = ["link"] as const;
export type PharmacyMode = (typeof PHARMACY_MODES)[number];

/** The organization's pharmacist mode. Always `link` until Phase 9 adds a setting. */
export function pharmacyMode(): PharmacyMode {
  return "link";
}

/** Does the link-and-code pharmacy page answer in this mode? */
export function pharmacyLinkOpen(mode: PharmacyMode = pharmacyMode()): boolean {
  return mode === "link";
}
