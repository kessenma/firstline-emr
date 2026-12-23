// app/api/telegram-thread/[telegramChatId]/save-message/route.ts
import { notifyPatientMessage } from "@/lib/notifications/patientMessageNotices";
import { markSentOnTelegram } from "@/lib/portal/messageVia";
import { portalReplyFor } from "@/lib/portal/bot/telegramReply";
import type { BotReply } from "@firstline/shared/patient-portal";
import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { verifySessionFromRequest } from "@/lib/dal";
import { constantTimeEqual } from "@/lib/constantTimeEqual";
import { getServerSession } from "next-auth";
import {
  validateTelegramChatId,
  validateRequiredFields,
} from "@/lib/validation";
import {
  getTelegramThreadByChatId,
  addMessageToThread,
  incrementUnreadCount,
} from "@/lib/telegram-db-helpers";
import type { TelegramMessage } from "@/db/schema";
import { isDemo } from "@/lib/demo/config";
import { messageCarriesMedia } from "@/lib/demo/mediaMessages";
import { demoBlockedBody } from "@firstline/shared/demo";

export const dynamic = "force-dynamic";

export async function PATCH(request: NextRequest) {
  try {
    // The bot service is the one caller: it saves what a patient wrote, so
    // the caller is checked against FIRSTLINE_SERVICE_KEY and nothing else.
    const authHeader = request.headers.get("authorization");
    const hasBearerToken = authHeader && authHeader.startsWith("Bearer ");

    if (!hasBearerToken) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // The bearer token must be the FIRSTLINE_SERVICE_KEY
    {
      const token = authHeader.substring(7);
      if (!constantTimeEqual(token, process.env.FIRSTLINE_SERVICE_KEY)) {
        return NextResponse.json({ error: "Invalid token" }, { status: 401 });
      }
    }

    // Extract telegramChatId from URL path
    const url = new URL(request.url);
    const pathParts = url.pathname.split("/").filter(Boolean);
    const telegramChatId = pathParts[pathParts.indexOf("telegram-thread") + 1];

    console.log(
      "[PATCH /api/telegram-thread/:telegramChatId/save-message] Called for chat ID:",
      telegramChatId,
    );

    if (!telegramChatId) {
      return NextResponse.json({ error: "Missing chat ID" }, { status: 400 });
    }

    // Validate chat ID
    const validation = validateTelegramChatId(telegramChatId);
    if (!validation.valid) {
      console.error(
        "[PATCH /api/telegram-thread/:telegramChatId/save-message] Validation failed:",
        validation.error,
      );
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    // Parse the request body
    const messageData = await request.json();

    // A demo keeps photos and voice notes on the device: messages are text only.
    if (messageCarriesMedia(messageData) && (await isDemo())) {
      return NextResponse.json(demoBlockedBody(), { status: 403 });
    }

    // Validate required fields
    const fieldValidation = validateRequiredFields(messageData, [
      "text",
      "sender",
    ]);
    if (!fieldValidation.valid) {
      console.error(
        "[PATCH /api/telegram-thread/:telegramChatId/save-message] Missing required fields:",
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
        `[PATCH /api/telegram-thread/:telegramChatId/save-message] Thread not found for chat ID: ${telegramChatId}`,
      );
      return NextResponse.json({ error: "Thread not found" }, { status: 404 });
    }

    // Create a new message with proper structure
    const newMessage: TelegramMessage = {
      id: randomUUID(),
      text: messageData.text || "",
      sender: messageData.sender || "Unknown",
      senderId: messageData.senderId || null,
      timestamp: messageData.timestamp
        ? new Date(messageData.timestamp)
        : new Date(),
      type: messageData.type || "text",
      mediaUrl: messageData.mediaUrl || undefined,
      replyTo: messageData.replyTo || undefined,
      forwardedFrom: messageData.forwardedFrom || undefined,
    };

    console.log(
      `[PATCH /api/telegram-thread/:telegramChatId/save-message] Saving message to thread ${telegramChatId}`,
    );

    // Add the message to the thread
    const updatedThread = await addMessageToThread(telegramChatId, newMessage);

    // Increment unread count
    await incrementUnreadCount(telegramChatId, 1);

    console.log(
      `[PATCH /api/telegram-thread/:telegramChatId/save-message] Message saved successfully`,
    );

    // Get the saved message (last message in the array)
    const messages = (updatedThread.messages as TelegramMessage[]) || [];
    const savedMessage = messages[messages.length - 1];

    // Tell the care team outside the app. Never throws, not awaited: saving
    // the patient's message must not wait on or fail because of it.
    let reply: BotReply | undefined;
    if (newMessage.sender === "patient") {
      void notifyPatientMessage({
        chatId: telegramChatId,
        patientId: thread.patientId ?? null,
        messageId: newMessage.id,
        type: newMessage.type,
        text: newMessage.text,
      });
      // A portal patient wrote in Telegram: the chart marks it "sent on Telegram" (Q5).
      await markSentOnTelegram(thread.patientId ?? null, newMessage.id);
      // ...and the bot answers with the portal reply, at most once per 10 minutes (D7).
      reply = await portalReplyFor(thread.patientId ?? null);
    }

    // Real-time WebSocket broadcasting removed

    return NextResponse.json({
      success: true,
      savedMessage: {
        id: savedMessage.id,
        text: savedMessage.text,
        sender: savedMessage.sender,
        senderId: savedMessage.senderId,
        timestamp: savedMessage.timestamp,
        type: savedMessage.type,
        mediaUrl: savedMessage.mediaUrl,
      },
      ...(reply ? { reply } : {}),
    });
  } catch (error) {
    console.error(
      "[PATCH /api/telegram-thread/:telegramChatId/save-message] Error:",
      error,
    );
    return NextResponse.json(
      { error: "Failed to save message" },
      { status: 500 },
    );
  }
}
