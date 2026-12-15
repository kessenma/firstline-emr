// apps/web/components/demo/EnterDemoCard.tsx
"use client";

// "Enter the demo" on the sign-in page of a demo server: one click signs the
// visitor in as the seeded demo admin and opens the patient dashboard
// (docs/features/demo-mode-contract.md, sections 2 and 7). Renders nothing on
// an organization's server.

import { useState } from "react";
import { signIn } from "next-auth/react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useDemo } from "./useDemo";

/** Where a visitor lands after entering. */
export const DEMO_LANDING_PATH = "/patient-dashboard";

/**
 * `onEntering` is called just before the sign-in starts, so the page can send
 * the visitor to DEMO_LANDING_PATH when its own "signed in" redirect fires first.
 */
export function EnterDemoCard({ onEntering }: { onEntering?: () => void }) {
  const demo = useDemo();
  const [entering, setEntering] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  if (!demo) return null;

  const enter = async () => {
    setEntering(true);
    setProblem(null);
    onEntering?.();
    try {
      // Entering may reset the data first: this can take a few seconds.
      const result = await signIn("demo", { role: demo.roles[0], redirect: false });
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
    setEntering(false);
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
        <Button type="button" onClick={enter} disabled={entering} className="w-full">
          {entering && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {entering ? "Opening the demo" : "Enter the demo"}
        </Button>
        {problem && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">
            {problem}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
