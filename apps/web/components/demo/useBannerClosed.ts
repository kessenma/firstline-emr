// apps/web/components/demo/useBannerClosed.ts
"use client";

// Whether the demo banner is out of sight for the person signed in, and the close and reopen
// actions. Shared by the banner (DemoBanner) and the header's demo mark (DemoHeaderMark), so
// closing one shows the other at once on the same page. The rule and the storage are in
// bannerClose.ts; this file only keeps the page's own state and tells both components.

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { useSession } from "next-auth/react";
import { demoVisitorMark } from "@firstline/shared/demo";
import {
  BANNER_CLOSED_ATTRIBUTE,
  BANNER_CLOSED_KEY,
  bannerLook,
  closedFor,
  rememberClosed,
  reopenFor,
  type BannerLook,
} from "./bannerClose";

/** The browser's storage, or null where there is none (the server's render). */
function browserStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** Closed on this page before anyone was signed in (nothing to key it on yet). */
let closedHere = false;
const listeners = new Set<() => void>();

function changed(): void {
  for (const listener of listeners) listener();
}

/** This page's changes, and another tab of this browser closing it or leaving the demo. */
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === BANNER_CLOSED_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** One string, so React compares it by value: "<closed here 0|1>|<mark kept>". */
function snapshot(): string {
  return `${closedHere ? 1 : 0}|${closedFor(browserStorage()) ?? ""}`;
}

export function useBannerClosed(): { look: BannerLook; close: () => void; reopen: () => void } {
  const { data: session, status } = useSession();
  const snap = useSyncExternalStore(subscribe, snapshot, () => null);
  const here = snap?.startsWith("1|") ?? false;
  const kept = snap ? snap.slice(2) || null : null;
  const mark = demoVisitorMark(session?.user?.email);
  const look = bannerLook({ session: status, mark, closedFor: kept, closedHere: here });

  // Closed before anyone was signed in, then entered on this page: it stays closed for them.
  useEffect(() => {
    if (here && mark) rememberClosed(browserStorage(), mark);
  }, [here, mark]);

  const close = useCallback(() => {
    if (mark) rememberClosed(browserStorage(), mark);
    closedHere = true;
    changed();
  }, [mark]);

  const reopen = useCallback(() => {
    closedHere = false;
    if (mark) reopenFor(browserStorage(), mark);
    document.documentElement.removeAttribute(BANNER_CLOSED_ATTRIBUTE);
    changed();
  }, [mark]);

  return { look, close, reopen };
}
