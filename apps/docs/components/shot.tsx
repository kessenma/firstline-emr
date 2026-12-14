/**
 * <Shot>: a screenshot slot that shows a placeholder until its image exists.
 *
 *   <Shot id="triage-02-set-priority" where="web" alt="…" caption="…" marks={[{ title: 'Priority', text: '…' }]}>
 *     What the screen should show and how to reach it, for whoever takes the screenshot.
 *   </Shot>
 *
 * Server component: looks for public/screens/<id>.jpg when the site is built, so a dropped-in
 * image appears on the next build without editing the page. Marks are plain strings; add x/y
 * (in the frame's pixel size below) once the real image exists. A mark may also carry
 * `box: [left, top, width, height]` (same units) to outline the part of the screen it explains.
 * `notes="below"` puts the numbered notes under a wide picture instead of beside it.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ReactNode } from "react";

export type ShotWhere = "web" | "web-phone" | "ios-sim" | "device" | "telegram";
export type ShotMark = {
  title?: string;
  text: string;
  x?: number;
  y?: number;
  /** Thin outline around what the mark explains: [left, top, width, height] in frame units. */
  box?: [number, number, number, number];
};

const WHERE_LABEL: Record<ShotWhere, string> = {
  web: "Web app · desktop browser",
  "web-phone": "Web page · phone-width browser",
  "ios-sim": "iOS app · simulator",
  device: "iOS app · real iPhone",
  telegram: "Telegram · patient’s phone",
};

type Frame = "phone" | "desktop";
const FRAME: Record<
  Frame,
  { w: number; h: number; box: string; radius: string }
> = {
  phone: {
    w: 402,
    h: 874,
    box: "max-w-[240px]",
    radius: "rounded-[1.6rem] border-[5px]",
  },
  desktop: {
    w: 1440,
    h: 900,
    box: "max-w-[720px]",
    radius: "rounded-lg border",
  },
};

const frameFor = (where: ShotWhere, frame?: Frame): Frame =>
  frame ?? (where === "web" ? "desktop" : "phone");

const imagePath = (name: string) =>
  join(process.cwd(), "public", "screens", `${name}.jpg`);
const imageExists = (name: string) => existsSync(imagePath(name));

/** Pixel size of a baseline/progressive JPEG, read from its SOF marker (for the gallery). */
function jpegSize(name: string): { width: number; height: number } | undefined {
  try {
    const b = readFileSync(imagePath(name));
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return undefined;
      const marker = b[i + 1];
      const len = b.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
      }
      i += 2 + len;
    }
  } catch {}
  return undefined;
}

