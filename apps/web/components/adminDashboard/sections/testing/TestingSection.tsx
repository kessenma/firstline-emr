// Docs: https://docs.firstline.care/command-line/test-accounts/
// apps/web/components/adminDashboard/sections/testing/TestingSection.tsx
//
// The admin dashboard's Testing section: the sets of test accounts on this server, who made
// them, when they end, when they were last used, and a Remove button for each.
//
// Rendered on the server and handed to the dashboard as a finished piece (app/admin/page.tsx),
// only where test accounts are switched on. It is not in the dashboard's own list of sections
// and has no script: a server with the switch off sends no word of it to any browser. Remove
// is a plain form (lib/testAccounts/dashboard.ts). No password is shown here: none is kept.

import { AlertTriangle, FlaskConical } from "lucide-react";
import {
  TEST_ACCOUNTS_ON_NOTICE,
  isStaleSet,
  madeByText,
  type TestAccountSetView,
  type TestAccountsStatusResponse,
} from "@firstline/shared/test-accounts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { TestingResult } from "@/lib/testAccounts/dashboard";
import { TEST_ACCOUNTS_ADMIN_REMOVE_PATH } from "@/lib/testAccounts/paths";

export const TESTING_SECTION_TITLE = "Testing";
export const TESTING_DOCS_URL = "https://docs.firstline.care/command-line/test-accounts/";

/** The dashboard tile's icon. */
export function TestingIcon() {
  return <FlaskConical className="h-5 w-5 text-muted-foreground" aria-hidden="true" />;
}

/** A time as the server writes it: the same for every admin, whatever their time zone. */
export function utcText(iso: string | null): string {
  if (!iso) return "never";
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
}

export function endText(set: Pick<TestAccountSetView, "kept" | "expired" | "expiresAt">): string {
  if (set.kept || !set.expiresAt) return "Kept: no end";
  return `${set.expired ? "Ended" : "Ends"} ${utcText(set.expiresAt)}`;
}

/** The sentence for what the last form did. A label shown here has passed the label check. */
export function resultText(result: string | undefined, label: string | undefined): { ok: boolean; text: string } | null {
  const name = label ? `"${label}"` : "The set";
  switch (result as TestingResult) {
    case "removed":
      return { ok: true, text: `${name} was removed, with its accounts and what they made.` };
    case "confirm":
      return { ok: false, text: `${name} was not removed: the label typed did not match. Someone else made this set, so its label is asked for again.` };
    case "not-yours":
      return { ok: false, text: `${name} was not removed: someone else made it. Use its own Remove button and type the label.` };
    case "gone":
      return { ok: false, text: `${name} is no longer there. Someone may have removed it already.` };
    case "refused":
      return { ok: false, text: "Nothing was removed: the server refused the request." };
    default:
      return null;
  }
}

function RemoveForm({ set }: { set: TestAccountSetView }) {
  const field = `confirm-${set.label}`;
  return (
    <details>
      <summary className="cursor-pointer text-sm font-medium text-foreground">Remove</summary>
      <form method="post" action={TEST_ACCOUNTS_ADMIN_REMOVE_PATH} className="mt-2 flex flex-col gap-2">
        <input type="hidden" name="label" value={set.label} />
        {set.mine ? (
          <p className="text-sm text-muted-foreground">
            Removes this set&apos;s accounts ({set.accounts.length}) and everything they made. This can&apos;t be undone.
          </p>
        ) : (
          <>
            <input type="hidden" name="others" value="yes" />
            <p className="text-sm text-muted-foreground">
              {madeByText(set)} made this set, not you. Ask them first. Removing it is written to the data exchange log with
              your name and theirs.
            </p>
            <label htmlFor={field} className="text-sm font-medium text-foreground">
              Type the label to remove it
            </label>
            <Input id={field} name="confirm" required autoComplete="off" placeholder={set.label} />
          </>
        )}
        <div>
          <Button type="submit" variant="destructive" size="sm">
            Remove this set
          </Button>
        </div>
      </form>
    </details>
  );
}

const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

