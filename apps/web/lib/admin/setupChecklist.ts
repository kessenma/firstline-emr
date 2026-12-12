// apps/web/lib/admin/setupChecklist.ts
//
// The admin dashboard's setup checklist (docs/features/admin-first-class-plan.md).
// Steps the app can see are worked out from real state every time; only the
// steps it can't see (securing Coolify, testing a restore) are ticked by hand
// and stored in admin_setup_checklist.

import { and, count, eq, gte, notInArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  admins,
  adminSetupChecklist,
  backups,
  organizationProfile,
  passkeyCredentials,
  totpCredentials,
  users,
} from "@/db/schema";
import { getStaffBotSettings, isStaffBotOnline } from "@/lib/staff-bot/settings";

export const MANUAL_STEPS = ["coolify-secured", "restore-tested"] as const;
export type ManualStepKey = (typeof MANUAL_STEPS)[number];
export const HIDDEN_KEY = "checklist-hidden";

export type SetupStepId =
  | "org-name"
  | "patient-bot"
  | "staff-bot"
  | "email"
  | "two-factor"
  | "staff"
  | "backup"
  | ManualStepKey;

/** Where a step's button takes the admin. */
export type SetupStepTarget =
  | { kind: "section"; section: string }
  | { kind: "page"; href: string }
  | { kind: "docs"; href: string };

export interface SetupStep {
  id: SetupStepId;
  title: string;
  /** One line: why it matters, or what is missing. */
  detail: string;
  done: boolean;
  /** Ticked by hand rather than detected. */
  manual: boolean;
  /** For manual steps that are done. */
  doneAt?: string;
  doneByName?: string | null;
  action: string;
  target: SetupStepTarget;
}

export interface SetupChecklist {
  steps: SetupStep[];
  doneCount: number;
  total: number;
  hidden: boolean;
  /** Every step is done. */
  complete: boolean;
}

/** What the checklist is worked out from. Kept plain so it can be tested without a database. */
export interface SetupFacts {
  env: Record<string, string | undefined>;
  orgName: string | null;
  notificationsServerUp: boolean;
  staffBotOnline: boolean;
  adminHasTwoFactor: boolean;
  /** Authorized accounts that aren't admins. */
  staffCount: number;
  /** An available backup in the last 7 days. */
  recentBackup: boolean;
  manual: Partial<Record<ManualStepKey, { doneAt: Date; doneByName: string | null }>>;
  hidden: boolean;
}

const DOCS = "https://docs.firstline.care";
const has = (env: SetupFacts["env"], k: string) => !!env[k]?.trim();

export function buildChecklist(f: SetupFacts): SetupChecklist {
  const patientBotSet = has(f.env, "TELEGRAM_BOT_TOKEN") && has(f.env, "NEXT_PUBLIC_TELEGRAM_BOT_NAME");
  const manualStep = (
    id: ManualStepKey,
    title: string,
    detail: string,
    href: string,
  ): SetupStep => {
    const m = f.manual[id];
    return {
      id,
      title,
      detail,
      done: !!m,
      manual: true,
      doneAt: m?.doneAt.toISOString(),
      doneByName: m?.doneByName ?? null,
      action: "How to",
      target: { kind: "docs", href },
    };
  };

  const steps: SetupStep[] = [
    {
      id: "org-name",
      title: "Name your organization",
      detail: "Staff and patients see it in the app, in emails and in the bots.",
      done: !!f.orgName?.trim(),
      manual: false,
      action: "Open",
      target: { kind: "section", section: "organization-profile" },
    },
    {
      id: "patient-bot",
      title: "Connect the patient Telegram bot",
      detail: !patientBotSet
        ? "Patients and families message the care team through it. Add its token in Coolify."
        : f.notificationsServerUp
          ? "Patients and families can message the care team."
          : "The token is set, but the notifications server isn't answering.",
      done: patientBotSet && f.notificationsServerUp,
      manual: false,
      action: "Check",
      target: { kind: "section", section: "server-setup" },
    },
    {
      id: "staff-bot",
      title: "Turn on the staff bot",
      detail: f.staffBotOnline
        ? "Staff get their notices in Telegram."
        : has(f.env, "STAFF_BOT_TOKEN")
          ? "The token is set, but the bot hasn't reported in. Check the notifications server."
          : "On your own server, it's how staff get notices when Firstline is closed.",
      done: f.staffBotOnline,
      manual: false,
      action: "Open",
      target: { kind: "section", section: "staff-bot" },
    },
    {
      id: "email",
      title: "Set up email",
      detail: "Sign-up confirmations and password resets. Without it, an admin resets passwords by hand.",
      done: has(f.env, "RESEND_API_KEY") && has(f.env, "EMAIL_FROM_ADDRESS"),
      manual: false,
      action: "Check",
      target: { kind: "section", section: "server-setup" },
    },
    {
      id: "two-factor",
      title: "Turn on two-factor sign-in for your account",
      detail: "Admin accounts can see every record. An authenticator app or a passkey keeps yours safe.",
      done: f.adminHasTwoFactor,
      manual: false,
      action: "Set up",
      target: { kind: "page", href: "/auth/setup-2fa" },
    },
    {
      id: "staff",
      title: "Add your staff",
      detail:
        f.staffCount > 0
          ? `${f.staffCount} staff account${f.staffCount === 1 ? "" : "s"} so far.`
          : "Create accounts, or approve staff who sign up.",
      done: f.staffCount > 0,
      manual: false,
      action: "Open",
      target: { kind: "section", section: "create-user" },
    },
    {
      id: "backup",
      title: "Make a backup",
      detail: f.recentBackup ? "There's a backup from the last 7 days." : "No backup in the last 7 days.",
      done: f.recentBackup,
      manual: false,
      action: "Open",
      target: { kind: "section", section: "database-backups" },
    },
    manualStep(
      "coolify-secured",
      "Secure Coolify",
      "Give Coolify its own domain with HTTPS, then close port 8000. Coolify controls the whole server.",
      `${DOCS}/self-hosting/security-checklist/`,
    ),
    manualStep(
      "restore-tested",
      "Test a restore",
      "Restore a backup on a spare server once. A backup nobody has restored is a guess.",
      `${DOCS}/self-hosting/backups/`,
    ),
  ];

  const doneCount = steps.filter((s) => s.done).length;
  return {
    steps,
    doneCount,
    total: steps.length,
    hidden: f.hidden,
    complete: doneCount === steps.length,
  };
}

