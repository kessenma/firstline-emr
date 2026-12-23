// apps/web/components/patient-chart/visits/VisitFormView.tsx
"use client";
// New visit / edit visit: kind, status, date and time, reason, note.
import { VISIT_CONTEXT, shown } from "@/lib/i18n/labels";
import React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { VISIT_LIMITS, type EncounterClass, type EncounterStatus } from "@firstline/shared/visits";
import { CLASS_LABELS, PICKABLE_CLASSES, PICKABLE_STATUSES, STATUS_LABELS } from "./visitsHelpers";
import type { VisitDraft } from "./VisitsSectionViewModel";

interface Props {
  mode: "add" | "edit";
  draft: VisitDraft;
  onChange: (draft: VisitDraft) => void;
  onSubmit: () => void;
  onCancel: () => void;
  saving: boolean;
  error: string | null;
}

export function VisitFormView({ mode, draft, onChange, onSubmit, onCancel, saving, error }: Props) {
  const id = (f: string) => `visit-${mode}-${f}`;
  const set = <K extends keyof VisitDraft>(k: K, v: VisitDraft[K]) => onChange({ ...draft, [k]: v });
  return (
    <form
      aria-label={mode === "add" ? "New visit" : "Edit visit"}
      className="flex flex-col gap-3 rounded-md border border-border bg-muted/40 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <h4 className="font-semibold">{mode === "add" ? "New visit" : "Edit visit"}</h4>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex flex-col gap-1">
          <Label htmlFor={id("class")}>Kind</Label>
          <Select value={draft.class} onValueChange={(v) => set("class", v as EncounterClass)}>
            <SelectTrigger id={id("class")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PICKABLE_CLASSES.map((c) => (
                <SelectItem key={c} value={c}>
                  {shown(CLASS_LABELS[c], VISIT_CONTEXT)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={id("status")}>Status</Label>
          <Select value={draft.status} onValueChange={(v) => set("status", v as Exclude<EncounterStatus, "entered_in_error">)}>
            <SelectTrigger id={id("status")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PICKABLE_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {shown(STATUS_LABELS[s], VISIT_CONTEXT)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={id("date")}>Date</Label>
          <Input id={id("date")} type="date" value={draft.date} onChange={(e) => set("date", e.target.value)} />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={id("time")}>Time</Label>
          <Input id={id("time")} type="time" value={draft.time} onChange={(e) => set("time", e.target.value)} />
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={id("reason")}>Reason (optional)</Label>
        <Input
          id={id("reason")}
          value={draft.reason}
          placeholder="e.g. Pre-op check"
          maxLength={VISIT_LIMITS.reasonMax}
          onChange={(e) => set("reason", e.target.value)}
        />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={id("note")}>Note (optional)</Label>
        <Textarea
          id={id("note")}
          value={draft.note}
          rows={2}
          maxLength={VISIT_LIMITS.noteMax}
          onChange={(e) => set("note", e.target.value)}
        />
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={saving}>
          {saving ? "Saving..." : mode === "add" ? "Add visit" : "Save"}
        </Button>
      </div>
    </form>
  );
}
