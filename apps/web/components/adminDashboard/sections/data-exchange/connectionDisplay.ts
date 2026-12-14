// apps/web/components/adminDashboard/sections/data-exchange/connectionDisplay.ts
// Pure helpers for the OpenEMR connection, send and status panels: setup step states, words for
// sign-in errors and send outcomes, grouped failures, and the "not sent" list from support.ts.
// No React, no fetch, so they can be unit tested.

import type { JobView } from "@/lib/fhir/jobs/api";
import type { SendItemOutcome, SendItemReport, SendPatientReport } from "@/lib/fhir/jobs/types";
import type { CertificateCheckResponse, ConnectionView, TestResponse } from "@/lib/fhir/remote/api";
import { PIN_EXPIRY_WARNING_DAYS } from "@/lib/fhir/remote/pinnedCertWords";
import { SUPPORT } from "@/lib/fhir/support";

// ── Setup steps ──

export type StepState = "done" | "todo" | "attention";

export interface SetupSteps {
  address: StepState;
  pull: StepState;
  send: StepState;
}

/** Step states from the connection and this visit's test results. */
export function setupSteps(
  conn: ConnectionView | null,
  tests: { pull?: TestResponse | null; send?: TestResponse | null },
): SetupSteps {
  if (!conn) return { address: "todo", pull: "todo", send: "todo" };
  const pull: StepState = tests.pull ? (tests.pull.ok ? "done" : "attention") : conn.pull.lastPullAt ? "done" : "todo";
  let send: StepState = "todo";
  if (tests.send) send = tests.send.ok ? "done" : "attention";
  else if (conn.send.signedIn) send = conn.send.lastSendAt ? "done" : "todo";
  return { address: "done", pull, send };
}

export function stepStateLabel(state: StepState): string {
  return state === "done" ? "Done" : state === "attention" ? "Needs attention" : "To do";
}

/**
 * What a send takes with each patient, for the Send panel and its confirm dialog. Keep it in
 * step with fhir-mapping.md → What moves and the docs' send page (a test checks both words).
 */
export const SEND_CONTENTS =
  "problems, allergies, medicines, surgeries, visits with their vitals, lab results, prescriptions, " +
  "medicine orders, finished notes and a Firstline summary of the chief complaint and family and " +
  "social history";

/** host[:port] of an address, for short labels. */
export function hostOf(url: string | null | undefined): string {
  if (!url) return "";
  try {
    return new URL(url).host || url;
  } catch {
    return url;
  }
}

export function jwkText(jwk: Record<string, unknown> | null | undefined): string {
  return jwk ? JSON.stringify(jwk, null, 2) : "";
}

// ── Sign-in result (?signedIn=1 / ?signInError=<code>) ──

export function signInErrorMessage(code: string, clientsPath: string): string {
  switch (code) {
    case "state":
      return "The sign-in took too long or was started in another window. Try again.";
    case "denied":
      return "OpenEMR didn't give access. Sign in again and allow access when OpenEMR asks.";
    case "exchange":
      return `OpenEMR didn't accept the sign-in. Check that "Firstline (send)" is enabled in ${clientsPath}, then try again.`;
    case "not_connected":
      return "No OpenEMR server is connected.";
    default:
      return "Couldn't reach OpenEMR's sign-in. Try again.";
  }
}

/** Reads ?signedIn / ?signInError from a query string; null when neither is there. */
export function readSignInResult(search: string): { ok: true } | { ok: false; code: string } | null {
  const q = new URLSearchParams(search);
  if (q.get("signedIn") === "1") return { ok: true };
  const code = q.get("signInError");
  return code ? { ok: false, code } : null;
}

// ── Send results ──

const ITEM_LABELS: Record<string, string> = {
  patient: "Patient details",
  problem: "Problem",
  diagnosis: "Diagnosis",
  chief_complaint: "Chief complaint",
  allergy: "Allergy",
  medication: "Medicine",
  med_order: "Medicine order",
  surgery: "Surgery",
  note: "Note",
  summary: "Firstline summary",
  family_history: "Family history",
};

