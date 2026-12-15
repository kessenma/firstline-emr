// apps/web/components/adminDashboard/shared/DemoBlockedSection.tsx
"use client";

// What a demo shows in place of a section it doesn't run: what the section
// does, and that it is not available here (docs/features/demo-mode-plan.md,
// D6). Which sections, and their wording, come from lib/demo/adminSections.ts.

import { Lock } from "lucide-react";
import { DEMO_SECTION_NOTE, type DemoBlockedSection as Blocked } from "@/lib/demo/adminSections";

export function DemoBlockedSection({ section }: { section: Blocked }) {
  return (
    <div className="flex flex-col gap-4" data-demo-blocked-section>
      <p className="text-sm text-foreground">{section.description}</p>
      <div className="flex items-start gap-3 rounded-md border border-border bg-muted p-4">
        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <div className="flex flex-col gap-1">
          <p className="text-sm font-semibold text-foreground">{DEMO_SECTION_NOTE}</p>
          <p className="text-sm text-muted-foreground">
            This part works on an organization&apos;s own server. On the shared demo it is
            switched off, so nothing here can reach the real server or the outside world.
          </p>
        </div>
      </div>
    </div>
  );
}
