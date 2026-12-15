// apps/web/lib/demo/tryMedia.ts
//
// Trying a photo or a voice note on a demo (docs/features/demo-mode-plan.md,
// D10 and Phase 3B). The visitor picks, records or taps "Use a sample"; the
// result is shown in the chart or the chat on that device, with the label
// below, and is never sent anywhere. The server refuses every upload on a demo
// as well; this is the client's side of the same rule.
//
// Everything here is plain code with no imports, so both the screens and the
// tests can use it. The one store the page keeps is in
// components/demo/demoMedia.ts.

/** Shown on every item a visitor tried. The exact words are decided (D10). */
export const DEMO_MEDIA_LABEL = "Demo: kept on this device, not uploaded";

/** The button next to a photo picker or the recorder, on a demo only. */
export const DEMO_SAMPLE_BUTTON = "Use a sample";

export type DemoMediaKind = "photo" | "voice";

export interface DemoSample {
  kind: DemoMediaKind;
  /** Where the file is served from (apps/web/public). */
  path: string;
  fileName: string;
  mimeType: string;
  /** Voice note only. */
  durationSeconds?: number;
}

/** The two made-up files that ship with the app. A drawing and a synthetic voice. */
export const DEMO_SAMPLES: Readonly<Record<DemoMediaKind, DemoSample>> = {
  photo: {
    kind: "photo",
    path: "/assets/demo/sample-photo.jpg",
    fileName: "demo-sample-photo.jpg",
    mimeType: "image/jpeg",
  },
  voice: {
    kind: "voice",
    path: "/assets/demo/sample-voice-note.m4a",
    fileName: "demo-sample-voice-note.m4a",
    mimeType: "audio/mp4",
    durationSeconds: 8,
  },
};

/** Where an item belongs: one patient's chart media, or one patient chat. */
export const demoChartScope = (patientId: string) => `chart:${patientId}`;
export const demoChatScope = (telegramChatId: string) => `chat:${telegramChatId}`;

export interface DemoMediaItem {
  id: string;
  scope: string;
  kind: DemoMediaKind;
  /** An object URL for the file. It works in this page only. */
  url: string;
  fileName: string;
  mimeType: string;
  size: number;
  durationSeconds?: number;
  /** Device time, in milliseconds. */
  addedAt: number;
}

export interface DemoMediaInput {
  scope: string;
  kind: DemoMediaKind;
  blob: Blob;
  fileName?: string;
  durationSeconds?: number;
}

/** URL.createObjectURL and URL.revokeObjectURL, passed in so tests need no browser. */
export interface ObjectUrls {
  create(blob: Blob): string;
  revoke(url: string): void;
}

/** The oldest item is dropped when a visitor keeps more than this. */
export const DEMO_MEDIA_MAX_ITEMS = 24;

const DEFAULT_NAMES: Record<DemoMediaKind, string> = {
  photo: "photo",
  voice: "voice-note",
};

/**
 * The items a visitor tried, in memory. Nothing is written to disk, to
 * localStorage or to the server, so a reload starts empty. clear() is called
 * when the page goes away and on sign-out.
 *
 * An item whose patient or chat is gone after a reset is simply never asked
 * for again; it leaves with the next clear() or when the limit pushes it out.
 */
export class DemoMediaStore {
  private items: DemoMediaItem[] = [];
  private listeners = new Set<() => void>();
  private counter = 0;

  constructor(
    private readonly urls: ObjectUrls,
    private readonly now: () => number = () => Date.now(),
    private readonly maxItems: number = DEMO_MEDIA_MAX_ITEMS,
  ) {}

  add(input: DemoMediaInput): DemoMediaItem {
    const blobName = (input.blob as { name?: unknown }).name;
    const item: DemoMediaItem = {
      id: `demo-media-${this.now()}-${++this.counter}`,
      scope: input.scope,
      kind: input.kind,
      url: this.urls.create(input.blob),
      fileName:
        input.fileName ||
        (typeof blobName === "string" && blobName ? blobName : DEFAULT_NAMES[input.kind]),
      mimeType: input.blob.type || "",
      size: input.blob.size,
      durationSeconds: input.durationSeconds,
      addedAt: this.now(),
    };
    const next = [...this.items, item];
    while (next.length > this.maxItems) {
      const dropped = next.shift();
      if (dropped) this.urls.revoke(dropped.url);
    }
    this.items = next;
    this.emit();
    return item;
  }

  /** Every item, oldest first. The same array until something changes. */
  all(): readonly DemoMediaItem[] {
    return this.items;
  }

  list(scope: string): DemoMediaItem[] {
    return this.items.filter((item) => item.scope === scope);
  }

  remove(id: string): boolean {
    const target = this.items.find((item) => item.id === id);
    if (!target) return false;
    this.urls.revoke(target.url);
    this.items = this.items.filter((item) => item.id !== id);
    this.emit();
    return true;
  }

  clear(): void {
    if (this.items.length === 0) return;
    for (const item of this.items) this.urls.revoke(item.url);
    this.items = [];
    this.emit();
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    for (const listener of [...this.listeners]) listener();
  }
}

/** Thrown when code tries to send a file from a demo. Nothing was sent. */
export class DemoUploadRefusedError extends Error {
  constructor() {
    super("Files are not uploaded in the demo");
    this.name = "DemoUploadRefusedError";
  }
}

/**
 * The second line. Every function that sends a patient photo or a voice note
 * calls this first with the page's demo flag, so a caller that forgets to
 * keep the file on the device still sends nothing. (The third line is the
 * server, which answers 403 to every upload on a demo.)
 */
export function refuseUploadInDemo(demo: boolean): void {
  if (demo) throw new DemoUploadRefusedError();
}

/** Only pictures are kept; a document picked in the same box stays unavailable. */
export function isDemoPhotoFile(file: { type?: string | null }): boolean {
  return typeof file.type === "string" && file.type.toLowerCase().startsWith("image/");
}
