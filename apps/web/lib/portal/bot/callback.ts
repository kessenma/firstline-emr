// apps/web/lib/portal/bot/callback.ts
//
// POST /api/portal-bot/callback: a tap on a `pp:` button, relayed by the bot (contract → Bot ↔
// web). Phase 2 answers the pairing question (`pp:y:<id>` / `pp:n:<id>`); Phase 5 the channel
// choice (`pp:ch:portal` / `pp:ch:telegram`, bot/choice.ts). `pp:open` goes to
// /api/portal-bot/link (Phase 3's bot); if one arrives here it gets the same sign-in link reply
// (Phase 6).
//
// Only the chat that claimed the pairing may answer it, once (pairing.ts checks the chat id);
// the tap must come from that chat's own user (bot chats are private: chat id = user id). The
// edit replaces the question and takes its buttons away, so a second tap finds nothing.

import {
  fillText,
  parsePortalCallback,
  portalText,
  type BotCallbackAnswer,
} from "@firstline/shared/patient-portal";
import type { PatientLanguage } from "@firstline/shared/org";
import { patientForChat } from "@/lib/portal/session/access";
import { answerPairing } from "@/lib/portal/session/pairing";
import { answerChannelChoice } from "./choice";
import { answerLinkRequest } from "./link";

export function pairingAnswered(language: PatientLanguage, approved: boolean, deviceLabel: string): BotCallbackAnswer {
  const text = approved
    ? fillText(portalText("signIn", "botPairingSignedIn", language), { device: deviceLabel })
    : portalText("signIn", "botPairingNotSignedIn", language);
  return { answer: text, editText: text };
}

export function pairingClosed(language: PatientLanguage): BotCallbackAnswer {
  const text = portalText("signIn", "botPairingClosed", language);
  return { answer: text, editText: text };
}

export async function answerCallback(input: {
  chatId: string;
  fromId: string;
  data: unknown;
}): Promise<BotCallbackAnswer> {
  const tap = parsePortalCallback(input.data);
  // The channel choice of a Patient chooses mission (Phase 5): bot/choice.ts.
  if (tap?.kind === "choose") return answerChannelChoice({ ...input, channel: tap.channel });
  // `pp:open` normally goes to /api/portal-bot/link; a bot that relays it here gets the same
  // answer as /portal (a fresh sign-in link for this chat), as the reply.
  if (tap?.kind === "open") {
    return input.fromId === input.chatId ? { answer: "", reply: await answerLinkRequest(input.chatId) } : { answer: "" };
  }
  if (!tap || tap.kind !== "pairing") return { answer: "" };
  const patient = await patientForChat(input.chatId);
  const language = patient?.language ?? "English";
  if (input.fromId !== input.chatId) return pairingClosed(language);
  const answered = await answerPairing(input.chatId, tap.pairingId, tap.answer === "yes");
  if (!answered) return pairingClosed(language);
  return pairingAnswered(language, tap.answer === "yes", answered.deviceLabel);
}
