"use client";

import { useEffect, useRef, useState } from "react";
import { ILLUSTRATION_SIZES, type IllustrationName } from "@/components/illustration-sizes";

/**
 * <Illustration name="offline-triage" alt="…" caption="…" />
 *
 * A fine-line picture from public/illustrations/<name>.svg (drawn by illustrations/build.mjs),
 * with a one-sentence caption under it.
 *
 * - Lazy: the SVG is fetched when the figure comes near the viewport, then inlined, so its
 *   colours follow the docs theme toggle (the --fl-* variables in app/global.css), not only the
 *   system setting. Without JavaScript, a plain <img> shows it in the system's colour scheme.
 * - Space is reserved from the picture's size, so nothing jumps when it loads.
 * - alt describes the scene for screen readers; the caption says what it means.
 */
export function Illustration({ name, alt, caption }: { name: IllustrationName; alt: string; caption?: string }) {
  const [width, height] = ILLUSTRATION_SIZES[name];
  const src = `/illustrations/${name}.svg`;
  const ref = useRef<HTMLDivElement>(null);
  const [svg, setSvg] = useState<string | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let cancelled = false;
    const load = () =>
      fetch(src)
        .then((res) => (res.ok ? res.text() : Promise.reject(new Error(String(res.status)))))
        .then((text) => {
          if (cancelled) return;
          // The wrapper carries the alt text; the inlined SVG itself is decorative.
          setSvg(
            text
              .replace(/<title>[\s\S]*?<\/title>/, "")
              .replace("<svg ", '<svg aria-hidden="true" focusable="false" '),
          );
        })
        .catch(() => {});
    if (!("IntersectionObserver" in window)) {
      load();
      return () => {
        cancelled = true;
      };
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          load();
        }
      },
      { rootMargin: "300px 0px" },
    );
    io.observe(el);
    return () => {
      cancelled = true;
      io.disconnect();
    };
  }, [src]);

  return (
    <figure className="fl-figure not-prose my-8">
      <div
        ref={ref}
        role="img"
        aria-label={alt}
        className="fl-figure-art mx-auto w-full"
        style={{ aspectRatio: `${width} / ${height}`, maxWidth: width }}
        {...(svg ? { dangerouslySetInnerHTML: { __html: svg } } : {})}
      >
        {svg ? undefined : (
          <noscript>
            <img src={src} alt="" width={width} height={height} loading="lazy" decoding="async" />
          </noscript>
        )}
      </div>
      {caption ? (
        <figcaption className="mx-auto mt-3 max-w-xl text-center text-sm text-fd-muted-foreground">{caption}</figcaption>
      ) : null}
    </figure>
  );
}
