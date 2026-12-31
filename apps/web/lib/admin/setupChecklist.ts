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
import { telegramBotsUp } from "@/lib/telegramBots";
import { pushChecklistFacts } from "@/lib/push/checklist";
import {
  isManualStep,
  type ChecklistAction,
  type ManualStepKey,
  type SetupChecklist,
  type SetupStep,
} from "@firstline/shared/admin";
import { coolifyLinks } from "@firstline/shared/server-config";
import {
  MODULE_PRESET_QUESTION,
  isModulePresetKey,
  modulePreset,
  type ModulePresetKey,
} from "@firstline/shared/modules";

export type { ChecklistAction, ManualStepKey, SetupChecklist, SetupStep } from "@firstline/shared/admin";
export { MANUAL_STEPS } from "@firstline/shared/admin";

export const HIDDEN_KEY = "checklist-hidden";
/** Set by "show again" so a finished checklist can be brought back. */
export const SHOWN_KEY = "checklist-shown";

/** What the checklist is worked out from. Kept plain so it can be tested without a database. */
export interface SetupFacts {
  env: Record<string, string | undefined>;
  orgName: string | null;
  /**
   * The module preset an admin applied (docs/features/org-modules/README.md, D18); null while
   * none was chosen (the organization works as Surgical missions). Missing in older callers: null.
   */
  modulePreset?: ModulePresetKey | null;
  telegramBotsUp: boolean;
  staffBotOnline: boolean;
  /** iPhone push through the push gateway (lib/push): switched on, a key, the last check. */
  push?: { enabled: boolean; registered: boolean; checkOk: boolean };
  adminHasTwoFactor: boolean;
  /** Authorized accounts that aren't admins. */
  staffCount: number;
  /** An available backup in the last 7 days. */
  recentBackup: boolean;
  manual: Partial<Record<ManualStepKey, { doneAt: Date; doneByName: string | null }>>;
  hidden: boolean;
  /** An admin chose "show again". */
  shown?: boolean;
}

const DOCS = "https://docs.firstline.care";
const has = (env: SetupFacts["env"], k: string) => !!env[k]?.trim();

