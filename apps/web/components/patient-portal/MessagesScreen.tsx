// apps/web/components/patient-portal/MessagesScreen.tsx
//
// /portal/messages: the conversation (Conversation.tsx) with the texts of the language shown.
// A thin client wrapper so the server page can hand over the first page of messages.
"use client"

import type { PortalMessagesAnswer } from "@firstline/shared/patient-portal"
import { Conversation } from "./Conversation"
import { usePortal } from "./PortalAppShell"

export function MessagesScreen({
  initial,
  callUrl,
  askDetails,
  onTelegram,
}: {
  initial: PortalMessagesAnswer
  callUrl: string | null
  askDetails: boolean
  onTelegram: boolean
}) {
  const { info, t } = usePortal()
  return (
    <Conversation
      initial={initial}
      callUrl={callUrl}
      prefill={askDetails ? t("me", "askPrefill") : undefined}
      onTelegram={onTelegram && info.channel !== "portal"}
    />
  )
}
