"use client";
// apps/web/components/my-cases/ClearingPlanDialog.tsx
//
// The plan written when a patient is marked Pre-Op / Cleared (Q41; contract: Round 2, Clearing
// plan): the planned operation and minutes, both optional. Suggest a plan uses them when the
// scheduling assistant says so. "Suggest operation" belongs to MedGemma, an optional local
// model: greyed out with a link to what it does (Q39).

import { useEffect, useState } from "react";
import { isTriage } from "@firstline/shared/user";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/hooks/useToast";
import { MedGemmaButton } from "../medgemma/MedGemmaButton";
import { putClearingPlan } from "./plannerApi";
import { t } from "@firstline/shared/i18n";

export interface ClearingTarget {
  patientId: string;
  /** Initials and record number, never the full name. */
  label: string;
  plannedOperation?: string | null;
  plannedMinutes?: number | null;
}

export const CLEARED_STATUS = "Pre-Op / Cleared";

/** May this account mark a patient cleared (the dashboard's own check, usePatientMutations)? */
export const canClear = (accountType: string | null | undefined): boolean => isTriage(accountType);

export function ClearingPlanDialog({ target, onOpenChange }: { target: ClearingTarget | null; onOpenChange: (open: boolean) => void }) {
  const { setToast } = useToast();
  const [operation, setOperation] = useState("");
  const [minutes, setMinutes] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!target) return;
    setOperation(target.plannedOperation ?? "");
    setMinutes(target.plannedMinutes ? String(target.plannedMinutes) : "");
  }, [target]);

  const m = minutes.trim() ? Number(minutes) : null;
  const badMinutes = m !== null && (!Number.isInteger(m) || m < 1 || m > 1440);

  const save = async () => {
    if (!target) return;
    setBusy(true);
    try {
      await putClearingPlan(target.patientId, { plannedOperation: operation.trim() || null, plannedMinutes: m });
      setToast({ title: "Plan saved", description: `${target.label}: used when the theatre list is planned.`, variant: "success" });
      onOpenChange(false);
    } catch (e) {
      setToast({ title: "Plan not saved", description: e instanceof Error ? e.message : "Try again.", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={!!target} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("Cleared: {target}", { target: target?.label ?? "" })}</DialogTitle>
          <DialogDescription>What operation is planned, and about how long? Both optional; the theatre list planners use them.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="clearing-operation">Planned operation</Label>
            <Input id="clearing-operation" value={operation} maxLength={500} placeholder="e.g. Cleft lip repair" onChange={(e) => setOperation(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="clearing-minutes">Minutes</Label>
            <div className="w-28">
              <Input id="clearing-minutes" type="number" min={1} max={1440} value={minutes} aria-invalid={badMinutes || undefined} onChange={(e) => setMinutes(e.target.value)} />
            </div>
            {badMinutes && <p className="text-caption text-red-700 dark:text-red-400">Whole minutes from 1 to 1440.</p>}
          </div>
          <MedGemmaButton label="Suggest operation" />
        </div>
        <DialogFooter className="gap-2">
          <Button type="button" intent="outline" onClick={() => onOpenChange(false)}>
            Skip
          </Button>
          <Button type="button" intent="primary" loading={busy} disabled={badMinutes || (!operation.trim() && m === null)} onClick={() => void save()}>
            Save plan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