async function notificationsServerUp(): Promise<boolean> {
  const base = process.env.NOTIFICATIONS_SERVER_URL || "http://notifications-server:8080";
  try {
    const res = await fetch(`${base}/health`, { cache: "no-store", signal: AbortSignal.timeout(3000) });
    return res.ok;
  } catch {
    return false;
  }
}

/** Reads every fact for the signed-in admin. */
export async function loadSetupFacts(adminUserId: string): Promise<SetupFacts> {
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const adminIds = db.select({ id: admins.userId }).from(admins);

  const [org, staffBot, totp, passkey, staff, backup, rows, notifUp] = await Promise.all([
    db.select({ name: organizationProfile.name }).from(organizationProfile).limit(1),
    getStaffBotSettings(),
    db
      .select({ n: count() })
      .from(totpCredentials)
      .where(
        and(
          eq(totpCredentials.userId, adminUserId),
          eq(totpCredentials.isActive, true),
          eq(totpCredentials.isVerified, true),
        ),
      ),
    db
      .select({ n: count() })
      .from(passkeyCredentials)
      .where(and(eq(passkeyCredentials.userId, adminUserId), eq(passkeyCredentials.isActive, true))),
    db
      .select({ n: count() })
      .from(users)
      .where(and(eq(users.authorized, true), notInArray(users.id, adminIds))),
    db
      .select({ n: count() })
      .from(backups)
      .where(and(eq(backups.status, "available"), gte(backups.createdAt, weekAgo))),
    db
      .select({
        itemKey: adminSetupChecklist.itemKey,
        doneAt: adminSetupChecklist.doneAt,
        firstName: users.firstName,
        lastName: users.lastName,
      })
      .from(adminSetupChecklist)
      .leftJoin(users, eq(users.id, adminSetupChecklist.doneBy)),
    notificationsServerUp(),
  ]);

  const manual: SetupFacts["manual"] = {};
  let hidden = false;
  for (const r of rows) {
    if (r.itemKey === HIDDEN_KEY) hidden = true;
    else if ((MANUAL_STEPS as readonly string[]).includes(r.itemKey)) {
      const name = [r.firstName, r.lastName].filter(Boolean).join(" ") || null;
      manual[r.itemKey as ManualStepKey] = { doneAt: r.doneAt, doneByName: name };
    }
  }

  return {
    env: process.env,
    orgName: org[0]?.name ?? null,
    notificationsServerUp: notifUp,
    staffBotOnline: isStaffBotOnline(staffBot),
    adminHasTwoFactor: (totp[0]?.n ?? 0) + (passkey[0]?.n ?? 0) > 0,
    staffCount: staff[0]?.n ?? 0,
    recentBackup: (backup[0]?.n ?? 0) > 0,
    manual,
    hidden,
  };
}

export async function getSetupChecklist(adminUserId: string): Promise<SetupChecklist> {
  return buildChecklist(await loadSetupFacts(adminUserId));
}

export type ChecklistAction =
  | { action: "tick"; step: ManualStepKey }
  | { action: "untick"; step: ManualStepKey }
  | { action: "hide" }
  | { action: "show" };

export function parseChecklistAction(body: unknown): ChecklistAction | null {
  const b = body as { action?: unknown; step?: unknown } | null;
  if (!b || typeof b.action !== "string") return null;
  if (b.action === "hide" || b.action === "show") return { action: b.action };
  if ((b.action === "tick" || b.action === "untick") && typeof b.step === "string") {
    if ((MANUAL_STEPS as readonly string[]).includes(b.step)) {
      return { action: b.action, step: b.step as ManualStepKey };
    }
  }
  return null;
}

export async function applyChecklistAction(a: ChecklistAction, adminUserId: string): Promise<void> {
  const key = a.action === "hide" || a.action === "show" ? HIDDEN_KEY : a.step;
  if (a.action === "tick" || a.action === "hide") {
    await db
      .insert(adminSetupChecklist)
      .values({ itemKey: key, doneBy: adminUserId })
      .onConflictDoUpdate({
        target: adminSetupChecklist.itemKey,
        set: { doneAt: sql`now()`, doneBy: adminUserId },
      });
  } else {
    await db.delete(adminSetupChecklist).where(eq(adminSetupChecklist.itemKey, key));
  }
}