export function itemLabel(kind: string): string {
  const label = ITEM_LABELS[kind] ?? kind.replace(/_/g, " ");
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** A reason as shown: no plan references, no "Not sent:" repeated after the outcome. */
export function reasonText(reason: string, outcome?: SendItemOutcome): string {
  let r = plainSupportText(reason);
  if (outcome === "not_sent") r = r.replace(/^Not sent:\s*/i, "");
  return r.charAt(0).toUpperCase() + r.slice(1);
}

const OUTCOME_LABELS: Record<SendItemOutcome, string> = {
  created: "Added",
  updated: "Updated",
  unchanged: "Unchanged",
  changed_there: "Changed in OpenEMR, kept",
  refused: "Refused by OpenEMR",
  not_sent: "Not sent",
  failed: "Failed",
};

export function outcomeLabel(outcome: SendItemOutcome): string {
  return OUTCOME_LABELS[outcome] ?? outcome;
}

export type OutcomeTone = "good" | "muted" | "attention" | "bad";

export function outcomeTone(outcome: SendItemOutcome): OutcomeTone {
  if (outcome === "created" || outcome === "updated") return "good";
  if (outcome === "unchanged" || outcome === "not_sent") return "muted";
  if (outcome === "changed_there") return "attention";
  return "bad";
}

export interface ItemGroup {
  kind: string;
  label: string;
  outcome: SendItemOutcome;
  count: number;
  reasons: string[];
}

/** One patient's items grouped by kind and outcome (\"Problem · Added · 2\"), with distinct reasons. */
export function groupItems(items: readonly SendItemReport[]): ItemGroup[] {
  const order = Object.keys(ITEM_LABELS);
  const groups = new Map<string, ItemGroup>();
  for (const i of items) {
    const key = `${i.kind}|${i.outcome}`;
    const g = groups.get(key) ?? { kind: i.kind, label: itemLabel(i.kind), outcome: i.outcome, count: 0, reasons: [] };
    g.count++;
    const reason = i.reason ? reasonText(i.reason, i.outcome) : null;
    if (reason && !g.reasons.includes(reason)) g.reasons.push(reason);
    groups.set(key, g);
  }
  const rank = (k: string) => (order.indexOf(k) === -1 ? order.length : order.indexOf(k));
  return [...groups.values()].sort((a, b) => rank(a.kind) - rank(b.kind) || a.outcome.localeCompare(b.outcome));
}

/**
 * A ready patient for whom nothing was written: every item came back Unchanged or Not sent (by
 * design). Kept-in-OpenEMR, refused and failed items don't count as unchanged.
 */
export function patientUnchanged(p: SendPatientReport): boolean {
  return p.ready && p.items.length > 0 && p.items.every((i) => i.outcome === "unchanged" || i.outcome === "not_sent");
}

/** One line for a sent patient: what happened overall. */
export function patientSummary(p: SendPatientReport): { label: string; tone: OutcomeTone } {
  if (!p.ready) return { label: "Not sent", tone: "attention" };
  if (patientUnchanged(p)) return { label: "Unchanged", tone: "muted" };
  const bad = p.items.filter((i) => i.outcome === "refused" || i.outcome === "failed").length;
  const kept = p.items.filter((i) => i.outcome === "changed_there").length;
  if (bad && bad === p.items.length) return { label: "Failed", tone: "bad" };
  if (bad) return { label: `Sent, ${bad} ${bad === 1 ? "item" : "items"} failed`, tone: "bad" };
  if (kept) return { label: `Sent, ${kept} changed in OpenEMR`, tone: "attention" };
  return { label: "Sent", tone: "good" };
}

export function sendReport(job: Pick<JobView, "report"> | null | undefined): SendPatientReport[] {
  return job?.report?.send ?? [];
}

/**
 * "2 of 5 patients" while a send runs, counting ready patients only (Kyle, 2026-12-13): patients
 * found not ready so far come off both numbers and are counted apart in `notReady`.
 */
export function sendProgress(job: Pick<JobView, "counts"> & Partial<Pick<JobView, "report">>): {
  done: number;
  total: number;
  notReady: number;
} {
  const all = Number(job.counts?.patients ?? 0) || 0;
  const allDone = Number(job.counts?.patientsDone ?? 0) || 0;
  const fromReport = sendReport(job as Pick<JobView, "report">).filter((p) => !p.ready).length;
  const notReady = Math.max(Number(job.counts?.notReady ?? 0) || 0, fromReport);
  const total = Math.max(0, all - notReady);
  const done = Math.max(0, Math.min(allDone, all || allDone) - notReady);
  return { done: Math.min(done, total || done), total, notReady };
}

/** The send's header line: ready patients done, else a word when none was ready. */
export function sendHeader(job: Pick<JobView, "counts" | "report">): string {
  const { done, total, notReady } = sendProgress(job);
  if (total) return `${done} of ${total} ${total === 1 ? "patient" : "patients"}`;
  return notReady ? "No patient was ready" : "Send to OpenEMR";
}

export interface FailureReason {
  message: string;
  count: number;
}

/** Reasons for refused, failed and kept items (and not-ready patients) across a send, most first. */
export function sendFailures(job: Pick<JobView, "report"> | null | undefined): FailureReason[] {
  const counts = new Map<string, number>();
  const add = (m: string) => counts.set(m, (counts.get(m) ?? 0) + 1);
  for (const p of sendReport(job)) {
    if (!p.ready) for (const r of p.reasons) add(`Not ready: ${reasonText(r)}`);
    for (const i of p.items) {
      if (i.outcome === "refused" || i.outcome === "failed" || i.outcome === "changed_there") {
        add(`${itemLabel(i.kind)}: ${i.reason ? reasonText(i.reason) : outcomeLabel(i.outcome).toLowerCase()}`);
      }
    }
  }
  return [...counts.entries()]
    .map(([message, count]) => ({ message, count }))
    .sort((a, b) => b.count - a.count || a.message.localeCompare(b.message));
}

/**
 * Patients sent, unchanged and not ready, from the report's outcomes (past runs list and the run
 * header): "2 unchanged" when nothing changed; "1 sent, 1 unchanged, 1 not ready" when mixed.
 * "with failures" counts the sent patients that had a refused or failed item.
 */
export function sendRunSummary(job: Pick<JobView, "report" | "counts">): string {
  const patients = sendReport(job);
  if (!patients.length) {
    const { done, total, notReady } = sendProgress(job);
    const parts: string[] = [];
    if (total) parts.push(`${done} of ${total} ${total === 1 ? "patient" : "patients"}`);
    if (notReady) parts.push(`${notReady} not ready`);
    return parts.join(", ");
  }
  const ready = patients.filter((p) => p.ready);
  const notReady = patients.length - ready.length;
  const unchanged = ready.filter(patientUnchanged).length;
  const sent = ready.length - unchanged;
  const failed = ready.filter((p) => p.items.some((i) => i.outcome === "refused" || i.outcome === "failed")).length;
  const parts: string[] = [];
  if (sent) parts.push(`${sent} sent`);
  if (failed) parts.push(`${failed} with failures`);
  if (unchanged) parts.push(`${unchanged} unchanged`);
  if (notReady) parts.push(`${notReady} not ready`);
  return parts.join(", ");
}

// ── Not sent to OpenEMR (support.ts) ──

export interface NotSentRow {
  key: string;
  record: string;
  why: string;
}

/** Plain text: no Markdown code spans, no plan references like "(O5)" or "(O8, D9)". */
export function plainSupportText(text: string): string {
  return text
    .replace(/\s*\(`[^`]*`\)/g, "")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\s*\((?:[A-Z]\d+(?:,\s*)?)+\)/g, "")
    .replace(/\s+([.,;:])/g, "$1")
    .trim();
}

/** What is never or not yet sent to OpenEMR, with the reason. */
export function notSentRows(): NotSentRow[] {
  return SUPPORT.flatMap((r) => {
    const s = r.sendToOpenEmr;
    if (s.status === "no" || s.status === "never") {
      return [{ key: r.key, record: plainSupportText(r.record), why: plainSupportText(r.reason ?? "Not sent.") }];
    }
    if (s.status === "later") {
      return [{ key: r.key, record: plainSupportText(r.record), why: "Planned for a later version." }];
    }
    return [];
  });
}

// ── Trusted server certificate (Q35) ──

const DAY_MS = 86_400_000;

/**
 * The status warning for a trusted server certificate that expires within
 * PIN_EXPIRY_WARNING_DAYS days, or has expired (Firstline refuses it then); null otherwise.
 */
export function pinExpiryWarning(expiresAt: string | null | undefined, now: Date = new Date()): string | null {
  if (!expiresAt) return null;
  const at = new Date(expiresAt);
  if (Number.isNaN(at.getTime())) return null;
  const left = at.getTime() - now.getTime();
  const day = at.toISOString().slice(0, 10);
  if (left <= 0) {
    return `The trusted server certificate expired on ${day}, so Firstline no longer connects. Renew it on the OpenEMR server, then check it again here.`;
  }
  if (left > PIN_EXPIRY_WARNING_DAYS * DAY_MS) return null;
  const days = Math.ceil(left / DAY_MS);
  return `The trusted server certificate expires on ${day} (in ${days} ${days === 1 ? "day" : "days"}). Renew it on the OpenEMR server before then, and check it again here.`;
}

/** A fingerprint in two lines of 16 pairs, easier to compare by eye. */
export function fingerprintLines(fp: string): string[] {
  const parts = fp.split(":");
  return parts.length > 16 ? [parts.slice(0, 16).join(":"), parts.slice(16).join(":")] : [fp];
}

/** The rows the admin compares before trusting a certificate. */
export function certificateFactRows(facts: CertificateCheckResponse): Array<{ label: string; value: string }> {
  return [
    { label: "Made out to", value: facts.subject },
    { label: "Issued by", value: facts.selfSigned ? `${facts.issuer} (the server itself)` : facts.issuer },
    { label: "Valid until", value: facts.validTo.slice(0, 10) },
  ];
}

/** One line for the status: the trusted fingerprint's start and the expiry day. */
export function pinnedLine(pin: { fingerprint256: string; expiresAt: string | null }): string {
  const parts = pin.fingerprint256.split(":");
  const short = parts.length > 8 ? `${parts.slice(0, 8).join(":")}…` : pin.fingerprint256;
  return `Trusted: SHA-256 ${short}${pin.expiresAt ? ` · expires ${pin.expiresAt.slice(0, 10)}` : ""}`;
}