export function Shot({
  id,
  where,
  alt,
  caption,
  marks,
  frame,
  notes = "side",
  children,
}: {
  id: string;
  where: ShotWhere;
  alt: string;
  caption?: ReactNode;
  marks?: ShotMark[];
  frame?: Frame;
  /** Where the numbered notes go: beside the picture (default) or under it, full width. */
  notes?: "side" | "below";
  children?: ReactNode;
}) {
  const f = FRAME[frameFor(where, frame)];
  const has = imageExists(id);
  const size = has ? jpegSize(id) : undefined;
  const placed = has
    ? (marks ?? []).filter((m) => m.x !== undefined && m.y !== undefined)
    : [];

  const picture = has ? (
    <div
      className={`relative mx-auto w-full overflow-hidden border-fd-foreground/85 bg-fd-background shadow-lg ${f.box} ${f.radius}`}
    >
      {/* Click opens the zoomable gallery (components/shot-gallery.tsx); the plain link is the fallback. */}
      <a
        href={`/screens/${id}.jpg`}
        target="_blank"
        rel="noreferrer"
        title="Click to enlarge"
        className="group block cursor-zoom-in"
        data-shot-src={`/screens/${id}.jpg`}
        data-shot-alt={alt}
        data-shot-caption={typeof caption === "string" ? caption : undefined}
        data-shot-width={size?.width}
        data-shot-height={size?.height}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/screens/${id}.jpg`}
          alt={alt}
          loading="lazy"
          className="m-0 block h-auto w-full"
        />
        <span
          aria-hidden
          className="pointer-events-none absolute right-2 bottom-2 flex size-7 items-center justify-center rounded-full bg-black/60 text-white opacity-70 transition-opacity group-hover:opacity-100"
        >
          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5M11 8v6M8 11h6" />
          </svg>
        </span>
      </a>
      {placed
        .filter((m) => m.box)
        .map((m) => (
          <span
            key={`box-${marks!.indexOf(m)}`}
            aria-hidden
            className="pointer-events-none absolute rounded-md border-2 border-fd-primary shadow-[0_0_0_1px_rgba(255,255,255,0.7)]"
            style={{
              left: `${(m.box![0] / f.w) * 100}%`,
              top: `${(m.box![1] / f.h) * 100}%`,
              width: `${(m.box![2] / f.w) * 100}%`,
              height: `${(m.box![3] / f.h) * 100}%`,
            }}
          />
        ))}
      {placed.map((m) => (
        <span
          key={marks!.indexOf(m)}
          aria-hidden
          className="absolute flex size-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-fd-primary text-xs font-semibold text-white shadow"
          style={{
            left: `${(m.x! / f.w) * 100}%`,
            top: `${(m.y! / f.h) * 100}%`,
          }}
        >
          {marks!.indexOf(m) + 1}
        </span>
      ))}
    </div>
  ) : (
    <div
      className={`mx-auto flex w-full flex-col gap-2 border-2 border-dashed border-fd-primary/50 bg-fd-primary/5 p-4 text-left ${f.box} ${f.radius.replace(/border(-\[\d+px\])?/, "")}`}
      style={{ aspectRatio: `${f.w} / ${f.h}` }}
    >
      <span className="text-xs font-medium text-fd-primary">
        Screenshot coming · {WHERE_LABEL[where]}
      </span>
      <div className="text-sm text-fd-muted-foreground [overflow-wrap:anywhere] [&>p]:m-0">
        {children ?? alt}
      </div>
      <code className="mt-auto self-start rounded bg-fd-background px-1.5 py-0.5 text-[0.7rem] opacity-70">
        {id}
      </code>
    </div>
  );

  const cap = caption && (
    <figcaption className="mt-2 text-center text-sm text-fd-muted-foreground">
      {caption}
    </figcaption>
  );
  if (marks && marks.length > 0) {
    return (
      <figure
        className={`dk-shot-annotated not-prose my-6 flex flex-col items-center ${notes === "below" ? "gap-4" : "gap-6 sm:flex-row sm:items-start"}`}
      >
        <div
          className={`w-full ${notes === "below" ? "" : `sm:shrink-0 ${f.box === "max-w-[240px]" ? "sm:w-[240px]" : "sm:w-3/5"}`}`}
        >
          {picture}
          {cap}
        </div>
        <ol
          className={`m-0 flex list-none flex-col gap-3 p-0 text-sm ${notes === "below" ? "w-full max-w-[720px]" : "sm:pt-4"}`}
        >
          {marks.map((m, i) => (
            <li key={i} className="flex gap-3">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-fd-primary text-xs font-semibold text-white">
                {i + 1}
              </span>
              <span className="pt-0.5">
                {m.title && <b>{m.title}. </b>}
                {m.text}
              </span>
            </li>
          ))}
        </ol>
      </figure>
    );
  }
  return (
    <figure className="not-prose my-6">
      {picture}
      {cap}
    </figure>
  );
}

/** Two or three phone shots side by side (stacked on narrow screens). */
export function Shots({ children }: { children: ReactNode }) {
  return (
    <div className="not-prose my-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 [&>figure]:my-0 [&_.dk-shot-annotated]:!flex-col">
      {children}
    </div>
  );
}
