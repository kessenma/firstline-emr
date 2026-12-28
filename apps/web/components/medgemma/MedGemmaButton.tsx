"use client";
// apps/web/components/medgemma/MedGemmaButton.tsx
//
// A MedGemma button while no local model is set up (Q39, docs/features/medgemma D4): shown
// greyed out, with one short line and a link to the docs page on what it does and what computer
// it needs. Nothing in Firstline calls a model yet, so every such button is greyed.

import { useId } from "react";
import { Sparkles } from "lucide-react";
import { MEDGEMMA_NEEDED_LINE, medgemmaDocsUrl } from "@firstline/shared/medgemma";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function MedGemmaButton({ label, className }: { label: string; className?: string }) {
  const id = useId();
  return (
    <div className={cn("flex flex-col items-start gap-1", className)} data-medgemma="off">
      <Button type="button" intent="outline" size="sm" disabled aria-describedby={id} leftIcon={<Sparkles className="h-4 w-4" aria-hidden />}>
        {label}
      </Button>
      <span id={id} className="text-caption text-muted-foreground">
        {`${MEDGEMMA_NEEDED_LINE} · `}
        <a href={medgemmaDocsUrl()} target="_blank" rel="noreferrer" className="text-caption text-foreground underline">
          What it does
        </a>
      </span>
    </div>
  );
}
