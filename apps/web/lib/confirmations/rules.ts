// apps/web/lib/confirmations/rules.ts
//
// Pure rules for confirmations in the staff Telegram bot (organization
// sign-in plan, D6): the numbers offered, the button data, and what a tap
// decides. No database here, so it can be unit-tested.

import { randomInt } from "node:crypto";

export const SIGN_IN_TTL_MS = 2 * 60 * 1000;
export const SIGN_IN_RATE_LIMIT = { max: 5, windowMs: 15 * 60 * 1000 };

export type ConfirmationStatus = "pending" | "approved" | "denied" | "expired" | "cancelled" | "used";
export type DenyReason = "wrong_number" | "not_me";
export type Choice = number | "no";

/** Two-digit number shown on the sign-in screen. */
export function newMatchNumber(rand: (min: number, max: number) => number = randomInt): number {
  return rand(10, 100);
}

/** Three distinct two-digit numbers including `match`, in random order. */
export function pickChoices(
  match: number,
  rand: (min: number, max: number) => number = randomInt,
): number[] {
  const set = new Set<number>([match]);
  while (set.size < 3) set.add(rand(10, 100));
  const out = [...set];
  for (let i = out.length - 1; i > 0; i--) {
    const j = rand(0, i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Button data: "c:<id>:<choice>", well under Telegram's 64 bytes. */
export function callbackData(id: string, choice: Choice): string {
  return `c:${id}:${choice}`;
}

const DATA = /^c:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):(no|\d{2})$/;

export function parseCallbackData(data: string): { id: string; choice: Choice } | null {
  const m = DATA.exec(data);
  if (!m) return null;
  return { id: m[1], choice: m[2] === "no" ? "no" : Number(m[2]) };
}

export interface DecideInput {
  status: ConfirmationStatus;
  expiresAt: Date;
  matchNumber: number;
  choices: number[];
}

export type Decision =
  | { outcome: "approved" }
  | { outcome: "denied"; reason: DenyReason }
  | { outcome: "expired" }
  | { outcome: "closed"; status: ConfirmationStatus };

/** What tapping `choice` does to a confirmation. */
export function decide(row: DecideInput, choice: Choice, now: Date = new Date()): Decision {
  if (row.status !== "pending") return { outcome: "closed", status: row.status };
  if (now.getTime() >= row.expiresAt.getTime()) return { outcome: "expired" };
  if (choice === "no") return { outcome: "denied", reason: "not_me" };
  if (!row.choices.includes(choice)) return { outcome: "denied", reason: "wrong_number" };
  return choice === row.matchNumber
    ? { outcome: "approved" }
    : { outcome: "denied", reason: "wrong_number" };
}

export type SignInPlatform = "web" | "ios" | "android";

export function toSignInPlatform(value: unknown): SignInPlatform {
  return value === "ios" || value === "android" ? value : "web";
}

/** How the device is named in Telegram. */
export function deviceLabel(platform: SignInPlatform): string {
  if (platform === "ios") return "the iPhone app";
  if (platform === "android") return "the Android app";
  return "a web browser";
}
