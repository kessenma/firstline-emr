// apps/web/components/demo/bannerClose.ts
//
// The demo banner's close button (DemoBanner.tsx): whether the banner is out of sight, and where
// a browser keeps that it was closed. No React, so the rule is tested on its own.
//
// Closed stays closed for that visitor in this browser: the browser keeps the visitor's mark
// (`demoVisitorMark` of the signed-in account's made-up address, shared by the visitor's admin
// and doctor accounts) under one localStorage key. A new visitor (after "Leave the demo", or once
// an unused copy was cleared) has another mark, so the banner is back for them.

/** The one localStorage key: the mark of the visitor who closed the banner last. */
export const BANNER_CLOSED_KEY = "fl_demo_banner_closed";

/**
 * Set on `<html>` before the page draws (ClientLayout's boot script) when this browser closed
 * the banner for someone. While it isn't known yet who is signed in, the banner hides itself
 * under it, so a visitor who closed it doesn't see it flash on every page load.
 */
export const BANNER_CLOSED_ATTRIBUTE = "data-demo-banner-closed";

/**
 * - `shown`: on the page.
 * - `hidden`: closed for this visitor (or on this page, before anyone was signed in).
 * - `pending`: who is signed in isn't known yet. Drawn, but hidden while `<html>` carries
 *   BANNER_CLOSED_ATTRIBUTE.
 */
export type BannerLook = "shown" | "hidden" | "pending";

export function bannerLook(input: {
  /** next-auth's session status. */
  session: "loading" | "authenticated" | "unauthenticated";
  /** The signed-in visitor's mark; null for any other account and when nobody is signed in. */
  mark: string | null;
  /** The mark this browser keeps (BANNER_CLOSED_KEY), null when none or not read yet. */
  closedFor: string | null;
  /** The close button was pressed on this page. */
  closedHere: boolean;
}): BannerLook {
  if (input.closedHere) return "hidden";
  if (input.session === "loading") return "pending";
  if (input.mark && input.closedFor === input.mark) return "hidden";
  return "shown";
}

type KeyStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** The mark kept in this browser, or null (no storage, nothing kept, storage refused). */
export function closedFor(storage: KeyStore | null | undefined): string | null {
  try {
    return storage?.getItem(BANNER_CLOSED_KEY) || null;
  } catch {
    return null;
  }
}

/** Keep that this visitor closed the banner. A browser that refuses storage is no error. */
export function rememberClosed(storage: KeyStore | null | undefined, mark: string): void {
  try {
    storage?.setItem(BANNER_CLOSED_KEY, mark);
  } catch {
    // Closed for this page only.
  }
}

/** "Leave the demo": the next visitor sees the banner from the first page on. */
export function forgetClosed(storage: KeyStore | null | undefined): void {
  try {
    storage?.removeItem(BANNER_CLOSED_KEY);
  } catch {
    // Nothing kept, or nothing to do.
  }
}

/**
 * The header's demo mark (DemoHeaderMark): shows the banner again for this visitor. Another
 * visitor's mark kept in this browser stays as it is.
 */
export function reopenFor(storage: KeyStore | null | undefined, mark: string): void {
  try {
    if (storage?.getItem(BANNER_CLOSED_KEY) === mark) storage.removeItem(BANNER_CLOSED_KEY);
  } catch {
    // Nothing kept, or nothing to do.
  }
}

/**
 * The small "Demo" mark in the header: on a demo only, and only while the banner is out of
 * sight for the person signed in, so a page still says it is a demo.
 */
export function showsDemoMark(input: { demo: boolean; look: BannerLook }): boolean {
  return input.demo && input.look === "hidden";
}

/** The boot script's line (ClientLayout): sets BANNER_CLOSED_ATTRIBUTE before the first paint. */
export const BANNER_CLOSED_BOOT = `try { if (window.localStorage.getItem(${JSON.stringify(
  BANNER_CLOSED_KEY,
)})) document.documentElement.setAttribute(${JSON.stringify(BANNER_CLOSED_ATTRIBUTE)}, ""); } catch (e) {}`;
