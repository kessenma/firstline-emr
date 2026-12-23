// apps/web/components/demo/DemoAccountBox.tsx
"use client";

// "Your demo account" in Profile, on a demo, for a visitor's own account
// (docs/features/specialties-and-demo-entry, "The demo entry"): what the account is, and a
// switch for its admin rights, and a link to "Start here" further down the page. Renders nothing for a seeded account and on an organization's
// server.
//
// The switch asks the server (POST /api/demo/me, the signed-in account only) and then has the
// session read again: the cookie follows the database on every session read (lib/auth.ts), so
// the menu, this page and every check on it show what the new rights give at once.

import { useId, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { Loader2 } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { useDemo } from "./useDemo";
import { setOwnAdminRights } from "./demoCalls";
import { ACCOUNT_BOX_TEXT as T, ownAccountWords, showsAccountBox } from "./demoEntry";
import { START_HERE_ANCHOR, hasStartHere } from "@/components/start-here/startHere";

const SWITCH = '[data-demo-account-box] [role="switch"]';

/** Put the focus on an element once it is on the page (tried for a second). */
function focusWhenDrawn(selector: string, triesLeft = 20): void {
  const found = document.querySelector<HTMLElement>(selector);
  if (found?.isConnected && document.activeElement !== found) found.focus();
  if (document.activeElement !== found && triesLeft > 0) window.setTimeout(() => focusWhenDrawn(selector, triesLeft - 1), 50);
}

export function DemoAccountBox() {
  const demo = useDemo();
  const { data: session, update } = useSession();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const lock = useRef(false);
  const id = useId();

  const user = session?.user;
  if (!user || !showsAccountBox(!!demo, user.email)) return null;
  const on = user.isAdmin === true;

  const switchRights = async (wanted: boolean) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setProblem(null);
    const fromKeyboard = document.activeElement?.matches(SWITCH) === true;
    const result = await setOwnAdminRights(wanted);
    if (result.ok) {
      // Only asks for the re-read: the rights come from the database, not from this call.
      await update();
      // While the session is read again the profile page draws itself anew, this box with
      // it. Someone who pressed the switch with the keyboard gets their place back.
      if (fromKeyboard) focusWhenDrawn(SWITCH);
    } else {
      setProblem(result.error);
    }
    lock.current = false;
    setBusy(false);
  };

  return (
    <section
      className="mt-8 rounded-lg border border-border bg-muted/40 p-4 text-sm text-foreground"
      aria-labelledby={`${id}-title`}
      data-demo-account-box
    >
      <h3 id={`${id}-title`} className="text-base font-semibold text-foreground">
        {T.title}
      </h3>
      <p className="mt-1 text-muted-foreground" data-demo-account-line>
        {ownAccountWords(demo?.entry, {
          accountType: user.accountType,
          specialties: user.doctorSpecialty as readonly string[] | undefined,
          email: user.email,
        })}
      </p>
      <div className="mt-3 flex items-start gap-3">
        <Switch
          id={`${id}-switch`}
          checked={on}
          // Not disabled while it works: a disabled switch drops the keyboard's focus. A second
          // press before the answer is ignored (the lock above).
          aria-busy={busy}
          onCheckedChange={switchRights}
          aria-labelledby={`${id}-label`}
          aria-describedby={`${id}-note`}
          className="mt-0.5"
        />
        <p>
          <label id={`${id}-label`} htmlFor={`${id}-switch`} className="font-semibold">
            {T.rights}
          </label>
          {busy && <Loader2 className="ml-2 inline h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
          <span className="text-muted-foreground" aria-hidden="true">
            {" · "}
          </span>
          <span id={`${id}-note`} className="text-muted-foreground">
            {T.rightsNote}
          </span>
        </p>
      </div>
      <p className="mt-3 text-muted-foreground">{T.changeNote}</p>
      {hasStartHere(user.accountType) && (
        <p className="mt-3">
          {/* A plain link to a place on this page: the section opens itself when asked for. */}
          <a
            href={`#${START_HERE_ANCHOR}`}
            className="rounded-sm text-sm font-medium text-primary underline underline-offset-4 hover:no-underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
            data-demo-start-here-link
          >
            {T.startHere}
          </a>
        </p>
      )}
      {problem && (
        <p role="alert" className="mt-2 text-red-700 dark:text-red-400">
          {problem}
        </p>
      )}
    </section>
  );
}
