// apps/web/components/patient-chart/clinical-lists/AddToProblemListButton.tsx
"use client";
// Beside an ICD-10 code picked in a note: the clinician may add it to the problem list (D6).
// Nothing is copied automatically.
import React, { useState } from "react";
import { Check, ListPlus } from "lucide-react";
import { useToast } from "@/components/hooks/useToast";
import { useOptionalClinicalLists } from "./ClinicalListsContext";
import { problemFromIcd10, problemWithCode, type PickedCode } from "./clinicalListsHelpers";

export function AddToProblemListButton({ code }: { code: PickedCode }) {
  const lists = useOptionalClinicalLists();
  const { setToast } = useToast();
  const [saving, setSaving] = useState(false);
  if (!lists) return null;

  const existing = problemWithCode(lists.items, code.code);
  if (existing) {
    return (
      <span className="inline-flex items-center gap-0.5 text-xs text-muted-foreground" title={existing.text}>
        <Check className="h-3 w-3" aria-hidden />
        {existing.status === "inactive" ? "On problem list (resolved)" : "On problem list"}
      </span>
    );
  }

  const add = async () => {
    setSaving(true);
    try {
      const id = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : undefined;
      await lists.create([problemFromIcd10(code, id)]);
      setToast({ title: "Added to problem list", description: `${code.code} ${code.description}`, variant: "success" });
    } catch (err) {
      setToast({
        title: "Couldn't add to problem list",
        description: err instanceof Error ? err.message : undefined,
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <button
      type="button"
      onClick={add}
      disabled={saving}
      className="inline-flex items-center gap-0.5 rounded px-1 text-xs text-primary hover:underline disabled:opacity-50"
      aria-label={`Add ${code.code} to problem list`}
    >
      <ListPlus className="h-3 w-3" aria-hidden />
      {saving ? "Adding..." : "Add to problem list"}
    </button>
  );
}
