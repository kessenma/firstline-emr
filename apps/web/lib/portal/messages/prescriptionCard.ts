// apps/web/lib/portal/messages/prescriptionCard.ts
//
// A prescription sent to a portal patient arrives as one card in their conversation ("New
// prescription from <clinician>" and Open), not as the Telegram link and access code. Pure:
// deliver.ts stores the message this makes, shape.ts turns it back into a PortalMessage card.
//
// The card rides on the stored chat message: its text is the line in the patient's language
// (what the staff chart shows, with the English line as `originalMessage` for staff when the
// patient's language isn't English), and the thread's JSON entry carries `portalCard` with the
// prescription's id. No link and no code are stored: the card opens the patient's own
// Documents page, which needs their portal sign-in and shows the pharmacy QR.

import type { TelegramMessage } from "@/db/schema";
import { toPatientLanguage } from "@firstline/shared/org";
import { fillText, portalText } from "@firstline/shared/patient-portal";
import { isUuid } from "@/lib/portal/session/tokens";

/** The key of the card on a stored message's JSON entry (telegram_threads.messages). */
export const PORTAL_CARD_KEY = "portalCard";

export interface StoredPrescriptionCard {
  kind: "prescription";
  /** rx_orders.id */
  id: string;
}

/** A stored chat message that may carry a card (the JSON entry keeps extra keys as given). */
export type MessageWithCard = TelegramMessage & { [PORTAL_CARD_KEY]?: StoredPrescriptionCard };

/** The card's line in `language` (a stored patient language; unknown ones read as English). */
export function prescriptionCardText(language: string | null | undefined, clinician: string): string {
  return fillText(portalText("chat", "prescriptionCard", toPatientLanguage(language)), { name: clinician.trim() });
}

/**
 * The message deliver.ts stores for a portal patient: the line in their language, the English
 * line for staff when that differs, and the card. Unsigned (the line names the clinician, and the
 * chart and the portal both show the sender).
 */
export function prescriptionCardMessage(input: {
  id: string;
  timestamp: Date;
  rxOrderId: string;
  language: string | null | undefined;
  sender: { name: string; id: string | null };
}): MessageWithCard {
  const text = prescriptionCardText(input.language, input.sender.name);
  const english = prescriptionCardText("English", input.sender.name);
  return {
    id: input.id,
    text,
    sender: input.sender.name,
    senderId: input.sender.id,
    timestamp: input.timestamp,
    type: "text",
    ...(english !== text ? { originalMessage: english } : {}),
    [PORTAL_CARD_KEY]: { kind: "prescription", id: input.rxOrderId },
  };
}

/** The card a stored JSON entry carries, or null (anything but a prescription with a UUID). */
export function storedCardOf(kind: unknown, id: unknown): StoredPrescriptionCard | null {
  return kind === "prescription" && isUuid(id) ? { kind, id } : null;
}
