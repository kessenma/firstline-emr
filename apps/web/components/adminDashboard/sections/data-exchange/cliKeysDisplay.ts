// apps/web/components/adminDashboard/sections/data-exchange/cliKeysDisplay.ts
// Words for the Command-line keys panel (OpenEMR plan, Phase 8 → Admin screen, CD15, CD18). Pure,
// so the panel's text is unit tested: the state badge (with "Expires in 3 days" in a key's last
// week), the expiry and last-used lines, the scopes, and the new-key form's draft and checks.

import {
  CLI_SCOPES,
  DEFAULT_KEY_EXPIRY_DAYS,
  DEFAULT_NEW_KEY_SCOPES,
  EXPIRY_WARNING_WINDOW_MS,
  KEY_EXPIRY_DAYS,
  daysLeft,
  type CliKeyView,
  type CliScope,
  type CreateCliKeyRequest,
} from "@firstline/shared/cli";
import type { JobStatusView } from "./jobDisplay";

/** The docs page the pairing code links to: making and pairing keys (P8-G). */
export const CLI_DOCS_URL = "https://docs.firstline.care/command-line/keys/";

export const SCOPE_LABELS: Record<CliScope, { label: string; hint: string; caution?: string }> = {
  export: { label: "Export", hint: "Export all charts or one chart as FHIR files" },
  import: { label: "Import", hint: "Import FHIR files, with the same preview and undo as here" },
  openemr: {
    label: "OpenEMR",
    hint: "Connect, pull from and send to the connected OpenEMR; automatic sending, document category and disconnect",
  },
  "api-clients": {
    label: "API clients",
    hint: "Register, change and revoke systems that read records over the FHIR API",
    caution: "Registering a system decides who can read patient data. Tick only for a machine you trust with that.",
  },
  "notices:send": {
    label: "Test notices",
    hint: "Send test notices to test accounts (test servers with test accounts switched on only)",
  },
};

export function scopesText(scopes: readonly CliScope[]): string {
  const list = CLI_SCOPES.filter((s) => scopes.includes(s)).map((s) => SCOPE_LABELS[s].label);
  return list.length ? list.join(", ") : "Nothing";
}

function dateText(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString(undefined, { dateStyle: "medium" });
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/** True for an active key inside its last week (CD15). */
export function expiresSoon(v: Pick<CliKeyView, "state" | "expiresAt">, now: Date): boolean {
  return v.state === "active" && new Date(v.expiresAt).getTime() - now.getTime() <= EXPIRY_WARNING_WINDOW_MS;
}

export function keyBadge(v: Pick<CliKeyView, "state" | "expiresAt">, now: Date): JobStatusView {
  switch (v.state) {
    case "waiting_for_pairing":
      return { label: "Waiting for pairing", tone: "attention", paused: false };
    case "code_expired":
      return { label: "Code expired", tone: "muted", paused: false };
    case "expired":
      return { label: "Expired", tone: "bad", paused: false };
    case "revoked":
      return { label: "Revoked", tone: "muted", paused: false };
    default: {
      if (!expiresSoon(v, now)) return { label: "Active", tone: "good", paused: false };
      const ms = new Date(v.expiresAt).getTime() - now.getTime();
      const label = ms <= 24 * 60 * 60 * 1000 ? "Expires within 24 hours" : `Expires in ${plural(daysLeft(v.expiresAt, now), "day")}`;
      return { label, tone: "attention", paused: false };
    }
  }
}

/** The date under the row's "Expires" / "Expired" / "Revoked" label. */
export function expiryText(v: Pick<CliKeyView, "state" | "expiresAt" | "revokedAt">, now: Date): string {
  if (v.state === "revoked") return v.revokedAt ? dateText(v.revokedAt) : "—";
  if (v.state === "expired") return dateText(v.expiresAt);
  if (expiresSoon(v, now)) return `${dateText(v.expiresAt)} (in ${plural(daysLeft(v.expiresAt, now), "day")})`;
  return dateText(v.expiresAt);
}

/** "12 Mar 2027, 02:15 · from 203.0.113.9 · CLI 0.1.0", or "Never". */
export function lastUsedLine(
  v: Pick<CliKeyView, "lastUsedAt" | "lastUsedIp" | "lastCliVersion">,
  format: (iso: string) => string,
): string {
  if (!v.lastUsedAt) return "Never";
  const parts = [format(v.lastUsedAt)];
  if (v.lastUsedIp) parts.push(`from ${v.lastUsedIp}`);
  if (v.lastCliVersion) parts.push(`CLI ${v.lastCliVersion}`);
  return parts.join(" · ");
}

/** Until when a fresh code works, as a time ("until 14:32"). */
export function codeValidUntil(v: Pick<CliKeyView, "pairExpiresAt">): string | null {
  if (!v.pairExpiresAt) return null;
  const d = new Date(v.pairExpiresAt);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleTimeString(undefined, { timeStyle: "short" });
}

// ── New key form ──

export interface CliKeyDraft {
  name: string;
  scopes: CliScope[];
  days: number;
}

/** Export ticked, Import and OpenEMR unticked (Q145); 90 days (Q144). */
export function emptyCliKeyDraft(): CliKeyDraft {
  return { name: "", scopes: [...DEFAULT_NEW_KEY_SCOPES], days: DEFAULT_KEY_EXPIRY_DAYS };
}

export const KEY_NAME_MAX = 80;

export function draftToCreateRequest(d: CliKeyDraft): { ok: true; body: CreateCliKeyRequest } | { ok: false; message: string } {
  const name = d.name.replace(/\s+/g, " ").trim();
  if (!name) return { ok: false, message: "Give the key a name, such as the machine it is for." };
  if (name.length > KEY_NAME_MAX) return { ok: false, message: `A key name can be at most ${KEY_NAME_MAX} characters.` };
  const scopes = CLI_SCOPES.filter((s) => d.scopes.includes(s));
  if (!scopes.length) return { ok: false, message: "Choose at least one thing the key may do." };
  if (!(KEY_EXPIRY_DAYS as readonly number[]).includes(d.days)) return { ok: false, message: "Choose how long the key lasts." };
  return { ok: true, body: { name, scopes, expiresInDays: d.days } };
}

/** Live keys first (waiting, active), then the rest; newest first within each. */
export function sortKeys(keys: readonly CliKeyView[]): CliKeyView[] {
  const rank = (v: CliKeyView) => (v.state === "active" || v.state === "waiting_for_pairing" ? 0 : 1);
  return [...keys].sort((a, b) => rank(a) - rank(b) || b.createdAt.localeCompare(a.createdAt));
}