function SetCard({ set, now, staleAfterDays }: { set: TestAccountSetView; now: Date; staleAfterDays: number }) {
  const stale = isStaleSet(set, now);
  return (
    <li className="rounded-lg border border-border p-4 flex flex-col gap-2" data-testing-set={set.label}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-foreground">{set.label}</span>
        <span className="text-sm text-muted-foreground">{endText(set)}</span>
        {stale && <span className="text-sm font-medium text-foreground">Unused for {staleAfterDays} days or more</span>}
      </div>
      <p className="text-sm text-muted-foreground">
        Made {utcText(set.createdAt)} by {madeByText(set)} ({set.mine ? "yours" : "not yours"}). Last used: {utcText(set.lastUsedAt)}.{" "}
        {count(set.accounts.length, "account", "accounts")}, {count(set.patientCount, "patient", "patients")} made.
      </p>
      <details>
        <summary className="cursor-pointer text-sm font-medium text-foreground">Accounts</summary>
        <ul className="mt-2 flex flex-col gap-1">
          {set.accounts.map((account) => (
            <li key={account.id} className="text-sm text-muted-foreground">
              <span className="break-all">{account.email}</span>: {account.kind}
              {account.admin ? ", admin" : ""}
              {account.state === "approved" ? "" : `, ${account.state}`}. Last used: {utcText(account.lastUsedAt ?? null)}.
            </li>
          ))}
        </ul>
      </details>
      <RemoveForm set={set} />
    </li>
  );
}

export interface TestingSectionProps {
  sets: TestAccountSetView[];
  status: TestAccountsStatusResponse;
  now: Date;
  /** What the last form did (from the address), if anything. */
  result?: string;
  resultLabel?: string;
  /** Set when the signed-in admin is a test account itself: the sets are not shown to it. */
  viewerIsTestAccount?: boolean;
}

export function TestingSection({ sets, status, now, result, resultLabel, viewerIsTestAccount }: TestingSectionProps) {
  const said = resultText(result, resultLabel);
  const oldest = status.oldestUnusedKept;
  return (
    <div className="flex flex-col gap-4" data-testing-section>
      <p className="flex items-start gap-2 text-sm font-medium text-foreground">
        <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden="true" />
        <span>{TEST_ACCOUNTS_ON_NOTICE}</span>
      </p>
      <p className="text-sm text-muted-foreground">
        They are on because the setting ALLOW_TEST_ACCOUNTS_ON names this server&apos;s own address ({status.address}). Remove the
        sets below first, then take the setting out, to switch them off.{" "}
        <a href={TESTING_DOCS_URL} target="_blank" rel="noreferrer" className="text-sm underline">
          How test accounts work
        </a>
      </p>

      {status.warnings.map((warning) => (
        <p key={warning} role="alert" className="flex items-start gap-2 rounded-lg border border-border p-4 text-sm text-foreground">
          <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-red-600" aria-hidden="true" />
          <span>{warning}</span>
        </p>
      ))}

      {said && (
        <p role="status" className="rounded-lg border border-border p-4 text-sm text-foreground" data-testing-result={said.ok ? "done" : "not-done"}>
          {said.text}
        </p>
      )}

      {viewerIsTestAccount ? (
        <p className="text-sm text-muted-foreground">You are signed in with a test account. A test account can&apos;t see or remove test accounts.</p>
      ) : (
        <>
          <p className="text-sm text-foreground">
            {count(status.sets.total, "set", "sets")}, {status.accounts.total} of {status.accounts.limit} accounts. Kept (no end): {status.accounts.kept} of{" "}
            {status.accounts.keptLimit} accounts. Unused for {status.staleAfterDays} days or more: {count(status.sets.stale, "set", "sets")}.{" "}
            {oldest ? `The kept set unused for longest is "${oldest.label}": nothing since ${utcText(oldest.since)}.` : "There is no kept set."}
          </p>
          {sets.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No test accounts on this server. They are made from the command line: firstline test-accounts create.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {sets.map((set) => (
                <SetCard key={set.label} set={set} now={now} staleAfterDays={status.staleAfterDays} />
              ))}
            </ul>
          )}
          <p className="text-sm text-muted-foreground">
            Passwords are never shown here. They are given once, to whoever makes a set or asks for new ones (firstline test-accounts
            rotate).
          </p>
        </>
      )}
    </div>
  );
}

/** Said to admins on every page while test accounts are on (app/layout.tsx). */
export function TestAccountsNotice() {
  return (
    <div
      role="status"
      data-test-accounts-notice
      className="sticky top-0 z-[70] flex min-h-8 w-full items-center justify-center gap-2 border-b border-border py-1.5 pl-9 pr-9 text-center text-xs font-medium bg-foreground text-background"
    >
      <FlaskConical className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{TEST_ACCOUNTS_ON_NOTICE}</span>
    </div>
  );
}
