// apps/web/components/my-cases/StepsInfoSheet.tsx
"use client";
//
// The (i) button on My cases and the Theatre list (Q26): a short sheet with the order of steps
// for a case, for surgeons and planners alike. Plain words, no new rules: it says what the
// app already does. The words live in @firstline/shared/my-cases (stepsInfo.ts), shared with
// the phone.

import { Info } from "lucide-react";
import { CASE_STEPS, IN_SURGERY_NOTE, STEPS_INFO_DESCRIPTION, STEPS_INFO_TITLE, TIMES_NOTE } from "@firstline/shared/my-cases";
import { IconButton } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

export function StepsInfoSheet() {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <IconButton type="button" label={STEPS_INFO_TITLE} icon={<Info />} size="icon-sm" intent="outline" />
      </SheetTrigger>
      <SheetContent side="right" className="flex flex-col gap-4 overflow-y-auto">
        <SheetHeader>
          <SheetTitle>{STEPS_INFO_TITLE}</SheetTitle>
          <SheetDescription>{STEPS_INFO_DESCRIPTION}</SheetDescription>
        </SheetHeader>
        <ol className="flex flex-col gap-3">
          {CASE_STEPS.map((s, i) => (
            <li key={s.title} className="flex gap-3">
              <span aria-hidden className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border bg-muted font-mono text-caption font-semibold text-foreground">
                {String(i + 1)}
              </span>
              <span className="flex flex-col gap-0.5">
                <span className="text-sm font-semibold text-foreground">{s.title}</span>
                <span className="text-sm text-foreground">{s.text}</span>
              </span>
            </li>
          ))}
        </ol>
        <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/40 p-3">
          <p className="text-sm text-foreground">{IN_SURGERY_NOTE}</p>
          <p className="text-sm text-foreground">{TIMES_NOTE}</p>
        </div>
      </SheetContent>
    </Sheet>
  );
}
