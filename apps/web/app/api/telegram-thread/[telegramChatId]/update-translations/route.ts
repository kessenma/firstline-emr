// apps/web/app/api/telegram-thread/[telegramChatId]/update-translations/route.ts

import { NextRequest, NextResponse } from "next/server";
import { denyUnlessThreadAccess } from "@/lib/telegram-thread-access";
import { verifySessionFromRequest } from "@/lib/dal";
import { applyMessageTranslations } from "@/lib/telegram-db-helpers";
import {
  isMessageTranslationItem,
  type UpdateTranslationsAnswer,
} from "@firstline/shared/messaging";

/**
 * PATCH /api/telegram-thread/[telegramChatId]/update-translations
 *
 * Updates translation fields for specific messages in a thread.
 * Requires authentication (session).
 *
 * The body and the answer are defined once in @firstline/shared/messaging
 * (messageTranslations.ts), for this route and for the phone.
 *
 * @param telegramChatId - Telegram chat ID (from URL path)
 * @param body - Array of message updates with { id, translatedText, isTranslated, showTranslated }
 * @returns { success, updatedCount, unknownIds }: how many items were stored on a message,
 *   and the ids no message of the chat has (nothing is stored for those)
 *
 * @example
 * curl -X PATCH -H "Cookie: next-auth.session-token=..." \
 *   -H "Content-Type: application/json" \
 *   -d '{"translations": [{"id": "msg123", "translatedText": "Hello", "isTranslated": true, "showTranslated": true}]}' \
 *   http://localhost:3000/api/telegram-thread/123456789/update-translations
 */
export async function PATCH(
  request: NextRequest,
  props: { params: Promise<{ telegramChatId: string }> },
) {
  // Authentication using DAL
  const session = await verifySessionFromRequest(request);
  if (!session) {
    console.warn("[update-translations] Unauthorized - No valid user");
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const params = await props.params;
  const { telegramChatId } = params;

  const threadDenied = await denyUnlessThreadAccess(session, telegramChatId);
  if (threadDenied) return threadDenied;

  console.log(
    "[update-translations] PATCH request for chat ID:",
    telegramChatId,
  );

  if (!telegramChatId) {
    console.error("[update-translations] Telegram Chat ID is missing");
    return NextResponse.json(
      { error: "Telegram Chat ID is required" },
      { status: 400 },
    );
  }

  try {
    const body = await request.json();
    const { translations } = body;

    if (!Array.isArray(translations) || translations.length === 0) {
      return NextResponse.json(
        { error: "Translations array is required" },
        { status: 400 },
      );
    }

    // Every item must name its message as `id` and carry its text. Anything else is
    // refused whole: an item this route cannot place must not be answered as saved.
    if (!translations.every(isMessageTranslationItem)) {
      console.warn(
        "[update-translations] Refused: an item without a message id or a translated text",
      );
      return NextResponse.json(
        { error: "Each translation needs the id of its message and its translated text" },
        { status: 400 },
      );
    }

    console.log(
      `[update-translations] ${translations.length} item(s) received`,
    );

    // Under a row lock, so a message saved meanwhile isn't dropped from the list.
    const applied = await applyMessageTranslations(telegramChatId, translations);

    if (!applied) {
      console.error(
        `[update-translations] Thread not found for Chat ID: ${telegramChatId}`,
      );
      return NextResponse.json({ error: "Thread not found" }, { status: 404 });
    }

    console.log(
      `[update-translations] Stored ${applied.storedIds.length} of ${translations.length} for chat ${telegramChatId}` +
        (applied.unknownIds.length > 0
          ? ` (${applied.unknownIds.length} named no message of the chat)`
          : ""),
    );

    // What was really stored: an item whose id no message of the chat has is not counted.
    const answer: UpdateTranslationsAnswer = {
      success: applied.storedIds.length > 0,
      updatedCount: applied.storedIds.length,
      unknownIds: applied.unknownIds,
    };
    return NextResponse.json(answer);
  } catch (error) {
    console.error("[update-translations] Error updating translations:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

export const dynamic = "force-dynamic";
