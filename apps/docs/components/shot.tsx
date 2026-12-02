/**
 * <Shot>: a screenshot slot that shows a placeholder until its image exists.
 *
 *   <Shot id="triage-02-set-priority" where="web" alt="…" caption="…" marks={[{ title: 'Priority', text: '…' }]}>
 *     What the screen should show and how to reach it, for whoever takes the screenshot.
 *   </Shot>
 *
 * Server component: looks for public/screens/<id>.jpg when the site is built, so a dropped-in
 * image appears on the next build without editing the page. Marks are plain strings; add x/y
 * (in the frame's pixel size below) once the real image exists.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { ReactNode } from "react";

export type ShotWhere = "web" | "web-phone" | "ios-sim" | "device" | "telegram";
export type ShotMark = { title?: string; text: string; x?: number; y?: number };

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

const imageExists = (name: string) =>
  existsSync(join(process.cwd(), "public", "screens", `${name}.jpg`));

export function Shot({
  id,
  where,
  alt,
  caption,
  marks,
  frame,
  children,
}: {
  id: string;
  where: ShotWhere;
  alt: string;
  caption?: ReactNode;
  marks?: ShotMark[];
  frame?: Frame;
  children?: ReactNode;
}) {
  const f = FRAME[frameFor(where, frame)];
  const has = imageExists(id);
  const placed = has
    ? (marks ?? []).filter((m) => m.x !== undefined && m.y !== undefined)
    : [];

  const picture = has ? (
    <div
      className={`relative mx-auto w-full overflow-hidden border-fd-foreground/85 bg-fd-background shadow-lg ${f.box} ${f.radius}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <a href={`/screens/${id}.jpg`} target="_blank" rel="noreferrer" title="Open full size">
        <img
          src={`/screens/${id}.jpg`}
          alt={alt}
          loading="lazy"
          className="m-0 block h-auto w-full"
        />
      </a>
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
      <figure className="dk-shot-annotated not-prose my-6 flex flex-col items-center gap-6 sm:flex-row sm:items-start">
        <div
          className={`w-full sm:shrink-0 ${f.box === "max-w-[240px]" ? "sm:w-[240px]" : "sm:w-3/5"}`}
        >
          {picture}
          {cap}
        </div>
        <ol className="m-0 flex list-none flex-col gap-3 p-0 text-sm sm:pt-4">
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
