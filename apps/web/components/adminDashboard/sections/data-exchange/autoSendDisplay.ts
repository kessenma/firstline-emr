// apps/web/components/adminDashboard/sections/data-exchange/autoSendDisplay.ts
// Words the automatic sending card shows (phase-6-auto-send.md → Admin screen). Pure, so the
// wording is tested without a browser. Short and plain on purpose.

import type { AutoSendStatus, StartPrompt } from "@/lib/fhir/autosend/api";
import type { AutoSendMode, OutboxState, PauseReason } from "@/lib/fhir/autosend/types";

export type CardTone = "good" | "working" | "attention" | "bad" | "muted";

/** "20 s", "4 min", "3 h", "2 days". */
export function shortDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h`;
  return `${Math.round(h / 24)} days`;
}

/** "15 minutes", "1 hour", "90 minutes". */
export function minutesText(minutes: number): string {
  if (minutes > 0 && minutes % 60 === 0) {
    const h = minutes / 60;
    return h === 1 ? "1 hour" : `${h} hours`;
  }
  return minutes === 1 ? "1 minute" : `${minutes} minutes`;
}

/** Q113, shown plainly on the card. */
export function timingLine(status: Pick<AutoSendStatus, "quietMinutes" | "maxWaitMinutes">): string {
  return `A changed patient is sent once nobody has changed them for ${minutesText(status.quietMinutes)}, and at most ${minutesText(status.maxWaitMinutes)} after the first change.`;
}

function clock(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

const PAUSE_WORDS: Record<PauseReason, string> = {
  admin: "Paused",
  sign_in: "Paused: sign in to OpenEMR again",
  certificate: "Paused: OpenEMR's certificate needs a check",
  version: "Paused: OpenEMR needs version 8.5 or newer",
  restore: "Paused after a backup was restored",
};

/** What a pause asks of the admin, under the state line. */
export const PAUSE_HELP: Record<PauseReason, string> = {
  admin: "Changes are still collected. Resume to send them.",
  sign_in: "Use Sign in again in the connection above. Sending resumes by itself after that.",
  certificate: "Check the certificate in the connection above. Sending resumes by itself after that.",
  version: "Sending resumes by itself once OpenEMR is updated.",
  restore: "Check the restored data, then resume. You'll be asked about existing patients again.",
};

/** The one line of state ("On: 3 waiting, oldest 4 min"). */
export function stateLine(
  status: Pick<AutoSendStatus, "state" | "pausedReason" | "retryAt" | "counts" | "oldestWaitingSince" | "connected" | "stuckSince">,
  now: Date,
): { text: string; tone: CardTone } {
  switch (status.state) {
    case "off":
      return { text: "Off", tone: "muted" };
    case "not_signed_in":
      return {
        text: status.connected ? "Paused: sign in to OpenEMR again" : "Paused: no OpenEMR connected",
        tone: "attention",
      };
    case "paused":
      return { text: PAUSE_WORDS[status.pausedReason ?? "admin"], tone: "attention" };
    case "backing_off": {
      const since = status.stuckSince ? Date.parse(status.stuckSince) : Number.NaN;
      const waited = Number.isNaN(since) ? "" : ` for ${shortDuration(now.getTime() - since)}`;
      return {
        text: `Waiting for OpenEMR${waited}${status.retryAt ? `, next try ${clock(status.retryAt)}` : ""}`,
        tone: "attention",
      };
    }
    case "on": {
      const n = status.counts.waiting;
      if (!n) return { text: "On: nothing waiting", tone: "good" };
      const oldest = status.oldestWaitingSince
        ? `, oldest ${shortDuration(now.getTime() - new Date(status.oldestWaitingSince).getTime())}`
        : "";
      return { text: `On: ${n} waiting${oldest}`, tone: "working" };
    }
  }
}

/** The notifications server line (AD3, AD13). Null when sending is off. */
export function tickerLine(
  status: Pick<AutoSendStatus, "mode" | "tickerSeenAt" | "tickerSilent">,
  now: Date,
): { text: string; warn: boolean } | null {
  if (status.mode === "off") return null;
  if (status.tickerSilent) {
    return {
      text: "The background sender (notifications server) isn't running. Sending moves only while this page is open.",
      warn: true,
    };
  }
  const ago = status.tickerSeenAt ? shortDuration(now.getTime() - new Date(status.tickerSeenAt).getTime()) : "";
  return { text: `Background sender last seen ${ago} ago`, warn: false };
}

export function scopeLabel(mode: AutoSendMode, missionNames: string[]): string {
  if (mode === "all") return "all patients";
  if (mode === "missions") {
    if (missionNames.length === 1) return `patients in ${missionNames[0]}`;
    return `patients in ${missionNames.length} missions`;
  }
  return "nobody";
}

/** The counts row; each opens its list. `sent` shows the last 24 hours. */
export const COUNT_ITEMS: ReadonlyArray<{ state: OutboxState; label: string; tone: CardTone }> = [
  { state: "waiting", label: "Waiting", tone: "working" },
  { state: "sent", label: "Sent, last 24 h", tone: "good" },
  { state: "needs_attention", label: "Needs attention", tone: "attention" },
  { state: "not_ready", label: "Not ready", tone: "muted" },
  { state: "from_file", label: "Came from a file", tone: "muted" },
  { state: "failed", label: "Failed", tone: "bad" },
];

export function countFor(status: Pick<AutoSendStatus, "counts" | "sentLast24h">, state: OutboxState): number {
  return state === "sent" ? status.sentLast24h : status.counts[state];
}

/** What each list is about, above its rows. */
export const LIST_HELP: Record<OutboxState, string> = {
  waiting: "Sent after the quiet time. A new change restarts the wait.",
  sent: "Everything changed up to the time shown is in OpenEMR.",
  needs_attention:
    "Something was changed in OpenEMR, refused or failed. Automatic sending never overwrites OpenEMR. Send by hand to choose.",
  not_ready: "Missing what OpenEMR needs. Sent at the next change once fixed.",
  from_file: "Imported from a file, so it may already be in OpenEMR. Never sent automatically.",
  failed: "Couldn't be sent after several tries. Retry, or wait for the next change.",
};

export function patientsWord(n: number): string {
  return n === 1 ? "1 patient" : `${n} patients`;
}

/** Q112: the "send now" button and the left-out note. */
export function promptText(prompt: StartPrompt): { sendLabel: string; leftOut: string | null; none: boolean } {
  const left: string[] = [];
  if (prompt.notReady) left.push(`${prompt.notReady} not ready`);
  if (prompt.fromFile) left.push(`${prompt.fromFile} came from a file`);
  return {
    sendLabel: prompt.neverSent ? `Send the ${patientsWord(prompt.neverSent)} now` : "Nobody to send now",
    leftOut: left.length ? `Left out: ${left.join(", ")}.` : null,
    none: prompt.neverSent === 0,
  };
}

/** The row's "since" cell. */
export function sinceText(iso: string, now: Date): string {
  return `${shortDuration(now.getTime() - new Date(iso).getTime())} ago`;
}

/** A waiting row's due time: "sends in about 13 min" or "due now". */
export function dueText(iso: string | null, now: Date): string | null {
  if (!iso) return null;
  const ms = new Date(iso).getTime() - now.getTime();
  return ms > 30_000 ? `sends in about ${shortDuration(ms)}` : "due now";
}
