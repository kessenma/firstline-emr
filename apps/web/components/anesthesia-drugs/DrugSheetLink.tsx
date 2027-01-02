// apps/web/components/anesthesia-drugs/DrugSheetLink.tsx
//
// The way in to a mission's drugs sheet from another screen: the Theatre list, the mission's
// Anesthesia settings page, and the Drugs dialog of the mission's row in the admin dashboard.
// It is a link and nothing more: the page itself asks the server who may read the sheet and
// who may change it. Nothing is drawn while the anesthesia record is off.
"use client";

import React from "react";
import Link from "next/link";
import { drugSheetPagePath } from "@firstline/shared/anesthesia";
import { t } from "@firstline/shared/i18n";
import { ANESTHESIA_RECORD_MODULE, useModule } from "@/components/modules/useModule";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface DrugSheetLinkProps {
  /** Null for an organization that keeps no missions. */
  missionId: string | null;
  /** Whether this screen offers the link to this person (the page decides the rest). */
  show: boolean;
  /** The link's words. Left out: "Drugs on this mission". */
  label?: string;
}

export function DrugSheetLink({ missionId, show, label }: DrugSheetLinkProps) {
  const on = useModule(ANESTHESIA_RECORD_MODULE);
  if (!on || !show) return null;
  return (
    <Link href={drugSheetPagePath(missionId)} className={cn(buttonVariants({ intent: "outline", size: "sm" }))} data-drug-sheet-link>
      {label ?? t("Drugs on this mission")}
    </Link>
  );
}

export default DrugSheetLink;
