// apps/web/components/anesthesia-settings/AnesthesiaSettingsLink.tsx
//
// The way in to a mission's Anesthesia settings page from another screen: the Theatre list (for
// the mission's anesthesia lead and admins) and the mission's row in the admin dashboard. It is
// a link and nothing more: the page itself asks the server who may see it and who may change
// anything. Nothing is drawn while the Beta feature is off.
"use client";

import React from "react";
import Link from "next/link";
import { Syringe } from "lucide-react";
import { SETTINGS_PAGE_TITLE, anesthesiaSettingsPath } from "@firstline/shared/anesthesia";
import { ANESTHESIA_RECORD_FEATURE } from "@firstline/shared/beta-features";
import { useOrg } from "@/components/org/OrgProvider";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface AnesthesiaSettingsLinkProps {
  /** Null for an organization that keeps no missions. */
  missionId: string | null;
  /** Whether this screen offers the link to this person (the page decides the rest). */
  show: boolean;
  /** Only the icon, for a row of small buttons; the name is still said to a screen reader. */
  iconOnly?: boolean;
  /** The mission's name, for the icon's label. */
  missionName?: string;
}

export function AnesthesiaSettingsLink({ missionId, show, iconOnly = false, missionName }: AnesthesiaSettingsLinkProps) {
  const on = (useOrg().betaFeatures ?? []).includes(ANESTHESIA_RECORD_FEATURE);
  if (!on || !show) return null;
  const label = missionName ? `${SETTINGS_PAGE_TITLE} for ${missionName}` : SETTINGS_PAGE_TITLE;
  return (
    <Link
      href={anesthesiaSettingsPath(missionId)}
      className={cn(buttonVariants({ intent: "outline", size: "sm" }))}
      data-anesthesia-settings-link
      {...(iconOnly ? { "aria-label": label, title: SETTINGS_PAGE_TITLE } : {})}
    >
      {iconOnly ? <Syringe className="h-4 w-4" aria-hidden /> : SETTINGS_PAGE_TITLE}
    </Link>
  );
}

export default AnesthesiaSettingsLink;
