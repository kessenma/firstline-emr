// apps/web/components/my-cases/useDeviceZone.ts
// This browser's time zone for words on screen, without a hydration mismatch.
//
// A client component is rendered on the server first, where Intl gives the server's zone (UTC in
// production), then hydrated in the browser, which has its own. Text built from deviceZone() in
// render therefore differs between the two and React throws #418 ("Hydration failed because the
// server rendered text didn't match the client") and redraws the page. useSyncExternalStore
// renders the server snapshot (null) on the server and during hydration, then the browser's zone.
"use client";

import { useSyncExternalStore } from "react";
import { deviceZone } from "./dayTimes";

// The zone doesn't change while a page is open in a way worth listening for.
const subscribe = () => () => {};
const onServer = (): string | null => null;

/** The browser's IANA time zone, or null on the server and while the page hydrates. */
export function useDeviceZone(): string | null {
  return useSyncExternalStore(subscribe, deviceZone, onServer);
}
