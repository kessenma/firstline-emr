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
// back for the next visitor (rule and storage: bannerClose.ts). A refusal still shows, closed
// or not. The menu's "Leave the demo" and Profile's demo box still say it is a demo.

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useSession } from "next-auth/react";
import { FlaskConical, X } from "lucide-react";
import { DEMO_BANNER_CLOSE_LABEL, demoVisitorMark, isDemoBlocked } from "@firstline/shared/demo";
import { useDemo } from "./useDemo";
import { BANNER_CLOSED_KEY, bannerLook, closedFor, rememberClosed } from "./bannerClose";

const REFUSAL_SHOWN_MS = 6000;

/** The method of a fetch() call, upper-cased. */
function methodOf(input: RequestInfo | URL, init?: RequestInit): string {
  const method =
    init?.method ?? (typeof Request !== "undefined" && input instanceof Request ? input.method : "GET");
  return method.toUpperCase();
}

/** The browser's storage, or null where there is none (the server's render). */
function browserStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** Another tab of this browser closed it, or left the demo. */
function onStorage(changed: () => void): () => void {
  const listener = (event: StorageEvent) => {
    if (event.key === null || event.key === BANNER_CLOSED_KEY) changed();
  };
  window.addEventListener("storage", listener);
  return () => window.removeEventListener("storage", listener);
}

export function DemoBanner() {
  const demo = useDemo();
  const { data: session, status } = useSession();
  const [refusal, setRefusal] = useState<string | null>(null);
  const [closedHere, setClosedHere] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const kept = useSyncExternalStore(
    onStorage,
    () => closedFor(browserStorage()),
    () => null,
  );
  const mark = demoVisitorMark(session?.user?.email);
  const look = bannerLook({ session: status, mark, closedFor: kept, closedHere });

  // Closed before anyone was signed in, then entered on this page: it stays closed for them.
  useEffect(() => {
    if (closedHere && mark) rememberClosed(browserStorage(), mark);
  }, [closedHere, mark]);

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

  const close = () => {
    if (mark) rememberClosed(browserStorage(), mark);
    setClosedHere(true);
  };

  return (
    <div
      role="status"
      aria-live="polite"
      data-demo-banner={refusal ? "refusal" : "notice"}
      className={`sticky top-0 z-[70] flex min-h-8 w-full items-center justify-center gap-2 border-b border-border py-1.5 pl-9 pr-9 text-center text-xs font-medium transition-colors ${
        refusal ? "bg-foreground text-background" : "bg-muted text-foreground"
      } ${
        // Who is signed in isn't known yet: out of sight if this browser closed it for someone.
        !refusal && look === "pending" ? "[html[data-demo-banner-closed]_&]:hidden" : ""
      }`}
    >
      <FlaskConical className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{refusal ? `${refusal}. Nothing was changed.` : demo.notice}</span>
      {!refusal && (
        <button
          type="button"
          onClick={close}
          aria-label={DEMO_BANNER_CLOSE_LABEL}
          title={DEMO_BANNER_CLOSE_LABEL}
          data-demo-banner-close
          className="absolute right-1 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-background/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
