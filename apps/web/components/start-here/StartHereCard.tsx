// apps/web/components/start-here/StartHereCard.tsx
"use client";

// The "Start here" card on the first page after entering the demo
// (docs/features/specialties-and-demo-entry, "Start here"). It is shown only on a demo, only to
// a visitor's own account, and only when the visitor asked for it at the entry (the third
// question, or the fast path's tick box). Closing it is kept in this browser; it does not come
// back by itself, and the same list stays in Profile.
//
// On an organization's server this draws nothing, ever: there "Start here" opens from Profile
// only (D19: "it opens by itself only in the demo, when asked for").

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { X } from "lucide-react";
import { isDemoVisitorEmail } from "@firstline/shared/demo";
import { useDemo } from "@/components/demo/useDemo";
import { StartHereView } from "./StartHereView";
import { DASHBOARD_PATH, START_HERE_LABEL, START_HERE_PROFILE_PATH, START_HERE_TEXT as T, rememberCardClosed, showsCard } from "./startHere";
import { useStartHere } from "./useStartHere";

function browserStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function StartHereCard({
  className = "",
  currentPath = DASHBOARD_PATH,
  initialOpen = false,
}: {
  className?: string;
  /** The address of the page the card is on (the first page after entering): not linked again. */
  currentPath?: string;
  /** Open from the first paint: for the tests, which have no browser to ask. */
  initialOpen?: boolean;
}) {
  const demo = useDemo();
  const { data: session } = useSession();
  const email = session?.user?.email;
  // Closed until the browser says otherwise: the server draws nothing, so the page it sends
  // is the same with and without this card.
  const [open, setOpen] = useState(initialOpen);
  const id = useId();

  useEffect(() => {
    setOpen(showsCard(!!demo, email, browserStorage()));
  }, [demo, email]);

  // Whatever the browser kept, and whatever a test asks: a demo visitor's own account only.
  const mayShow = !!demo && isDemoVisitorEmail(email);

  const shown = useStartHere(open && mayShow);
  if (!open || !mayShow || !shown) return null;

  const close = () => {
    rememberCardClosed(browserStorage());
    setOpen(false);
  };

  return (
    <section
      className={`relative rounded-lg border border-border bg-card p-4 text-card-foreground shadow-sm sm:p-5 ${className}`}
      aria-labelledby={`${id}-title`}
      data-start-here-card
    >
      <h2 id={`${id}-title`} className="pr-10 text-lg font-semibold leading-tight text-foreground">
        {START_HERE_LABEL}
      </h2>
      <button
        type="button"
        onClick={close}
        aria-label={T.close}
        className="absolute right-3 top-3 inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
        data-start-here-close
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
      <div className="mt-2">
        <StartHereView shown={shown} currentPath={currentPath} headingLevel={3} />
      </div>
      <p className="mt-4 text-xs text-muted-foreground">
        <Link
          href={START_HERE_PROFILE_PATH}
          className="rounded-sm text-xs text-muted-foreground underline underline-offset-4 hover:no-underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
        >
          {T.alsoInProfile}
        </Link>
      </p>
    </section>
  );
}
