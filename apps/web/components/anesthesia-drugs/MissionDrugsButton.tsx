// apps/web/components/anesthesia-drugs/MissionDrugsButton.tsx
//
// The way in to a mission's Drugs page from the mission's row in the admin dashboard (phase DR1
// of docs/features/anesthesia/drugs-on-a-mission): a small button beside Cases, and the page in
// a dialog. Admins only: the dashboard is theirs, and the route refuses everyone else.
//
// While the anesthesia record is off (the modules seam) nothing is drawn and nothing is asked.
// The server is asked only when the dialog is opened, and again each time it is opened.
"use client";

import React, { useEffect, useState } from "react";
import { Pill } from "lucide-react";
import { t } from "@firstline/shared/i18n";
import { ANESTHESIA_RECORD_MODULE, useModule } from "@/components/modules/useModule";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MISSION_DRUGS_PATH, type MissionDrugsResponse } from "@/lib/anesthesia/missionDrugsShape";
import { DrugSheetLink } from "./DrugSheetLink";
import { MissionDrugsView, type MissionDrugsState } from "./MissionDrugsView";

export async function loadMissionDrugs(missionId: string): Promise<MissionDrugsResponse> {
  const response = await fetch(`${MISSION_DRUGS_PATH}?missionId=${encodeURIComponent(missionId)}`, {
    credentials: "same-origin",
    cache: "no-store",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) throw new Error(String(response.status));
  return (await response.json()) as MissionDrugsResponse;
}

export function MissionDrugsButton({ missionId, missionName }: { missionId: string; missionName: string }) {
  const on = useModule(ANESTHESIA_RECORD_MODULE);
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<MissionDrugsState>({ status: "loading" });

  useEffect(() => {
    if (!on || !open) return;
    let stale = false;
    setState({ status: "loading" });
    loadMissionDrugs(missionId)
      .then((drugs) => {
        if (!stale) setState({ status: "loaded", drugs });
      })
      .catch(() => {
        if (!stale) setState({ status: "failed" });
      });
    return () => {
      stale = true;
    };
  }, [on, open, missionId]);

  if (!on) return null;
  return (
    <>
      <Button
        type="button"
        intent="outline"
        size="sm"
        onClick={() => setOpen(true)}
        aria-label={t("Drugs for {name}", { name: missionName })}
        title={t("Drugs")}
        data-mission-drugs-button
      >
        <Pill className="h-4 w-4" aria-hidden />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader className="sr-only">
            <DialogTitle>{t("Drugs for {name}", { name: missionName })}</DialogTitle>
            <DialogDescription>{t("Read from the records and the requests. Nothing here is a count of what is in the store room.")}</DialogDescription>
          </DialogHeader>
          {open && <MissionDrugsView missionId={missionId} missionName={missionName} state={state} />}
          {/* The sheet people keep (on site, needed) is a page of its own; the page asks the server who may open it. */}
          {open && (
            <div className="mt-3">
              <DrugSheetLink missionId={missionId} show />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

export default MissionDrugsButton;
