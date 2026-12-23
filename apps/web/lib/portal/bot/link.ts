// apps/web/lib/portal/bot/link.ts
//
// POST /api/portal-bot/link (README → Flows → "Sign-in A"): the patient sent /portal, /start
// portal or tapped "Open my portal". The web decides, the bot relays (D20): the answer is the
// final text in the patient's language, with the sign-in link on a URL button. The link carries
// the token in the fragment, so a GET of the page never sends it to the server or its logs.
//
// A chat that isn't linked to exactly one patient, or a patient who may not use the portal, gets
// "The portal isn't used for your care right now." and no link (D19, D23).

import { fillText, portalText, PORTAL_TIMINGS, type BotReply } from "@firstline/shared/patient-portal";
import { LANGUAGE_TAGS, type PatientLanguage } from "@firstline/shared/org";
import { getOrgDisplayName } from "@/lib/org/profile";
import { getServerBaseUrl } from "@/lib/org/serverUrl";
import { patientForChat, portalAccessFor } from "@/lib/portal/session/access";
import { issueLink } from "@/lib/portal/session/links";

/** The address of the link landing page with a token (language in the query, token in the fragment). */
export function signInLinkUrl(baseUrl: string, token: string, language: PatientLanguage): string {
  const lang = language === "English" ? "" : `?lang=${encodeURIComponent(LANGUAGE_TAGS[language])}`;
  return `${baseUrl.replace(/\/+$/, "")}/portal/open${lang}#${token}`;
}

/** The reply a chat that can't use the portal gets. */
export function notUsedReply(language: PatientLanguage): BotReply {
  return { text: portalText("signIn", "notUsed", language) };
}

/** The reply with a fresh link. Pure: the token and names are passed in. */
export function linkReply(input: {
  language: PatientLanguage;
  clinic: string;
  url: string;
}): BotReply {
  return {
    text: fillText(portalText("signIn", "botLinkText", input.language), {
      clinic: input.clinic,
      minutes: PORTAL_TIMINGS.linkTtlMin,
    }),
    urlButton: { label: portalText("signIn", "botLinkButton", input.language), url: input.url },
  };
}

export async function answerLinkRequest(chatId: string): Promise<BotReply> {
  const patient = await patientForChat(chatId);
  if (!patient) return notUsedReply("English");
  const access = await portalAccessFor(patient.patientId);
  if (!access.allowed) return notUsedReply(patient.language);
  const token = await issueLink(patient.patientId, chatId);
  return linkReply({
    language: patient.language,
    clinic: await getOrgDisplayName(),
    url: signInLinkUrl(getServerBaseUrl(), token, patient.language),
  });
}
