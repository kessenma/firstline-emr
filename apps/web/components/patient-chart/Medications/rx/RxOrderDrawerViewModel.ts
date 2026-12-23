// Docs: https://docs.firstline.care/clinicians/prescriptions/
// apps/web/components/patient-chart/Medications/rx/RxOrderDrawerViewModel.ts

import { useEffect, useMemo, useState } from "react";
import {
  describePrescriptionCancellation,
  describePrescriptionDelivery,
  getPrescriptionLink,
  hasSentPrescriptionLink,
  isPrescriptionCancelled,
  prescriptionCancelToast,
  type PrescriptionCancelFailureReason,
  prescriptionLinkCopiedToast,
  prescriptionMissingLinkToast,
  prescriptionSendFailureFrom,
  prescriptionSendToast,
  type PrescriptionSendFailureReason,
  type RxOrder,
} from "@firstline/shared/medications";
import { getPatientChannel } from "@firstline/shared/messaging";
import { useToast } from "@/components/hooks/useToast";
import { currentI18n } from "@firstline/shared/i18n";

export type RxSendState = "idle" | "sending" | "sent" | "failed";
export type RxCancelState = "idle" | "cancelling" | "cancelled" | "failed";

export function useRxOrderDrawerViewModel(
  initialRxOrder: RxOrder | null,
  patientId: string | undefined,
  telegramChatId?: string | null,
) {
  const [rxOrder, setRxOrder] = useState<RxOrder | null>(null);
  const [sendState, setSendState] = useState<RxSendState>("idle");
  const [cancelState, setCancelState] = useState<RxCancelState>("idle");
  const { setToast } = useToast();

  useEffect(() => {
    if (initialRxOrder) {
      setRxOrder(initialRxOrder);
      // A different prescription is a different send, and a different cancel.
      setSendState("idle");
      setCancelState("idle");
    }
  }, [initialRxOrder]);

  const patientRxUrl = getPrescriptionLink(rxOrder);

  // The shared lines and toasts are written for whoever reads this screen.
  const reader = currentI18n();

  const delivery = useMemo(
    () => describePrescriptionDelivery(rxOrder ?? {}, reader),
    [rxOrder, reader],
  );

  // The local state covers the moment between a successful send and the
  // refreshed row arriving.
  const alreadySent = hasSentPrescriptionLink(rxOrder) || sendState === "sent";

  const channel = getPatientChannel({ telegramChatId });

  const cancellation = describePrescriptionCancellation(rxOrder ?? {}, reader);
  const cancelled = isPrescriptionCancelled(rxOrder ?? {});

  const copyLink = () => {
    if (!patientRxUrl) {
      setToast(prescriptionMissingLinkToast(reader));
      return;
    }

    navigator.clipboard.writeText(patientRxUrl);
    setToast(prescriptionLinkCopiedToast(reader));
  };

  /**
   * Sends the link to the patient over their messaging channel.
   *
   * Replaces the old `copyMessage`, which wrote the message to the clipboard
   * while its button read like a send. One server call both delivers and
   * records the send, so the greyed-out state cannot disagree with reality.
   */
  const sendToPatient = async (): Promise<boolean> => {
    if (!rxOrder || !patientId) return false;

    setSendState("sending");

    try {
      const response = await fetch(
        `/api/patient/${patientId}/medications/rx-order/${rxOrder.id}/send-to-patient`,
        { method: "POST", headers: { "Content-Type": "application/json" } },
      );

      if (response.ok) {
        const data = await response.json();
        // Patched from the response rather than refetched, so the button and
        // the delivery line update together.
        if (data?.rxOrder) setRxOrder(data.rxOrder as RxOrder);
        setSendState("sent");
        setToast(
          prescriptionSendToast({ ok: true, channel: channel ?? "telegram" }, reader),
        );
        return true;
      }

      const body = await response.json().catch(() => ({}));
      const reason: PrescriptionSendFailureReason = prescriptionSendFailureFrom(body);

      setSendState("failed");
      setToast(prescriptionSendToast({ ok: false, reason }, reader));
      return false;
    } catch {
      setSendState("failed");
      setToast(prescriptionSendToast({ ok: false, reason: "offline" }, reader));
      return false;
    }
  };

  /**
   * Withdraws the prescription.
   *
   * `onCancelled` exists because this view model holds its own copy of the
   * order: the medication lists read from `usePatientDashboard()` and would go
   * on showing a withdrawn script as live. The caller passes
   * `refreshMedications` so both update together.
   */
  const cancelPrescription = async (
    reason: string,
    onCancelled?: () => void,
  ): Promise<boolean> => {
    if (!rxOrder || !patientId) return false;

    setCancelState("cancelling");

    try {
      const response = await fetch(
        `/api/patient/${patientId}/medications/rx-order/${rxOrder.id}/cancel`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason }),
        },
      );

      if (response.ok) {
        const data = await response.json();
        if (data?.rxOrder) setRxOrder(data.rxOrder as RxOrder);
        setCancelState("cancelled");
        setToast(
          prescriptionCancelToast(
            { ok: true, notifiedPatient: !!data?.notifiedPatient },
            reader,
          ),
        );
        onCancelled?.();
        return true;
      }

      const body = await response.json().catch(() => ({}));
      const reasonCode: PrescriptionCancelFailureReason =
        body?.reason === "already-cancelled" ||
        body?.reason === "reason-required" ||
        body?.reason === "not-found"
          ? body.reason
          : "unknown";

      setCancelState("failed");
      setToast(prescriptionCancelToast({ ok: false, reason: reasonCode }, reader));
      return false;
    } catch {
      setCancelState("failed");
      setToast(prescriptionCancelToast({ ok: false, reason: "offline" }, reader));
      return false;
    }
  };

  return {
    rxOrder,
    patientRxUrl,
    delivery,
    cancellation,
    cancelled,
    cancelState,
    cancelPrescription,
    alreadySent,
    sendState,
    copyLink,
    sendToPatient,
  };
}
