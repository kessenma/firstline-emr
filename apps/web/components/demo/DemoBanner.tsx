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

import { useEffect, useRef, useState } from "react";
import { FlaskConical } from "lucide-react";
import { isDemoBlocked } from "@firstline/shared/demo";
import { useDemo } from "./useDemo";

const REFUSAL_SHOWN_MS = 6000;

/** The method of a fetch() call, upper-cased. */
function methodOf(input: RequestInfo | URL, init?: RequestInit): string {
  const method =
    init?.method ?? (typeof Request !== "undefined" && input instanceof Request ? input.method : "GET");
  return method.toUpperCase();
}

export function DemoBanner() {
  const demo = useDemo();
  const [refusal, setRefusal] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  return (
    <div
      role="status"
      aria-live="polite"
      data-demo-banner={refusal ? "refusal" : "notice"}
      className={`sticky top-0 z-[70] flex w-full items-center justify-center gap-2 border-b border-border px-3 py-1.5 text-center text-xs font-medium transition-colors ${
        refusal ? "bg-foreground text-background" : "bg-muted text-foreground"
      }`}
    >
      <FlaskConical className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{refusal ? `${refusal}. Nothing was changed.` : demo.notice}</span>
    </div>
  );
}
