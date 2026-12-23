// apps/web/components/demo/bannerClose.test.ts
//
// The demo banner's close button: closed stays closed for that visitor in this browser, and is
// back for a new visitor; before anyone is known the banner waits on the boot script's mark.

import { describe, expect, test } from "bun:test";
import {
  BANNER_CLOSED_ATTRIBUTE,
  BANNER_CLOSED_BOOT,
  BANNER_CLOSED_KEY,
  bannerLook,
  closedFor,
  forgetClosed,
  rememberClosed,
  reopenFor,
  showsDemoMark,
} from "./bannerClose";
import { LEAVE_DEMO_TEXT, leaveWebDemo } from "./leaveDemo";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const fakeStorage = (start: Record<string, string> = {}) => {
  const kept: Record<string, string> = { ...start };
  return {
    kept,
    getItem: (key: string) => (key in kept ? kept[key]! : null),
    setItem: (key: string, value: string) => {
      kept[key] = value;
    },
    removeItem: (key: string) => {
      delete kept[key];
    },
  };
};

const refusing = {
  getItem: () => {
    throw new Error("refused");
  },
  setItem: () => {
    throw new Error("refused");
  },
  removeItem: () => {
    throw new Error("refused");
  },
};

const A = "0b9f5a3e11114222";
const B = "7c1d2e3f11114222";

describe("whether the banner shows", () => {
  test("shown until this visitor closes it, and back for another visitor", () => {
    const signedIn = { session: "authenticated" as const, closedHere: false };
    expect(bannerLook({ ...signedIn, mark: A, closedFor: null })).toBe("shown");
    expect(bannerLook({ ...signedIn, mark: A, closedFor: A })).toBe("hidden");
    expect(bannerLook({ ...signedIn, mark: B, closedFor: A })).toBe("shown");
  });

  test("an account that isn't a visitor's, or nobody signed in: closed for this page only", () => {
    for (const session of ["authenticated", "unauthenticated"] as const) {
      expect(bannerLook({ session, mark: null, closedFor: A, closedHere: false })).toBe("shown");
      expect(bannerLook({ session, mark: null, closedFor: null, closedHere: true })).toBe("hidden");
    }
  });

  test("while the session is read: pending, whatever was kept", () => {
    expect(bannerLook({ session: "loading", mark: null, closedFor: A, closedHere: false })).toBe("pending");
    expect(bannerLook({ session: "loading", mark: null, closedFor: null, closedHere: false })).toBe("pending");
    expect(bannerLook({ session: "loading", mark: null, closedFor: null, closedHere: true })).toBe("hidden");
  });
});

describe("what the browser keeps", () => {
  test("one key, holding the mark of the visitor who closed it last", () => {
    const storage = fakeStorage();
    expect(closedFor(storage)).toBeNull();
    rememberClosed(storage, A);
    rememberClosed(storage, B);
    expect(storage.kept).toEqual({ [BANNER_CLOSED_KEY]: B });
    expect(closedFor(storage)).toBe(B);
    forgetClosed(storage);
    expect(storage.kept).toEqual({});
  });

  test("a browser without storage, or one that refuses it, is no error", () => {
    expect(closedFor(null)).toBeNull();
    expect(closedFor(refusing)).toBeNull();
    expect(() => rememberClosed(refusing, A)).not.toThrow();
    expect(() => forgetClosed(refusing)).not.toThrow();
    expect(() => rememberClosed(undefined, A)).not.toThrow();
  });

  test("the boot line marks <html> only when something was kept, and never throws", () => {
    const run = (storage: unknown) => {
      const attributes: Record<string, string> = {};
      const window = { localStorage: storage };
      const document = { documentElement: { setAttribute: (k: string, v: string) => (attributes[k] = v) } };
      new Function("window", "document", BANNER_CLOSED_BOOT)(window, document);
      return attributes;
    };
    expect(run(fakeStorage({ [BANNER_CLOSED_KEY]: A }))).toEqual({ [BANNER_CLOSED_ATTRIBUTE]: "" });
    expect(run(fakeStorage())).toEqual({});
    expect(run(refusing)).toEqual({});
    // The banner's own class names the same attribute.
    expect(BANNER_CLOSED_ATTRIBUTE).toBe("data-demo-banner-closed");
  });
});

describe("leaving the demo", () => {
  test("forgets the closed banner, so the next visitor sees it", async () => {
    const storage = fakeStorage({ [BANNER_CLOSED_KEY]: A });
    const saved = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = { localStorage: storage };
    try {
      const result = await leaveWebDemo({
        signOut: async () => undefined,
        fetchImpl: (async () => new Response("{}", { status: 200 })) as unknown as typeof fetch,
      });
      expect(result).toEqual({ ok: true });
      expect(storage.kept).toEqual({});
      expect(LEAVE_DEMO_TEXT.action).toBe("Leave the demo");
    } finally {
      if (saved === undefined) delete (globalThis as { window?: unknown }).window;
      else (globalThis as { window?: unknown }).window = saved;
    }
  });
});

describe("the header's demo mark", () => {
  test("only on a demo, and only while the banner is out of sight", () => {
    expect(showsDemoMark({ demo: true, look: "hidden" })).toBe(true);
    expect(showsDemoMark({ demo: true, look: "shown" })).toBe(false);
    expect(showsDemoMark({ demo: true, look: "pending" })).toBe(false);
    // An organization's server: never, whatever this browser kept.
    expect(showsDemoMark({ demo: false, look: "hidden" })).toBe(false);
    expect(showsDemoMark({ demo: false, look: "shown" })).toBe(false);
  });

  test("clicking it shows the banner again for that visitor only", () => {
    const storage = fakeStorage({ [BANNER_CLOSED_KEY]: A });
    reopenFor(storage, B);
    expect(storage.kept).toEqual({ [BANNER_CLOSED_KEY]: A });
    reopenFor(storage, A);
    expect(storage.kept).toEqual({});
    expect(bannerLook({ session: "authenticated", mark: A, closedFor: closedFor(storage), closedHere: false })).toBe(
      "shown",
    );
    expect(() => reopenFor(refusing, A)).not.toThrow();
    expect(() => reopenFor(null, A)).not.toThrow();
  });

  test("sits in the signed-in top bar, beside the organization's name", () => {
    const nav = readFileSync(join(import.meta.dir, "../nav/LoggedInNav.tsx"), "utf8");
    expect(nav).toContain("<DemoHeaderMark />");
    const mark = readFileSync(join(import.meta.dir, "DemoHeaderMark.tsx"), "utf8");
    expect(mark).toContain("aria-label={DEMO_MARK_TEXT.label}");
    expect(mark).toContain("showsDemoMark(");
  });
});
