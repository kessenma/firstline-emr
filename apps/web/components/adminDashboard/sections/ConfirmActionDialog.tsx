// apps/web/components/adminDashboard/sections/ConfirmActionDialog.tsx
// The confirm dialog of a section (the same AlertDialog the deny confirmations use).
"use client";

import { useRef } from "react";
import { AlertDialog } from "@/components/ui/alert-dialog";
import type { ConfirmControls, ConfirmWords } from "./confirmAction";

export function ConfirmActionDialog({ confirm }: { confirm: ConfirmControls }) {
  // Keep the last words while the dialog fades out, so it doesn't flash empty.
  const last = useRef<ConfirmWords | null>(null);
  if (confirm.request) last.current = confirm.request;
  const words = confirm.request ?? last.current;
  return (
    <AlertDialog
      isOpen={!!confirm.request}
      onClose={confirm.cancel}
      title={words?.title ?? ""}
      description={words?.description ?? ""}
      actionLabel={words?.actionLabel ?? ""}
      onAction={confirm.confirm}
    />
  );
}
