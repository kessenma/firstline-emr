// apps/web/components/patient-chart/clinical-lists/ClinicalListsView.tsx
"use client";
// The chart's history lists: Problems, Surgeries, Family history, Allergies, Medicines.
import React from "react";
import { Button } from "@/components/ui/button";
import { useClinicalLists } from "./ClinicalListsContext";
import { ClinicalListSectionView } from "./ClinicalListSectionView";
import { CHART_LIST_KINDS } from "./clinicalListsHelpers";

export function ClinicalListsView() {
  const { loadError, refresh } = useClinicalLists();

  if (loadError) {
    // Don't show empty lists when loading failed: an empty allergy list would read as "none".
    return (
      <div className="flex flex-wrap items-center gap-2 p-4 text-sm text-destructive">
        <span>{loadError}</span>
        <Button type="button" variant="outline" size="sm" onClick={() => void refresh()}>
          Try again
        </Button>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 p-4 xl:grid-cols-2">
      {CHART_LIST_KINDS.map((kind) => (
        <ClinicalListSectionView key={kind} kind={kind} />
      ))}
    </div>
  );
}

export default ClinicalListsView;
