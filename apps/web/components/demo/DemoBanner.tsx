// apps/web/components/demo/DemoBanner.tsx
"use client";

// The thin line across the top of every page on a demo server, with the
// notice the server words (docs/features/demo-mode-contract.md, section 7).
// Renders nothing anywhere else.
//
// It also says so when the demo refuses something: any request that changes
// data and comes back as the demo's 403 shows the server's message here for a
// few seconds, whichever screen sent it. Screens keep their own error
// handling; this makes sure the reason is always visible.
//
// The notice can be closed (X): it then stays closed for that visitor in this browser and is
// back for the next visitor (rule and storage: bannerClose.ts, page state: useBannerClosed.ts).
// A refusal still shows, closed or not. While it is closed, the header's small "Demo" mark
// (DemoHeaderMark) says it is a demo and brings the banner back; the menu's "Leave the demo"
// and Profile's demo box say so too.
//
// For a signed-in visitor the line also says what their own demo shows, surgical missions or
// telehealth, with a switch (org-modules D14; POST /api/demo/setup). The page reloads after the
// switch, so every screen reads the narrowed profile.

import { useEffect, useRef, useState } from "react";
import { FlaskConical, X } from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
import { DEMO_BANNER_CLOSE_LABEL, DEMO_SETUP_TEXT, isDemoBlocked, otherSetup, type DemoSetup } from "@firstline/shared/demo";
import { useDemo } from "./useDemo";
import { useBannerClosed } from "./useBannerClosed";

const REFUSAL_SHOWN_MS = 6000;

/** The method of a fetch() call, upper-cased. */
function methodOf(input: RequestInfo | URL, init?: RequestInit): string {
  const method =
    init?.method ?? (typeof Request !== "undefined" && input instanceof Request ? input.method : "GET");
  return method.toUpperCase();
}

/** Switch this visitor's own demo; the page reloads so every screen reads the new profile. */
async function switchSetup(to: DemoSetup): Promise<boolean> {
  const res = await fetch("/api/demo/setup", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ setup: to }),
  }).catch(() => null);
  if (!res?.ok) return false;
  window.location.reload();
  return true;
}

export function DemoBanner() {
  const demo = useDemo();
  const [refusal, setRefusal] = useState<string | null>(null);
  const [switching, setSwitching] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { look, close } = useBannerClosed();

  useEffect(() => {
    if (!demo) return;
    const original = window.fetch;
    const watched: typeof window.fetch = async (input, init) => {
      const response = await original(input, init);
      if (response.status === 403) {
        const method = methodOf(input, init);
        if (method !== "GET" && method !== "HEAD") {
          try {
            const body: unknown = await response.clone().json();
            if (isDemoBlocked(response.status, body)) {
              setRefusal(body.error);
              if (timer.current) clearTimeout(timer.current);
              timer.current = setTimeout(() => setRefusal(null), REFUSAL_SHOWN_MS);
            }
          } catch {
            // Not JSON: not the demo's answer.
          }
        }
      }
      return response;
    };
    window.fetch = watched;
    return () => {
      if (window.fetch === watched) window.fetch = original;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [demo]);

  if (!demo) return null;
  if (!refusal && look === "hidden") return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-demo-banner={refusal ? "refusal" : "notice"}
      className={`sticky top-0 z-[70] flex min-h-8 w-full flex-wrap items-center justify-center gap-x-2 gap-y-0.5 border-b border-border py-1.5 pl-9 pr-9 text-center text-xs font-medium transition-colors ${
        refusal ? "bg-foreground text-background" : "bg-muted text-foreground"
      } ${
        // Who is signed in isn't known yet: out of sight if this browser closed it for someone.
        !refusal && look === "pending" ? "[html[data-demo-banner-closed]_&]:hidden" : ""
      }`}
    >
      <FlaskConical className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{refusal ? `${refusal}. Nothing was changed.` : demo.notice}</span>
      {!refusal && demo.setup !== undefined && (
        // A visitor's own session: what their demo shows, and the switch. No answer yet reads as
        // surgical missions (today's demo).
        <span className="flex items-center gap-1" data-demo-setup={demo.setup ?? "surgical"}>
          <span>{DEMO_SETUP_TEXT.showing(demo.setup ?? "surgical")}</span>
          <Button
            type="button"
            intent="link"
            size="sm"
            className="h-auto px-1 py-0 text-xs"
            aria-busy={switching}
            onClick={async () => {
              if (switching) return;
              setSwitching(true);
              if (!(await switchSetup(otherSetup(demo.setup ?? "surgical")))) setSwitching(false);
            }}
            data-demo-setup-switch
          >
            {DEMO_SETUP_TEXT.switchTo(demo.setup ?? "surgical")}
          </Button>
        </span>
      )}
      {!refusal && (
        <IconButton
          type="button"
          size="icon-sm"
          onClick={close}
          label={DEMO_BANNER_CLOSE_LABEL}
          data-demo-banner-close
          className="absolute right-1 top-1/2 -translate-y-1/2"
          icon={<X aria-hidden="true" />}
        />
      )}
    </div>
  );
}
