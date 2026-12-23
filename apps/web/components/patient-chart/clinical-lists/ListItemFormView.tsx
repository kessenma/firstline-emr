// apps/web/components/patient-chart/clinical-lists/ListItemFormView.tsx
"use client";
// Add/edit form for one list item. Fields depend on the kind.
import React from "react";
import { ALLERGY_SEVERITIES, type ListItemKind } from "@firstline/shared/clinical";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { SEVERITY_CONTEXT, shown, shownKindCopy } from "@/lib/i18n/labels";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ICD10Search } from "@/components/patient-chart/PatientNotes/search/icd10-search";
import { SEVERITY_LABELS, type ListItemDraft } from "./clinicalListsHelpers";

interface Props {
  kind: ListItemKind;
  mode: "add" | "edit";
  draft: ListItemDraft;
  onChange: (draft: ListItemDraft) => void;
  onSubmit: () => void;
  onCancel: () => void;
  saving: boolean;
  error: string | null;
}

const NO_SEVERITY = "none";

export function ListItemFormView({ kind, mode, draft, onChange, onSubmit, onCancel, saving, error }: Props) {
  const copy = shownKindCopy(kind);
  const id = (field: string) => `${kind}-${mode}-${field}`;
  const set = <K extends keyof ListItemDraft>(key: K, value: ListItemDraft[K]) =>
    onChange({ ...draft, [key]: value });

  return (
    <form
      className="flex flex-col gap-3 rounded-md border border-border bg-muted/40 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <div className="flex flex-col gap-1">
        <Label htmlFor={id("text")}>{copy.textLabel}</Label>
        <Input
          id={id("text")}
          value={draft.text}
          placeholder={copy.textPlaceholder}
          onChange={(e) => set("text", e.target.value)}
          autoFocus
          maxLength={2000}
        />
      </div>

      {kind === "problem" && (
        <div className="flex flex-col gap-1">
          <span className="text-sm font-medium">ICD-10 code (optional)</span>
          <ICD10Search
            single
            value={draft.code ? [draft.code] : []}
            onChange={(codes) => {
              const picked = codes[codes.length - 1] ?? null;
              const textFromCode =
                draft.text.trim() === "" || (draft.code && draft.text.trim() === draft.code.description);
              onChange({
                ...draft,
                code: picked,
                // Fill the text from the code when the clinician hasn't typed their own.
                text: textFromCode ? picked?.description ?? "" : draft.text,
              });
            }}
            placeholder="Search ICD-10 codes..."
          />
        </div>
      )}

      {kind === "family_history" && (
        <div className="flex flex-col gap-1">
          <Label htmlFor={id("relation")}>Relation</Label>
          <Input
            id={id("relation")}
            value={draft.relation}
            placeholder="e.g. Mother"
            onChange={(e) => set("relation", e.target.value)}
            maxLength={255}
          />
        </div>
      )}

      {kind === "allergy" && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor={id("reaction")}>Reaction</Label>
            <Input
              id={id("reaction")}
              value={draft.reaction}
              placeholder="e.g. Rash"
              onChange={(e) => set("reaction", e.target.value)}
              maxLength={255}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor={id("severity")}>Severity</Label>
            <Select
              value={draft.severity === "" ? NO_SEVERITY : draft.severity}
              onValueChange={(v) => set("severity", v === NO_SEVERITY ? "" : (v as ListItemDraft["severity"]))}
            >
              <SelectTrigger id={id("severity")}>
                <SelectValue placeholder="Not recorded" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_SEVERITY}>Not recorded</SelectItem>
                {ALLERGY_SEVERITIES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {shown(SEVERITY_LABELS[s], SEVERITY_CONTEXT)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      )}

      {kind === "medication" && (
        <div className="flex flex-col gap-1">
          <Label htmlFor={id("dose")}>Dose and how often</Label>
          <Input
            id={id("dose")}
            value={draft.doseText}
            placeholder="e.g. 500 mg twice daily"
            onChange={(e) => set("doseText", e.target.value)}
            maxLength={255}
          />
        </div>
      )}

      {(copy.startDateLabel || copy.endDateLabel) && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {copy.startDateLabel && (
            <div className="flex flex-col gap-1">
              <Label htmlFor={id("start")}>{copy.startDateLabel} (optional)</Label>
              <Input
                id={id("start")}
                type="date"
                value={draft.startDate}
                onChange={(e) => set("startDate", e.target.value)}
              />
            </div>
          )}
          {copy.endDateLabel && (mode === "edit" || (kind === "medication" && draft.inactive)) && (
            <div className="flex flex-col gap-1">
              <Label htmlFor={id("end")}>{copy.endDateLabel} (optional)</Label>
              <Input
                id={id("end")}
                type="date"
                value={draft.endDate}
                onChange={(e) => set("endDate", e.target.value)}
              />
            </div>
          )}
        </div>
      )}

      <div className="flex flex-col gap-1">
        <Label htmlFor={id("note")}>Note (optional)</Label>
        <Input
          id={id("note")}
          value={draft.note}
          onChange={(e) => set("note", e.target.value)}
          maxLength={4000}
        />
      </div>

      {kind === "medication" && mode === "add" && (
        <label className="flex items-center gap-2 text-sm">
          <Checkbox
            checked={draft.inactive}
            onCheckedChange={(checked) => set("inactive", checked === true)}
          />
          <span>The patient no longer takes this (previous medicine)</span>
        </label>
      )}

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
          {saving ? "Saving..." : mode === "add" ? `Add ${copy.noun}` : "Save"}
        </Button>
      </div>
    </form>
  );
}
