// apps/web/lib/portal/bot/pairing.ts
//
// POST /api/portal-bot/pairing/claim (README → Flows → "Sign-in B", D23). The bot hands over
// every text that looks like a sign-in code before it tries link codes. This decides:
//
//   - the chat isn't linked to exactly one patient, or the patient may not use the portal →
//     {matched: false}, no reply: today's handling runs as if nothing happened;
//   - the chat already typed maxBadCodes wrong codes in the window → a "wait" reply;
//   - the code matches a live sign-in screen → "Sign in on <device>?" with Yes / No;
//   - otherwise → a wrong code is counted and the "doesn't match" reply goes out, then today's
//     handling runs (the text is saved to the chart as now).

import {
  fillText,
  normalizePairingCode,
  portalText,
  PORTAL_CALLBACKS,
  PORTAL_TIMINGS,
  type BotPairingClaimAnswer,
} from "@firstline/shared/patient-portal";
import type { PatientLanguage } from "@firstline/shared/org";
import { patientForChat, portalAccessFor } from "@/lib/portal/session/access";
import { claimPairingCode } from "@/lib/portal/session/pairing";

/** The Yes / No question for a matched code. Pure. */
export function pairingQuestion(language: PatientLanguage, pairingId: string, deviceLabel: string): BotPairingClaimAnswer {
  return {
    matched: true,
    reply: {
      text: fillText(portalText("signIn", "botPairingQuestion", language), { device: deviceLabel }),
      callbackButtons: [
        [
          { text: portalText("signIn", "botPairingYes", language), data: PORTAL_CALLBACKS.pairingYes(pairingId) },
          { text: portalText("signIn", "botPairingNo", language), data: PORTAL_CALLBACKS.pairingNo(pairingId) },
        ],
      ],
    },
  };
}

export async function answerPairingClaim(chatId: string, rawCode: unknown): Promise<BotPairingClaimAnswer> {
  const code = normalizePairingCode(rawCode);
  if (!code) return { matched: false };
  const patient = await patientForChat(chatId);
  if (!patient) return { matched: false };
  if (!(await portalAccessFor(patient.patientId)).allowed) return { matched: false };

  const claim = await claimPairingCode(chatId, patient.patientId, code);
  if (claim.ok) return pairingQuestion(patient.language, claim.pairingId, claim.deviceLabel);
  if (claim.reason === "too_many") {
    return {
      matched: false,
      reply: {
        text: fillText(portalText("signIn", "botPairingTooMany", patient.language), {
          minutes: PORTAL_TIMINGS.badCodeWindowMin,
        }),
      },
    };
  }
  return { matched: false, reply: { text: portalText("signIn", "botPairingNoMatch", patient.language) } };
}
