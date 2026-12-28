// apps/web/components/my-cases/StepsInfoSheet.tsx
"use client";
//
// The (i) button on My cases and the Theatre list (Q26): a short sheet with the order of steps
// for a case, for surgeons and planners alike. Plain words, no new rules: it says what the
// app already does.

import { Info } from "lucide-react";
import { IconButton } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

export const STEPS: ReadonlyArray<{ title: string; text: string }> = [
  {
    title: "Plan",
    text: "A planner puts cases on days and rooms, with a surgeon, anesthesia and an assistant. Changes stay in a draft that only planners see. Without a planner, people put themselves on cases and changes show at once.",
  },
  {
    title: "Publish",
    text: "The planner publishes the day. Everyone on a case is told, and the whole mission sees the list.",
  },
  {
    title: "Confirm",
    text: "The surgeon confirms each case after seeing the patient. Cases not yet confirmed are marked To confirm.",
  },
  {
    title: "Start",
    text: "On the day, someone on the case starts it. The patient moves to Peri-Op / In Surgery and the anesthesia record opens.",
  },
];

export const IN_SURGERY_NOTE =
  "Choosing Peri-Op / In Surgery in a patient's status menu starts today's case for that patient. If the patient has no case today, it makes one and starts it.";

export const TIMES_NOTE = "Times are about: they come from the day's start and each case's planned minutes. The order is what counts.";

export function StepsInfoSheet() {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <IconButton type="button" label="How the case list works" icon={<Info />} size="icon-sm" intent="outline" />
      </SheetTrigger>
      <SheetContent side="right" className="flex flex-col gap-4 overflow-y-auto">
        <SheetHeader>
          <SheetTitle>How the case list works</SheetTitle>
          <SheetDescription>The same four steps for every case.</SheetDescription>
        </SheetHeader>
        <ol className="flex flex-col gap-3">
          {STEPS.map((s, i) => (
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
