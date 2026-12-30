// apps/web/components/anesthesia-settings/ListsEditors.tsx
//
// The drug list and the case templates on a mission's Anesthesia settings page, as editors, for
// a caller the server says may change them (round 2, phase 6C; plan D22). The editors are the
// admin's own two cards, mounted here: there is no second editor.
//
// Nothing here decides a right. `about` is the answer of GET /api/anesthesia/list-changes: a
// list is drawn as an editor only when the server named it in `mayChange`, and every save is
// checked again by the server. For a caller the server does not answer, this draws nothing and
// the page keeps its read-only lines. Once a save was refused because the right ended, the
// block stays, read-only, so what was typed can be copied.
"use client";

import React from "react";
import { LISTS_ARE_SHARED, LISTS_EDITORS_TITLE, listsEditorsWhy, type LeadEditableList, type ListChangesAbout } from "@firstline/shared/anesthesia";
import { DrugListCard } from "@/components/adminDashboard/sections/beta-features/anesthesia/DrugListCard";
import { TemplatesCard } from "@/components/adminDashboard/sections/beta-features/anesthesia/TemplatesCard";
import type { ListsEditorModel } from "@/components/adminDashboard/sections/beta-features/anesthesia/listsEditor";
import { SectionHeader } from "@/components/ui/page-header";
import { Text } from "@/components/ui/text";

/** The lists the server says this caller may change; none while that is unknown. */
export function listsToEdit(about: ListChangesAbout | null): LeadEditableList[] {
  return about ? [...about.mayChange] : [];
}

/** The key of the read-only line that stands for a list on the page's "Set for the whole organization" block. */
export const HELD_LINE_OF_LIST: Record<LeadEditableList, string> = { drug_list: "drug_list", case_templates: "templates" };

/**
 * The lines of "Set for the whole organization" the page keeps: every line but those of the
 * lists the caller may change, which show as editors instead. For a caller the server does
 * not answer, every line stays.
 */
export function heldLinesShown<T extends { key: string }>(lines: readonly T[], about: ListChangesAbout | null): T[] {
  const hidden = new Set(listsToEdit(about).map((list) => HELD_LINE_OF_LIST[list]));
  return lines.filter((line) => !hidden.has(line.key));
}

export interface ListsEditorsProps {
  about: ListChangesAbout | null;
  model: ListsEditorModel;
  organization: string;
}

export function ListsEditors({ about, model, organization }: ListsEditorsProps) {
  const lists = listsToEdit(about);
  if (!about || lists.length === 0) return null;
  return (
    <section className="flex flex-col gap-4" aria-labelledby="lists-editors-title" data-block="lists" data-lists-as={about.as} data-lists-locked={model.locked !== null ? "yes" : "no"}>
      <div className="rounded-lg border border-border bg-card p-4 sm:p-6">
        <SectionHeader title={<span id="lists-editors-title">{LISTS_EDITORS_TITLE}</span>} role="cardTitle" description={LISTS_ARE_SHARED} />
        <Text tone="muted" className="mt-2" data-lists-why>
          {listsEditorsWhy(about.as, organization)}
        </Text>
      </div>
      {lists.includes("drug_list") && <DrugListCard vm={model} />}
      {lists.includes("case_templates") && <TemplatesCard vm={model} />}
    </section>
  );
}

export default ListsEditors;
