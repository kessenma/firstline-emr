// apps/web/components/patient-chart/visits/UndoBanner.tsx
"use client";
// The Undo offer after removing a visit (Q95) or a single reading (Q108): one line of text, then
// Dismiss and Undo. The section's view model decides what it says and when it disappears.
import { clinicalDateOr } from "@firstline/shared/i18n";
import React from "react";
import { Button } from "@/components/ui/button";

export interface UndoBannerProps {
  text: string;
  onUndo: () => void;
  onDismiss: () => void;
  busy?: boolean;
  testId?: string;
}

export function UndoBanner({ text, onUndo, onDismiss, busy = false, testId }: UndoBannerProps) {
  return (
    <div
      role="status"
      data-testid={testId}
      className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-sm print:hidden"
    >
      <span>{text}</span>
      <div className="flex gap-2">
        <Button type="button" size="sm" variant="ghost" onClick={onDismiss}>
          Dismiss
        </Button>
        <Button type="button" size="sm" onClick={onUndo} disabled={busy}>
          Undo
        </Button>
      </div>
    </div>
  );
}

/** "until 10:20" in the viewer's clock. */
export function undoUntil(deadline: number): string {
  return clinicalDateOr(new Date(deadline).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }), new Date(deadline), "time");
}
