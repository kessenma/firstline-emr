// apps/web/lib/portal/session/endTexts.ts
//
// The sentence the signed-out page shows for each way a sign-in ends, in the patient's
// language, with the mission's numbers (D16: "Every sign-out and expiry text is written for
// patients and translated"). Pure.
//
// Sign out and Sign out everywhere read differently on the device that pressed them ("You
// signed out.") and on the devices they ended ("You were signed out from another device.").
// The signed-out page tells them apart by where the reason came from: the device that signed
// out had its cookie cleared by the sign-out answer (app/api/portal/sign-out) and passes the
// reason in the address, while a device ended from elsewhere still holds its cookie, and the
// reason comes from that session row. A device can't end its own sign-in from the devices list
// (app/api/portal/me/devices/[id]), so a `signed_out` row this browser still holds was ended
// from another device.

import type { PatientLanguage } from "@firstline/shared/org";
import { fillText, portalText, type SessionEndReason } from "@firstline/shared/patient-portal";

/**
 * Why the sign-in ended, as the signed-out page reads it: the session row the cookie still
 * points at wins (and then a sign-out came from elsewhere); without one, the `?reason=` the
 * page was sent with (this device's own Sign out, or a mode change it made).
 */
export function signedOutReason(
  rowReason: SessionEndReason | null | undefined,
  addressReason: SessionEndReason | null,
): { reason: SessionEndReason | null; endedElsewhere: boolean } {
  if (rowReason) return { reason: rowReason, endedElsewhere: true };
  return { reason: addressReason, endedElsewhere: false };
}

export function endTextFor(input: {
  reason: SessionEndReason | null;
  idleMinutes: number | null;
  maxHours: number | null;
  clinic: string;
  language: PatientLanguage;
  /** The reason was read from the session row this browser's cookie still points at. */
  endedElsewhere?: boolean;
}): string {
  const { language, clinic } = input;
  const t = (key: Parameters<typeof portalText<"signIn">>[1], values: Record<string, string | number> = {}) =>
    fillText(portalText("signIn", key, language), { clinic, ...values });
  switch (input.reason) {
    case "signed_out":
      return input.endedElsewhere ? t("endElsewhere") : t("endSignedOut");
    case "signed_out_everywhere":
      return input.endedElsewhere ? t("endElsewhere") : t("endEverywhere");
    case "idle":
      return input.idleMinutes ? t("endIdle", { minutes: input.idleMinutes }) : t("endUnknown");
    case "max_age":
      if (!input.maxHours) return t("endUnknown");
      return input.maxHours === 1 ? t("endMaxAgeOneHour") : t("endMaxAge", { hours: input.maxHours });
    case "mode_changed":
      return t("endModeChanged");
    case "relinked":
      return t("endRelinked");
    case "admin_ended":
      return t("endAdmin");
    default:
      return t("endUnknown");
  }
}
