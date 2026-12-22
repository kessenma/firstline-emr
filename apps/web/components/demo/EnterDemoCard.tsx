// apps/web/components/demo/EnterDemoCard.tsx
"use client";

// The demo's entry on the sign-in page of a demo server (docs/features/demo-mode-contract.md,
// sections 2 and 7). Renders nothing on an organization's server.
//
// - A server that says what its entry may ask (`demo.entry`) gets the wizard: ./EntryWizard.tsx
//   (docs/features/specialties-and-demo-entry, "The demo entry").
// - A server from before that sends only `demo.roles`: the two buttons as they were, below.
//   "Enter the demo" comes in with admin rights; when the server also offers the role
//   "doctor", a second button comes in as a clinician without them.
//
// Either way only closed choices are sent. Which account they mean is the server's decision
// (lib/demo/session.ts).

import { useState } from "react";
import { signIn } from "next-auth/react";
import type { DemoInfo, DemoRole } from "@firstline/shared/demo";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useDemo } from "./useDemo";
import { EntryWizard } from "./EntryWizard";
import { DEMO_LANDING_PATH, hasEntryChoices } from "./demoEntry";

export { DEMO_LANDING_PATH };

/** The one line under "Enter as a doctor": what that entry lets a visitor try. */
export const DEMO_DOCTOR_ENTRY_NOTE =
  "A doctor, not an admin. Write the assessment before anesthesia and mark a patient Ready.";

/**
 * `onEntering` is called just before the sign-in starts, so the page can send
 * the visitor to DEMO_LANDING_PATH when its own "signed in" redirect fires first.
 */
export function EnterDemoCard({ onEntering }: { onEntering?: () => void }) {
  const demo = useDemo();
  if (!demo) return null;
  const entry = demo.entry;
  if (hasEntryChoices(entry)) return <EntryWizard demo={{ ...demo, entry }} onEntering={onEntering} />;
  return <RolesCard demo={demo} onEntering={onEntering} />;
}

/** The entry of a server that lists roles only: one button per role this card knows. */
function RolesCard({ demo, onEntering }: { demo: DemoInfo; onEntering?: () => void }) {
  // The role being entered as, while its sign-in runs.
  const [entering, setEntering] = useState<DemoRole | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  // The first role is the default entry, as before the doctor entry existed.
  const defaultRole = demo.roles[0];
  const offersDoctor = demo.roles.includes("doctor");

  const enter = async (role: DemoRole) => {
    setEntering(role);
    setProblem(null);
    onEntering?.();
    try {
      // Entering may reset the data first: this can take a few seconds.
      const result = await signIn("demo", { role, redirect: false });
      if (result?.ok && !result.error) {
        window.location.href = DEMO_LANDING_PATH;
        return;
      }
      setProblem(
        result?.error && result.error !== "CredentialsSignin"
          ? result.error
          : "The demo could not be opened. Try again in a minute.",
      );
    } catch {
      setProblem("The demo could not be opened. Try again in a minute.");
    }
    setEntering(null);
  };

  return (
    <Card className="mb-8 w-full border border-border bg-card text-card-foreground shadow-md">
      <CardHeader className="flex flex-col gap-1.5 pb-3">
        <CardTitle className="text-xl">Look around the demo</CardTitle>
        <CardDescription className="text-sm text-muted-foreground">
          {demo.notice}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-sm text-foreground">
          No account needed. You come in as an admin of a made-up clinic and can open
          everything.
        </p>
        {/* What the visitor gets and when it is cleared, as the server words it. */}
        {demo.entryNote && (
          <p className="text-xs text-muted-foreground" data-demo-entry-note>
            {demo.entryNote}
          </p>
        )}
        <Button
          type="button"
          onClick={() => enter(defaultRole)}
          disabled={entering !== null}
          className="w-full"
        >
          {entering === defaultRole && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {entering === defaultRole ? "Opening the demo" : "Enter the demo"}
        </Button>
        {offersDoctor && defaultRole !== "doctor" && (
          <div className="flex flex-col gap-2 border-t border-border pt-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => enter("doctor")}
              disabled={entering !== null}
              className="w-full"
            >
              {entering === "doctor" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {entering === "doctor" ? "Opening the demo" : "Enter as a doctor"}
            </Button>
            <p className="text-xs text-muted-foreground">{DEMO_DOCTOR_ENTRY_NOTE}</p>
          </div>
        )}
        {problem && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">
            {problem}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
