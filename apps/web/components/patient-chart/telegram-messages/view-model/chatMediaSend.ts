// apps/web/components/patient-chart/telegram-messages/view-model/chatMediaSend.ts
//
// Sending a photo or a voice note in the patient chat, as plain functions the
// hook (useMediaHandling) wraps and the tests call without a browser.
//
// On an organization's server: upload the file, tell Telegram, show the
// message. The requests are the ones the hook always made.
// On a demo: the file is kept on the device and shown in the thread with the
// demo label; no request is made (docs/features/demo-mode-plan.md, D10).

import type React from "react";
import {
  demoChatScope,
  refuseUploadInDemo,
  type DemoMediaInput,
  type DemoMediaItem,
} from "@/lib/demo/tryMedia";
import type { TelegramMessage } from "./types";
import messageCache from "./messageCache";

export interface ChatMediaDeps {
  telegramChatId: string;
  /** The page's demo flag (the `demo` field of the organization profile). */
  demo: boolean;
  setMessages: React.Dispatch<React.SetStateAction<TelegramMessage[]>>;
  setIsLoading: (loading: boolean) => void;
  getSignedUrl: (filePath: string) => Promise<string | null>;
  /** Puts a file into the page's demo store. Only called on a demo. */
  keep: (input: DemoMediaInput) => DemoMediaItem;
}

/**
 * POST a file to one of the chat's upload routes. Refuses on a demo before
 * any request (the second line: the functions below never get here there).
 */
export async function postChatFile(
  url: string,
  formData: FormData,
  demo: boolean,
): Promise<Response> {
  refuseUploadInDemo(demo);
  return fetch(url, {
    method: "POST",
    body: formData,
  });
}

/**
 * Ask the server to send an uploaded file to the patient. Refuses on a demo
 * too: there is no uploaded file to point at, and a link to one must never be
 * stored from a visitor's device.
 */
export async function postChatMediaMessage(
  url: string,
  body: { mediaUrl: string; caption: string },
  demo: boolean,
): Promise<Response> {
  refuseUploadInDemo(demo);
  return fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function sendChatImage(deps: ChatMediaDeps, file: File): Promise<void> {
  const { telegramChatId, demo, getSignedUrl, setMessages, setIsLoading } = deps;
  if (!telegramChatId) {
    console.error("Telegram Chat ID is missing.");
    return;
  }

  if (demo) {
    deps.keep({
      scope: demoChatScope(telegramChatId),
      kind: "photo",
      blob: file,
      fileName: file.name,
    });
    return;
  }

  console.log("[DEBUG] File object:", file);
  console.log("[DEBUG] Telegram Chat ID:", telegramChatId);
  setIsLoading(true);

  try {
    // Step 1: Upload the photo
    const formData = new FormData();
    formData.append("file", file);
    formData.append("telegramChatId", telegramChatId);

    const uploadResponse = await postChatFile(
      `/api/telegram-thread/${telegramChatId}/upload-photo`,
      formData,
      demo,
    );

    if (!uploadResponse.ok) {
      throw new Error("Failed to upload photo file to Digital Ocean");
    }

    const { signedUrl, filePath } = await uploadResponse.json();
    console.log("[INFO] Photo uploaded successfully. Signed URL:", signedUrl);

    // Step 2: Send the photo to the Telegram API
    const sendPhotoUrl = `/api/telegram-thread/${telegramChatId}/send-photo`;
    console.log("[DEBUG] Sending photo to Telegram via:", sendPhotoUrl);

    const response = await postChatMediaMessage(
      sendPhotoUrl,
      {
        mediaUrl: signedUrl, // Use the signed URL for Telegram
        caption: "Optional caption for the image",
      },
      demo,
    );

    if (!response.ok) {
      const errorText = await response.text();
      console.error("[ERROR] Failed to send photo to Telegram:", errorText);
      throw new Error(errorText);
    }

    const data = await response.json();
    console.log("[INFO] Photo sent to Telegram successfully:", data);

    // Step 3: Fetch the signed URL for displaying in the view
    const signedDisplayUrl = await getSignedUrl(filePath);
    console.log("[INFO] Retrieved signed display URL:", signedDisplayUrl);

    // Step 4: Update state with the new message using the signed URL
    setMessages((prevMessages) => [
      ...prevMessages,
      {
        _id: data.savedMessage._id,
        text: "Image sent",
        sender: "You",
        timestamp: new Date(data.savedMessage.timestamp),
        isSelf: true,
        type: "image",
        mediaUrl: filePath, // Store filePath for reference
        signedUrl: signedDisplayUrl ?? undefined, // Display signed URL in the UI
      },
    ]);

    // Invalidate cache since we added a new message
    messageCache.invalidateMessages(telegramChatId);
  } catch (error) {
    console.error("Error sending image:", error);
  } finally {
    setIsLoading(false);
  }
}

export async function sendChatAudio(
  deps: ChatMediaDeps,
  blob: Blob,
  duration: number,
): Promise<void> {
  const { telegramChatId, demo, setMessages, setIsLoading } = deps;
  if (!telegramChatId) {
    console.error("Telegram Chat ID is missing.");
    return;
  }

  if (demo) {
    deps.keep({
      scope: demoChatScope(telegramChatId),
      kind: "voice",
      blob,
      durationSeconds: duration,
    });
    return;
  }

  setIsLoading(true);
  try {
    const formData = new FormData();
    formData.append("file", blob);
    formData.append("telegramChatId", telegramChatId);
    formData.append("duration", duration.toString());

    const uploadResponse = await postChatFile(
      `/api/telegram-thread/${telegramChatId}/upload-audio`,
      formData,
      demo,
    );

    if (!uploadResponse.ok) {
      throw new Error("Failed to upload audio file");
    }

    const { signedUrl, filePath } = await uploadResponse.json();

    const response = await postChatMediaMessage(
      `/api/telegram-thread/${telegramChatId}/send-audio`,
      {
        mediaUrl: signedUrl,
        caption: `Audio message (${Math.round(duration)} seconds)`,
      },
      demo,
    );

    if (!response.ok) {
      throw new Error("Failed to send audio to Telegram");
    }

    const data = await response.json();

    // Add the message to local state with the signedUrl so it appears immediately
    setMessages((prevMessages) => [
      ...prevMessages,
      {
        _id: data.savedMessage._id,
        text: "Audio sent",
        sender: "You",
        timestamp: new Date(data.savedMessage.timestamp),
        isSelf: true,
        type: "audio",
        mediaUrl: filePath,
        signedUrl: signedUrl,
      },
    ]);
  } catch (error) {
    console.error("Error sending audio message:", error);
  } finally {
    setIsLoading(false);
  }
}
