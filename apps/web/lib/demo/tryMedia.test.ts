// apps/web/lib/demo/tryMedia.test.ts
//
// The pure parts of "try a photo or a voice note" on a demo: the label, the
// two sample files, the in-memory store and the refusal the upload functions
// call first (docs/features/demo-mode-plan.md, D10 and Phase 3B).

import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync, statSync } from "fs";
import { join } from "path";
import {
  DEMO_MEDIA_LABEL,
  DEMO_MEDIA_MAX_ITEMS,
  DEMO_SAMPLE_BUTTON,
  DEMO_SAMPLES,
  DemoMediaStore,
  DemoUploadRefusedError,
  demoChartScope,
  demoChatScope,
  isDemoPhotoFile,
  refuseUploadInDemo,
} from "./tryMedia";

const webRoot = join(import.meta.dir, "..", "..");

/** Object URLs that only count, so a test can see what is still alive. */
function fakeUrls() {
  let next = 0;
  const live = new Set<string>();
  return {
    live,
    create: (_blob: Blob) => {
      const url = `blob:test/${++next}`;
      live.add(url);
      return url;
    },
    revoke: (url: string) => {
      live.delete(url);
    },
  };
}

const photo = (name = "wound.jpg") => new File([new Uint8Array([1, 2, 3])], name, { type: "image/jpeg" });
const voice = () => new Blob([new Uint8Array([4, 5, 6, 7])], { type: "audio/mp4" });

describe("wording", () => {
  test("the label and the button read exactly as decided", () => {
    expect(DEMO_MEDIA_LABEL).toBe("Demo: kept on this device, not uploaded");
    expect(DEMO_SAMPLE_BUTTON).toBe("Use a sample");
  });
});

