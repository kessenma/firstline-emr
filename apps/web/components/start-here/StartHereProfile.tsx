// apps/web/components/start-here/StartHereProfile.tsx
"use client";

// "Start here" in Profile, for every account that has one, on a demo and on an organization's
// server (docs/features/specialties-and-demo-entry, "Start here"). It is closed until someone
// opens it: nothing is shown uninvited, and on a demo the list of made-up patients is read
// only then.
//
// The address /my-profile#start-here opens it: the link in the demo's account box and the
// card on the first page lead here.

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { StartHereView } from "./StartHereView";
import { START_HERE_ANCHOR, START_HERE_LABEL, START_HERE_TEXT as T } from "./startHere";
import { useStartHere } from "./useStartHere";

/** The page this section is on: a step never links to it. */
const PROFILE_PATH = "/my-profile";

const asked = () => typeof window !== "undefined" && window.location.hash === `#${START_HERE_ANCHOR}`;

export function StartHereProfile({
  className = "",
  initialOpen = false,
}: {
  className?: string;
  /** Open from the first paint: for the tests, which have no browser to press the button. */
  initialOpen?: boolean;
}) {
  const [open, setOpen] = useState(initialOpen);
  const section = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();
  const shown = useStartHere(open);
  const has = shown !== null;

  // Asked for by the address: now, and when a link on this page asks later.
  useEffect(() => {
    if (!has) return;
    const openIfAsked = () => {
      if (!asked()) return;
      setOpen(true);
      // The page may have been drawn after the browser looked for the place: go there now.
      section.current?.scrollIntoView({ block: "start" });
      heading.current?.focus({ preventScroll: true });
    };
    // A link to this place pressed again while the address already names it changes no
    // address, so the browser tells nobody: listen for the press itself.
    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (link?.getAttribute("href") === `#${START_HERE_ANCHOR}`) window.setTimeout(openIfAsked, 0);
    };
    openIfAsked();
    window.addEventListener("hashchange", openIfAsked);
    document.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("hashchange", openIfAsked);
      document.removeEventListener("click", onClick);
    };
  }, [has]);

  if (!shown) return null;

  return (
    <section
      ref={section}
      id={START_HERE_ANCHOR}
      className={`scroll-mt-20 rounded-lg border border-border p-4 text-sm text-foreground ${className}`}
      aria-labelledby={`${id}-title`}
      data-start-here-profile
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id={`${id}-title`} ref={heading} tabIndex={-1} className="text-base font-semibold text-foreground outline-hidden">
            {START_HERE_LABEL}
          </h3>
          <p className="mt-1 text-muted-foreground">{T.profileLine}</p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          id={`${id}-toggle`}
          aria-expanded={open}
          aria-controls={`${id}-steps`}
          // "Show Start here" / "Hide Start here" for a screen reader.
          aria-labelledby={`${id}-toggle ${id}-title`}
          onClick={() => setOpen((now) => !now)}
          data-start-here-toggle
        >
          {open ? T.hide : T.show}
        </Button>
      </div>
      {open && (
        <div id={`${id}-steps`} className="mt-4 border-t border-border pt-4">
          <StartHereView shown={shown} currentPath={PROFILE_PATH} headingLevel={4} />
        </div>
      )}
    </section>
  );
}
