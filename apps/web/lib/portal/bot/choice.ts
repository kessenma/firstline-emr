// apps/web/lib/portal/bot/choice.ts
//
// A tap on the channel choice buttons in Telegram (`pp:ch:portal`, `pp:ch:telegram`; contract →
// Bot ↔ web), relayed by the bot to /api/portal-bot/callback. Saves the pick like the portal's Me
// page does (lib/portal/choice.ts, via `bot`) and answers in the patient's language; the edit
// replaces the question, so its buttons go away. Only the chat's own user may choose, and only
// while the patient's mission lets them.

import type { ChannelChoice, BotCallbackAnswer } from "@firstline/shared/patient-portal";
import { fillText, portalText } from "@firstline/shared/patient-portal";
import { getOrgDisplayName } from "@/lib/org/profile";
import { saveChannelChoice } from "@/lib/portal/choice";
import { patientForChat } from "@/lib/portal/session/access";

export async function answerChannelChoice(input: {
  chatId: string;
  fromId: string;
  channel: ChannelChoice;
}): Promise<BotCallbackAnswer> {
  const patient = await patientForChat(input.chatId);
  const language = patient?.language ?? "English";
  const closed = portalText("me", "botChoiceClosed", language);
  if (!patient || input.fromId !== input.chatId) return { answer: closed, editText: closed };
  const result = await saveChannelChoice(patient.patientId, input.channel, "bot");
  if (!result.saved) return { answer: closed, editText: closed };
  const text = fillText(
    portalText("me", input.channel === "portal" ? "botChosePortal" : "botChoseTelegram", language),
    { clinic: await getOrgDisplayName() },
  );
  return { answer: text, editText: text };
}
