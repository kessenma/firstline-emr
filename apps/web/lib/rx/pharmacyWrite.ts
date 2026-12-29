// apps/web/lib/rx/pharmacyWrite.ts
//
// Whether a pharmacy may record fulfilment on a prescription, and the answer when it may not
// (PATCH /api/rx-order-qr-code/pharmacy/[uuid]). Kept apart from the route so the rule can be
// tested without a request.

import {
  isPrescriptionCancelled,
  isPrescriptionExpired,
  PRESCRIPTION_EXPIRED_MESSAGE,
} from "@firstline/shared/medications";

export interface PharmacyWriteRefusal {
  status: 409;
  body: { error: string; reason?: string };
}

export function refusePharmacyWrite(
  rxOrder: {
    validTill?: Date | string | null;
    submitted?: boolean | null;
    cancelledAt?: Date | string | null;
  },
  now: Date,
): PharmacyWriteRefusal | null {
  // Cancelled is not the same as dispensed, so it needs its own guard: `submitted` stays
  // false on a withdrawn script.
  if (isPrescriptionCancelled(rxOrder)) {
    return { status: 409, body: { error: "This prescription has been cancelled", reason: "cancelled" } };
  }

  // An order already marked completed is final: reopening it is a clinic decision, not a
  // pharmacy one.
  if (rxOrder.submitted) {
    return { status: 409, body: { error: "This prescription has already been dispensed" } };
  }

  // Past its valid-till date a prescription may not be dispensed (Q17). The pharmacist can
  // still cancel it (its own route), which tells the patient and the care team.
  if (isPrescriptionExpired(rxOrder, now)) {
    return { status: 409, body: { error: PRESCRIPTION_EXPIRED_MESSAGE, reason: "expired" } };
  }

  return null;
}
