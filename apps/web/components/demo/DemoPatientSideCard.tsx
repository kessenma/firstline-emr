// apps/web/components/demo/DemoPatientSideCard.tsx
"use client";

// "Try the patient's side" on the patient dashboard of a demo
// (docs/features/demo-telegram-plan.md, D1 and Phase 2B). One button opens
// the product's own patient form in a new tab, for a fresh made-up patient;
// the visitor fills it in and watches the patient arrive in the list below.
//
// Renders nothing on an organization's server, whoever mounts it.

import { useEffect, useState } from "react";
import { ExternalLink, FlaskConical, Loader2, X } from "lucide-react";
import type { DemoIntakeStart } from "@firstline/shared/demo";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useDemo } from "./useDemo";

const CLOSED_KEY = "firstline-demo-patient-side-closed";
const COULD_NOT_OPEN = "The form could not be opened. Try again in a minute.";

/** Kept for this browser tab only: the card is back on the next visit. */
function readClosed(): boolean {
  try {
    return window.sessionStorage.getItem(CLOSED_KEY) === "1";
  } catch {
    return false;
  }
}

// The form this page last opened. Kept outside the card: the dashboard shows
// a loading state while its list refreshes, and the card is mounted again.
let lastFormPath: string | null = null;

function rememberClosed(): void {
  try {
    window.sessionStorage.setItem(CLOSED_KEY, "1");
  } catch {
    // Private mode: closed until the page is loaded again.
  }
}

export function DemoPatientSideCard() {
  const demo = useDemo();
  const [closed, setClosed] = useState(false);
  const [opening, setOpening] = useState(false);
  const [formPath, setFormPath] = useState<string | null>(lastFormPath);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (demo) setClosed(readClosed());
  }, [demo]);

  if (!demo || closed) return null;

  const openForm = async () => {
    setOpening(true);
    setProblem(null);
    // Opened now, inside the click, so the browser doesn't treat it as a
    // pop-up; it gets its address once the server has made the patient.
    const tab = window.open("", "_blank");
    try {
      const response = await fetch("/api/demo/intake", { method: "POST" });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const said = (body as { error?: unknown } | null)?.error;
        throw new Error(typeof said === "string" && response.status === 429 ? said : COULD_NOT_OPEN);
      }
      const { formPath: path } = body as DemoIntakeStart;
      lastFormPath = path;
      setFormPath(path);
      if (tab) {
        tab.opener = null;
        tab.location.href = path;
      }
    } catch (error) {
      tab?.close();
      setProblem(error instanceof Error ? error.message : COULD_NOT_OPEN);
    }
    setOpening(false);
  };

  const close = () => {
    rememberClosed();
    setClosed(true);
  };

  return (
    <Card
      data-demo-patient-side
      backgroundColor="muted"
      borderColor="border-border"
      className="mx-4 mb-3 border"
    >
      <div className="flex flex-col gap-3 py-4 pl-4 pr-12 md:flex-row md:items-center md:justify-between md:gap-6">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <FlaskConical className="h-4 w-4 shrink-0" aria-hidden="true" />
            Try the patient&apos;s side
          </h2>
          <p className="text-sm text-muted-foreground">
            A new patient reaches the clinic through a short form. Fill it in yourself and watch
            the patient arrive here.
          </p>
          {formPath && (
            <p className="text-sm text-foreground" role="status">
              The form is open in a new tab. After you send it, look at this list and the bell.{" "}
              <a
                href={formPath}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm font-medium text-primary underline underline-offset-4"
              >
                Open it again
              </a>
            </p>
          )}
          {problem && (
            <p role="alert" className="text-sm text-red-700 dark:text-red-400">
              {problem}
            </p>
          )}
        </div>
        <Button
          type="button"
          onClick={() => void openForm()}
          disabled={opening}
          className="shrink-0 gap-2 self-start md:self-center"
        >
          {opening ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
          )}
          {formPath ? "Open another patient form" : "Open the patient form"}
        </Button>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={close}
        className="absolute right-2 top-2 h-8 w-8"
      >
        <X className="h-4 w-4" aria-hidden="true" />
        <span className="sr-only">Close</span>
      </Button>
    </Card>
  );
}
