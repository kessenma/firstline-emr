"use client";

import type React from "react";

import { useCallback } from "react";
import type { TelegramMessage } from "./types";
import { useDemo } from "@/components/demo/useDemo";
import { keepDemoMedia } from "@/components/demo/demoMedia";
import { sendChatAudio, sendChatImage } from "./chatMediaSend";

export const useMediaHandling = (
  telegramChatId: string,
  setMessages: React.Dispatch<React.SetStateAction<TelegramMessage[]>>,
  setIsLoading: (loading: boolean) => void,
) => {
  const getSignedUrl = useCallback(async (filePath: string) => {
    try {
      // Use proxy mode to fetch media through the backend, avoiding CORS and certificate issues
      const response = await fetch(
        `/api/media/get-signed-url?filePath=${encodeURIComponent(filePath)}&proxy=true`,
      );
      if (!response.ok) {
        throw new Error(`API responded with status: ${response.status}`);
      }
      // Proxy mode returns binary data, create blob URL for display
      const blob = await response.blob();
      return URL.createObjectURL(blob);
    } catch (error) {
      console.error("Error fetching media:", error);
      return null;
    }
  }, []);

  // On a demo the file stays on the device and nothing is sent; anywhere else
  // these make the same requests as always (see chatMediaSend.ts).
  const demo = useDemo() !== null;

  const sendImage = useCallback(
    (file: File) =>
      sendChatImage(
        { telegramChatId, demo, setMessages, setIsLoading, getSignedUrl, keep: keepDemoMedia },
        file,
      ),
    [telegramChatId, demo, getSignedUrl, setMessages, setIsLoading],
  );

  const sendAudioMessage = useCallback(
    (blob: Blob, duration: number) =>
      sendChatAudio(
        { telegramChatId, demo, setMessages, setIsLoading, getSignedUrl, keep: keepDemoMedia },
        blob,
        duration,
      ),
    [telegramChatId, demo, getSignedUrl, setMessages, setIsLoading],
  );

  return {
    getSignedUrl,
    sendImage,
    sendAudioMessage,
  };
};
