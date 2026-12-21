// apps/web/components/patient-dashboard/ChatThreadModal.tsx
"use client";

import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { ChatThreadView } from "@/components/messages/ChatThreadView";
import type { PatientWithMessages } from "./types/patient-table-types";
import { getAnonymizedName } from "@firstline/shared/patient-utils";

interface ChatThreadModalProps {
  isOpen: boolean;
  onClose: () => void;
  patient: PatientWithMessages | null;
  language?: string;
}

type ChatState =
  | { kind: "loading" }
  | { kind: "ready"; chatId: string }
  | { kind: "refused"; message: string };

/**
 * The patient's Telegram chat over the dashboard. The list carries no chat
 * ids (the chat belongs to the chart), so the modal reads it from the chart:
 * GET /api/patient/{id} applies the chart rule.
 */
export function ChatThreadModal({
  isOpen,
  onClose,
  patient,
  language,
}: ChatThreadModalProps) {
  const [state, setState] = useState<ChatState>({ kind: "loading" });
  const patientId = patient?.id;

  useEffect(() => {
    if (!isOpen || !patientId) return;
    let cancelled = false;
    setState({ kind: "loading" });
    fetch(`/api/patient/${encodeURIComponent(patientId)}`, { credentials: "same-origin" })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (cancelled) return;
        const chatId = res.ok ? body?.patient?.telegramChatId : null;
        if (typeof chatId === "string" && chatId) {
          setState({ kind: "ready", chatId });
        } else if (res.status === 403) {
          setState({
            kind: "refused",
            message: "Open the chart first: this chat belongs to a chart you can't see yet.",
          });
        } else {
          setState({ kind: "refused", message: "This patient has no Telegram chat." });
        }
      })
      .catch(() => {
        if (!cancelled) setState({ kind: "refused", message: "Could not load the chat." });
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, patientId]);

  if (!patient?.hasTelegram) {
    return null;
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={getAnonymizedName(patient.firstName, patient.lastName)}
      size="xl"
      className="!h-[90vh] !max-h-[90vh]"
      scrollable={false}
      noPadding={true}
      contentClassName="!p-0 !overflow-hidden !flex-1"
    >
      {state.kind === "ready" ? (
        <ChatThreadView
          id={state.chatId}
          language={language}
          patientDetails={{
            firstName: patient.firstName || "",
            lastName: patient.lastName || "",
            id: String(patient.id),
          }}
          isEmbedded={true}
        />
      ) : (
        <p className="p-6 text-sm text-muted-foreground">
          {state.kind === "loading" ? "Loading the chat…" : state.message}
        </p>
      )}
    </Modal>
  );
}
