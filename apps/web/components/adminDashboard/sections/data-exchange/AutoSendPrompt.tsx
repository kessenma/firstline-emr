// apps/web/components/adminDashboard/sections/data-exchange/AutoSendPrompt.tsx
// The question right after turning automatic sending on (Q112, AD16): send the patients in scope
// that were never sent to OpenEMR now, as a normal send run, or only changes from now on. Shown
// as a dialog once; closing it leaves the same question on the card until it is answered.
"use client";

import React from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { patientsWord, promptText } from "./autoSendDisplay";
import type { AutoSendViewModel } from "./useAutoSendViewModel";

function Body({ avm }: { avm: AutoSendViewModel }) {
  const p = avm.status?.startPrompt;
  if (!p) return null;
  const t = promptText(p);
  return (
    <div className="flex flex-col gap-1 text-sm text-muted-foreground">
      <p>
        {p.neverSent
          ? `${patientsWord(p.neverSent)} in scope ${p.neverSent === 1 ? "has" : "have"} never been sent to OpenEMR. From now on, only patients who change are sent.`
          : "Every patient in scope is already in OpenEMR or can't be sent yet. From now on, patients who change are sent."}
      </p>
      {t.leftOut && <p>{t.leftOut}</p>}
      {!t.none && <p>Sending now runs a normal send, shown under Send to OpenEMR and Past runs.</p>}
    </div>
  );
}

function Buttons({ avm }: { avm: AutoSendViewModel }) {
  const p = avm.status?.startPrompt;
  if (!p) return null;
  const t = promptText(p);
  const busy = avm.choose.isPending;
  const which = avm.choose.variables;
  return (
    <>
      <Button type="button" intent="outline" disabled={busy} onClick={() => avm.choose.mutate("changes_only")}>
        {busy && which === "changes_only" && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
        Only changes from now on
      </Button>
      {!t.none && (
        <Button intent="primary" type="button" disabled={busy} onClick={() => avm.choose.mutate("send_existing")}>
          {busy && which === "send_existing" && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
          {t.sendLabel}
        </Button>
      )}
    </>
  );
}

const TITLE = "Send existing patients too?";

export function AutoSendPromptDialog({ avm }: { avm: AutoSendViewModel }) {
  const open = avm.promptOpen && !!avm.status?.startPrompt;
  return (
    <Dialog open={open} onOpenChange={avm.setPromptOpen}>
      <DialogContent size="md">
        <DialogHeader className="flex flex-col gap-2">
          <DialogTitle>{TITLE}</DialogTitle>
          <DialogDescription asChild>
            <div>
              <Body avm={avm} />
            </div>
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="flex-wrap gap-2">
          <Buttons avm={avm} />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The same question on the card while it is open. */
export function AutoSendPrompt({ avm }: { avm: AutoSendViewModel; inline?: boolean }) {
  return (
    <div className="flex flex-col gap-2 rounded-md border border-amber-500/50 bg-amber-50 p-3 dark:bg-amber-950/30">
      <p className="text-sm font-medium">{TITLE}</p>
      <Body avm={avm} />
      <div className="flex flex-wrap gap-2">
        <Buttons avm={avm} />
      </div>
    </div>
  );
}
