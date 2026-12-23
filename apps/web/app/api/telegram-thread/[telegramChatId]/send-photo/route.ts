// app/api/telegram-thread/[telegramChatId]/send-photo/route.ts
import { clearPatientMessageNotice } from "@/lib/notifications/patientMessageNotices";
import { NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { denyUnlessThreadAccess } from "@/lib/telegram-thread-access";
import {
  validateTelegramChatId,
  validateRequiredFields,
} from "@/lib/validation";
import { getTelegramThreadByChatId } from "@/lib/telegram-db-helpers";
import {
  deliverToPatient,
  TelegramMediaRefusedError,
  TelegramNotConfiguredError,
  type DeliverResult,
} from "@/lib/patient-channel/deliver";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  props: { params: Promise<{ telegramChatId: string }> },
) {
  try {
    // Check authentication
    const session = await verifySessionFromRequest(request);
    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized access. Please log in." },
        { status: 401 },
      );
    }

    const params = await props.params;
    const { telegramChatId } = params;

    const threadDenied = await denyUnlessThreadAccess(session, telegramChatId);
    if (threadDenied) return threadDenied;
    // Replying counts as having read the thread.
    void clearPatientMessageNotice(telegramChatId, session.userId);

    console.log(
      "[POST /api/telegram-thread/:telegramChatId/send-photo] Called for chat ID:",
      telegramChatId,
    );

    // Validate chat ID
    const validation = validateTelegramChatId(telegramChatId);
    if (!validation.valid) {
      console.error(
        "[POST /api/telegram-thread/:telegramChatId/send-photo] Validation failed:",
        validation.error,
      );
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    // Parse request body
    const body = await request.json();
    const { mediaUrl, caption } = body;

    // Validate required fields
    const fieldValidation = validateRequiredFields({ mediaUrl }, ["mediaUrl"]);
    if (!fieldValidation.valid) {
      console.error(
        "[POST /api/telegram-thread/:telegramChatId/send-photo] Missing required fields:",
        fieldValidation.error,
      );
      return NextResponse.json(
        { error: fieldValidation.error },
        { status: 400 },
      );
    }

    // Check if thread exists
    const thread = await getTelegramThreadByChatId(telegramChatId);
    if (!thread) {
      console.error(
        `[POST /api/telegram-thread/:telegramChatId/send-photo] Thread not found for chat ID: ${telegramChatId}`,
      );
      return NextResponse.json({ error: "Thread not found" }, { status: 404 });
    }

    // Get sender name from session
    const { firstName, lastName, userId: id } = session;
    const senderName =
      `${firstName || ""} ${lastName || ""}`.trim() || "System";
    const senderId = id || null;

    console.log(
      `[POST /api/telegram-thread/:telegramChatId/send-photo] Sending photo to Telegram chat ${telegramChatId}`,
    );

    // The caption is signed "-- Name" and the photo goes to Telegram's own servers, whatever
    // TELEGRAM_BOT_API_URL says (lib/patient-channel/deliver.ts keeps both as they were).
    let delivered: DeliverResult;
    try {
      delivered = await deliverToPatient({
        chatId: telegramChatId,
        patientId: thread.patientId ?? null,
        sender: { name: senderName, id: senderId },
        delivery: { kind: "photo", mediaUrl, caption },
      });
    } catch (sendError) {
      if (sendError instanceof TelegramNotConfiguredError) {
        console.error(
          "[POST /api/telegram-thread/:telegramChatId/send-photo] Telegram bot token is missing",
        );
        return NextResponse.json(
          { error: "Telegram bot token is not configured" },
          { status: 500 },
        );
      }
      if (sendError instanceof TelegramMediaRefusedError) {
        console.error(
          "[POST /api/telegram-thread/:telegramChatId/send-photo] Telegram API error:",
          sendError.details,
        );
        return NextResponse.json(
          { error: "Failed to send photo to Telegram", details: sendError.details },
          { status: sendError.status },
        );
      }
      throw sendError;
    }

    console.log(
      `[POST /api/telegram-thread/:telegramChatId/send-photo] Photo sent to Telegram successfully`,
    );

    const newMessage = delivered.savedMessage;
    return NextResponse.json({
      success: true,
      message: "Photo sent and saved successfully",
      telegramResponse: delivered.telegramResponse,
      savedMessage: {
        id: newMessage.id,
        text: newMessage.text,
        sender: newMessage.sender,
        senderId: newMessage.senderId,
        timestamp: newMessage.timestamp,
        type: newMessage.type,
        mediaUrl: newMessage.mediaUrl,
      },
    });
  } catch (error) {
    console.error(
      "[POST /api/telegram-thread/:telegramChatId/send-photo] Error:",
      error,
    );
    return NextResponse.json(
      { error: "Failed to send photo" },
      { status: 500 },
    );
  }
}
