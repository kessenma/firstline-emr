// apps/web/lib/portal/session/endTexts.ts
//
// The sentence the signed-out page shows for each way a sign-in ends, in the patient's
// language, with the mission's numbers (D16: "Every sign-out and expiry text is written for
// patients and translated"). Pure.

import type { PatientLanguage } from "@firstline/shared/org";
import { fillText, portalText, type SessionEndReason } from "@firstline/shared/patient-portal";

export function endTextFor(input: {
  reason: SessionEndReason | null;
  idleMinutes: number | null;
  maxHours: number | null;
  clinic: string;
  language: PatientLanguage;
}): string {
  const { language, clinic } = input;
  const t = (key: Parameters<typeof portalText<"signIn">>[1], values: Record<string, string | number> = {}) =>
    fillText(portalText("signIn", key, language), { clinic, ...values });
  switch (input.reason) {
    case "signed_out":
      return t("endSignedOut");
    case "signed_out_everywhere":
      return t("endEverywhere");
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
