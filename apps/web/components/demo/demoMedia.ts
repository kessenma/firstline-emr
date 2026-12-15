// apps/web/components/demo/demoMedia.ts
"use client";

// The page's one store of photos and voice notes a visitor tried on a demo
// (docs/features/demo-mode-plan.md, D10). It lives in memory: a reload, a
// closed tab or a sign-out empties it, and nothing in it is ever sent.
//
// On an organization's server nothing here runs: the store is only made when
// the first item is kept, and only demo screens keep one.

import { useMemo, useSyncExternalStore } from "react";
import {
  DEMO_SAMPLES,
  DemoMediaStore,
  type DemoMediaInput,
  type DemoMediaItem,
  type DemoMediaKind,
} from "@/lib/demo/tryMedia";

let store: DemoMediaStore | null = null;

function getStore(): DemoMediaStore {
  if (!store) {
    store = new DemoMediaStore({
      create: (blob) => URL.createObjectURL(blob),
      revoke: (url) => URL.revokeObjectURL(url),
    });
    // Leaving the page (reload, another site, a closed tab, the full page
    // load after sign-out) empties it, also when the browser keeps the page
    // for the Back button.
    window.addEventListener("pagehide", clearDemoMedia);
  }
  return store;
}

/** Keep a file on this device and show it. Call it on a demo only. */
export function keepDemoMedia(input: DemoMediaInput): DemoMediaItem {
  return getStore().add(input);
}

export function removeDemoMedia(id: string): boolean {
  return store ? store.remove(id) : false;
}

/** Forget everything. Does nothing when nothing was ever kept. */
export function clearDemoMedia(): void {
  store?.clear();
}

const NONE: readonly DemoMediaItem[] = [];
const subscribe = (listener: () => void) => (store ? store.subscribe(listener) : () => {});
const snapshot = () => (store ? store.all() : NONE);
const noItems = () => NONE;
const subscribeToNothing = () => () => {};

/**
 * The items kept for one chart or one chat, oldest first. Pass null when the
 * server is not a demo: the answer is then always the same empty list and no
 * store is made.
 */
export function useDemoMedia(scope: string | null): readonly DemoMediaItem[] {
  // Subscribing needs the store to exist, so a demo screen makes it up front.
  if (scope !== null && typeof window !== "undefined") getStore();
  const all = useSyncExternalStore(
    scope === null ? subscribeToNothing : subscribe,
    scope === null ? noItems : snapshot,
    noItems,
  );
  return useMemo(
    () => (scope === null || all.length === 0 ? NONE : all.filter((item) => item.scope === scope)),
    [all, scope],
  );
}

/**
 * One of the two made-up files that ship with the app, as a File. A plain GET
 * of a static file from this server: it needs no camera or microphone.
 */
export async function loadDemoSample(kind: DemoMediaKind): Promise<File> {
  const sample = DEMO_SAMPLES[kind];
  const response = await fetch(sample.path);
  if (!response.ok) throw new Error(`The sample could not be loaded (${response.status})`);
  const blob = await response.blob();
  return new File([blob], sample.fileName, { type: sample.mimeType });
}