describe("sample files", () => {
  test("both ship in public/, are small, and are what their names say", () => {
    const photoPath = join(webRoot, "public", DEMO_SAMPLES.photo.path);
    const voicePath = join(webRoot, "public", DEMO_SAMPLES.voice.path);
    for (const path of [photoPath, voicePath]) {
      expect(existsSync(path)).toBe(true);
      expect(statSync(path).size).toBeGreaterThan(1000);
      expect(statSync(path).size).toBeLessThan(80 * 1024);
    }
    // JPEG starts FF D8 FF; an MP4 container has "ftyp" at byte 4.
    expect([...readFileSync(photoPath).subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
    expect(readFileSync(voicePath).subarray(4, 8).toString("latin1")).toBe("ftyp");
    expect(DEMO_SAMPLES.photo.mimeType).toBe("image/jpeg");
    expect(DEMO_SAMPLES.voice.mimeType).toBe("audio/mp4");
    expect(DEMO_SAMPLES.voice.durationSeconds).toBe(8);
  });

  test("they are served from this server, not from another address", () => {
    for (const sample of Object.values(DEMO_SAMPLES)) {
      expect(sample.path.startsWith("/assets/demo/")).toBe(true);
      expect(sample.path).not.toContain("://");
    }
  });
});

describe("the store", () => {
  test("keeps an item for its chart or chat only, with an object URL", () => {
    const urls = fakeUrls();
    const store = new DemoMediaStore(urls, () => 1000);
    const kept = store.add({ scope: demoChartScope("p1"), kind: "photo", blob: photo() });

    expect(kept.url).toBe("blob:test/1");
    expect(kept.fileName).toBe("wound.jpg");
    expect(kept.mimeType).toBe("image/jpeg");
    expect(kept.size).toBe(3);
    expect(kept.addedAt).toBe(1000);
    expect(store.list(demoChartScope("p1"))).toEqual([kept]);
    expect(store.list(demoChartScope("p2"))).toEqual([]);
    expect(store.list(demoChatScope("p1"))).toEqual([]);
  });

  test("a recording without a name gets a plain one, and keeps its length", () => {
    const store = new DemoMediaStore(fakeUrls());
    const kept = store.add({ scope: demoChatScope("900"), kind: "voice", blob: voice(), durationSeconds: 7 });
    expect(kept.fileName).toBe("voice-note");
    expect(kept.durationSeconds).toBe(7);
    expect(kept.kind).toBe("voice");
  });

  test("ids are unique even within the same millisecond", () => {
    const store = new DemoMediaStore(fakeUrls(), () => 5);
    const a = store.add({ scope: "chart:x", kind: "photo", blob: photo() });
    const b = store.add({ scope: "chart:x", kind: "photo", blob: photo() });
    expect(a.id).not.toBe(b.id);
  });

  test("holds nothing but what is needed to show the item: no bytes, no data: URL", () => {
    const store = new DemoMediaStore(fakeUrls());
    const kept = store.add({ scope: "chart:x", kind: "photo", blob: photo() });
    for (const value of Object.values(kept)) {
      expect(value instanceof Blob).toBe(false);
      if (typeof value === "string") expect(value.startsWith("data:")).toBe(false);
    }
    expect(JSON.stringify(kept)).not.toContain("base64");
  });

  test("remove() frees the object URL and tells listeners", () => {
    const urls = fakeUrls();
    const store = new DemoMediaStore(urls);
    let calls = 0;
    store.subscribe(() => calls++);
    const kept = store.add({ scope: "chart:x", kind: "photo", blob: photo() });
    expect(calls).toBe(1);
    expect(store.remove(kept.id)).toBe(true);
    expect(calls).toBe(2);
    expect(urls.live.size).toBe(0);
    expect(store.all()).toEqual([]);
  });

  test("clear() frees every object URL: leaving, signing out", () => {
    const urls = fakeUrls();
    const store = new DemoMediaStore(urls);
    store.add({ scope: "chart:a", kind: "photo", blob: photo() });
    store.add({ scope: "chat:b", kind: "voice", blob: voice() });
    expect(urls.live.size).toBe(2);
    store.clear();
    expect(urls.live.size).toBe(0);
    expect(store.all()).toEqual([]);
    // Clearing an empty store is quiet.
    let calls = 0;
    store.subscribe(() => calls++);
    store.clear();
    expect(calls).toBe(0);
  });

  test("a patient or chat that no longer exists (after a reset) breaks nothing", () => {
    const store = new DemoMediaStore(fakeUrls());
    store.add({ scope: demoChartScope("gone-after-reset"), kind: "photo", blob: photo() });
    expect(store.list(demoChartScope("someone-else"))).toEqual([]);
    expect(store.remove("no-such-id")).toBe(false);
    expect(store.all()).toHaveLength(1);
    store.clear();
    expect(store.all()).toHaveLength(0);
  });

  test("the oldest item goes when a visitor keeps too many", () => {
    const urls = fakeUrls();
    const store = new DemoMediaStore(urls, () => 1, 3);
    const first = store.add({ scope: "chart:x", kind: "photo", blob: photo("1.jpg") });
    store.add({ scope: "chart:x", kind: "photo", blob: photo("2.jpg") });
    store.add({ scope: "chart:x", kind: "photo", blob: photo("3.jpg") });
    store.add({ scope: "chart:x", kind: "photo", blob: photo("4.jpg") });
    expect(store.all().map((item) => item.fileName)).toEqual(["2.jpg", "3.jpg", "4.jpg"]);
    expect(urls.live.has(first.url)).toBe(false);
    expect(urls.live.size).toBe(3);
    expect(DEMO_MEDIA_MAX_ITEMS).toBeGreaterThanOrEqual(10);
  });

  test("the list keeps its identity until something changes", () => {
    const store = new DemoMediaStore(fakeUrls());
    const before = store.all();
    expect(store.all()).toBe(before);
    store.add({ scope: "chart:x", kind: "photo", blob: photo() });
    expect(store.all()).not.toBe(before);
  });

  test("an unsubscribed listener hears nothing more", () => {
    const store = new DemoMediaStore(fakeUrls());
    let calls = 0;
    const stop = store.subscribe(() => calls++);
    stop();
    store.add({ scope: "chart:x", kind: "photo", blob: photo() });
    expect(calls).toBe(0);
  });
});

describe("the refusal the upload functions call first", () => {
  test("throws on a demo", () => {
    expect(() => refuseUploadInDemo(true)).toThrow(DemoUploadRefusedError);
  });

  test("does nothing anywhere else", () => {
    expect(() => refuseUploadInDemo(false)).not.toThrow();
  });
});

describe("what can be tried", () => {
  test("pictures yes, documents no", () => {
    expect(isDemoPhotoFile({ type: "image/jpeg" })).toBe(true);
    expect(isDemoPhotoFile({ type: "IMAGE/PNG" })).toBe(true);
    expect(isDemoPhotoFile({ type: "application/pdf" })).toBe(false);
    expect(isDemoPhotoFile({ type: "" })).toBe(false);
    expect(isDemoPhotoFile({})).toBe(false);
  });
});