export function buildChecklist(f: SetupFacts): SetupChecklist {
  const patientBotSet = has(f.env, "TELEGRAM_BOT_TOKEN") && has(f.env, "NEXT_PUBLIC_TELEGRAM_BOT_NAME");
  const coolifyHttps = coolifyLinks(f.env)?.https ?? false;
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
    // Organization modules (D18): one question that fills the module switches, the specialty
    // fields in use and the work style. It also answers the programs plan's "How does your
    // organisation work?" (PRG8), so that plan adds no step of its own.
    {
      id: "modules",
      title: MODULE_PRESET_QUESTION,
      detail: f.modulePreset
        ? `${modulePreset(f.modulePreset)?.title ?? f.modulePreset}. Change it, or any switch, under Modules.`
        : "Surgical missions, Telehealth or Both. It decides which parts of the app staff see; nothing is deleted.",
      done: !!f.modulePreset,
      manual: false,
      action: "Choose",
      target: { kind: "section", section: "modules" },
    },
    {
      id: "patient-bot",
      title: "Connect the patient Telegram bot",
      detail: !patientBotSet
        ? "Patients and families message the care team through it. Add its token in Coolify."
        : f.telegramBotsUp
          ? "Patients and families can message the care team."
          : "The token is set, but the telegram-bots container isn't answering.",
      done: patientBotSet && f.telegramBotsUp,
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
          ? "The token is set, but the bot hasn't reported in. Check the telegram-bots container."
          : "On your own server, it's how staff get notices when Firstline is closed.",
      done: f.staffBotOnline,
      manual: false,
      action: "Open",
      target: { kind: "section", section: "staff-bot" },
    },
    // Apart from the staff bot (plan D7b): the two are separate ways to reach staff.
    {
      id: "push",
      title: "Turn on iPhone push",
      detail: !f.push?.enabled
        ? "Optional: staff iPhones get notices through Firstline's push gateway. Off until you turn it on."
        : !f.push.registered
          ? "On, but this server isn't registered with the push gateway yet."
          : f.push.checkOk
            ? "Staff iPhones get notices through the push gateway."
            : "Registered, but the last check with the push gateway didn't pass.",
      done: !!f.push?.enabled && f.push.registered && f.push.checkOk,
      manual: false,
      action: "Open",
      target: { kind: "section", section: "notifications" },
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
      coolifyHttps
        ? "Coolify has an HTTPS address. Close port 8000 in your firewall, then mark this done."
        : "Give Coolify its own domain with HTTPS, then close port 8000. Coolify controls the whole server.",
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
  const complete = doneCount === steps.length;
  return {
    steps,
    doneCount,
    total: steps.length,
    hidden: f.hidden,
    complete,
    visible: !f.hidden && (!complete || !!f.shown),
  };
}

/** Reads every fact for the signed-in admin. */
export async function loadSetupFacts(adminUserId: string): Promise<SetupFacts> {
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const adminIds = db.select({ id: admins.userId }).from(admins);

  const [org, staffBot, totp, passkey, staff, backup, rows, botsUp, push] = await Promise.all([
    db
      .select({ name: organizationProfile.name, modulePreset: organizationProfile.modulePreset })
      .from(organizationProfile)
      .limit(1),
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
    telegramBotsUp(3000),
    pushChecklistFacts(),
  ]);

  const manual: SetupFacts["manual"] = {};
  let hidden = false;
  let shown = false;
  for (const r of rows) {
    if (r.itemKey === HIDDEN_KEY) hidden = true;
    else if (r.itemKey === SHOWN_KEY) shown = true;
    else if (isManualStep(r.itemKey)) {
      const name = [r.firstName, r.lastName].filter(Boolean).join(" ") || null;
      manual[r.itemKey] = { doneAt: r.doneAt, doneByName: name };
    }
  }

  return {
    env: process.env,
    orgName: org[0]?.name ?? null,
    modulePreset: isModulePresetKey(org[0]?.modulePreset) ? org[0]!.modulePreset : null,
    telegramBotsUp: botsUp,
    staffBotOnline: isStaffBotOnline(staffBot),
    push,
    adminHasTwoFactor: (totp[0]?.n ?? 0) + (passkey[0]?.n ?? 0) > 0,
    staffCount: staff[0]?.n ?? 0,
    recentBackup: (backup[0]?.n ?? 0) > 0,
    manual,
    hidden,
    shown,
  };
}

export async function getSetupChecklist(adminUserId: string): Promise<SetupChecklist> {
  return buildChecklist(await loadSetupFacts(adminUserId));
}

export function parseChecklistAction(body: unknown): ChecklistAction | null {
  const b = body as { action?: unknown; step?: unknown } | null;
  if (!b || typeof b.action !== "string") return null;
  if (b.action === "hide" || b.action === "show") return { action: b.action };
  if ((b.action === "tick" || b.action === "untick") && typeof b.step === "string") {
    if (isManualStep(b.step)) return { action: b.action, step: b.step };
  }
  return null;
}

async function setKey(key: string, adminUserId: string) {
  await db
    .insert(adminSetupChecklist)
    .values({ itemKey: key, doneBy: adminUserId })
    .onConflictDoUpdate({
      target: adminSetupChecklist.itemKey,
      set: { doneAt: sql`now()`, doneBy: adminUserId },
    });
}

async function clearKey(key: string) {
  await db.delete(adminSetupChecklist).where(eq(adminSetupChecklist.itemKey, key));
}

export async function applyChecklistAction(a: ChecklistAction, adminUserId: string): Promise<void> {
  switch (a.action) {
    case "tick":
      return setKey(a.step, adminUserId);
    case "untick":
      return clearKey(a.step);
    case "hide":
      await clearKey(SHOWN_KEY);
      return setKey(HIDDEN_KEY, adminUserId);
    case "show":
      await clearKey(HIDDEN_KEY);
      return setKey(SHOWN_KEY, adminUserId);
  }
}
