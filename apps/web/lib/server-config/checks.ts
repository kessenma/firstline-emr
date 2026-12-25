// apps/web/lib/server-config/checks.ts
// Live checks for the admin Server setup section: can the app reach its
// database, its storage bucket and the notifications server, and does its
// configured address match the one the admin is using, and are the sync and
// call addresses it hands out encrypted.
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { validateS3Config } from "@/utils/s3-config";
import { storageService } from "@/lib/storage";
import { totpKeyFormat } from "@/lib/totp";
import { demoEnvOn, isDemo } from "@/lib/demo/config";
import { demoSwitchCheck } from "@/lib/demo/switchCheck";
import { plainAddressMessage, plainServiceSettings } from "@/lib/org/serviceAddress";
import { fetchBotsServerHealth } from "@/lib/push/status";
import { pushChecklistFacts } from "@/lib/push/checklist";

export interface ServerCheck {
  id: "database" | "storage" | "notifications" | "push" | "address" | "totp" | "service-addresses" | "demo";
  label: string;
  /** null: not applicable / not configured. */
  ok: boolean | null;
  detail: string;
}

const TIMEOUT_MS = 4000;

function withTimeout<T>(p: Promise<T>, ms = TIMEOUT_MS): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error("timed out")), ms)),
  ]);
}

async function checkDatabase(): Promise<ServerCheck> {
  try {
    await withTimeout(db.execute(sql`select 1`));
    return { id: "database", label: "Database", ok: true, detail: "Connected." };
  } catch {
    return { id: "database", label: "Database", ok: false, detail: "Can't reach the database." };
  }
}

async function checkStorage(): Promise<ServerCheck> {
  const config = validateS3Config();
  if (!config) {
    return { id: "storage", label: "File storage", ok: false, detail: "Storage settings are missing." };
  }
  try {
    await withTimeout(storageService.checkBucket());
    return { id: "storage", label: "File storage", ok: true, detail: `Bucket "${config.bucket}" is reachable.` };
  } catch (e) {
    const name = (e as { name?: string })?.name;
    const detail =
      name === "NotFound" || name === "NoSuchBucket"
        ? `Bucket "${config.bucket}" doesn't exist.`
        : name === "Forbidden" || name === "AccessDenied"
          ? "Storage refused the access key."
          : "Can't reach the storage service.";
    return { id: "storage", label: "File storage", ok: false, detail };
  }
}

async function checkNotifications(): Promise<ServerCheck> {
  try {
    const res = await withTimeout(fetchBotsServerHealth({ cache: "no-store" }));
    return res.ok
      ? { id: "notifications", label: "Notifications server", ok: true, detail: "Running." }
      : { id: "notifications", label: "Notifications server", ok: false, detail: `Answered ${res.status}.` };
  } catch {
    return {
      id: "notifications",
      label: "Notifications server",
      ok: null,
      detail: "Not reachable. Telegram bots need it; the web app works without it.",
    };
  }
}

/** iPhone push through the push gateway, apart from the notifications server (bots). */
export async function checkPush(): Promise<ServerCheck> {
  const label = "iPhone push";
  const f = await pushChecklistFacts();
  if (!f.enabled) {
    return { id: "push", label, ok: null, detail: "Off. Turn it on in Notifications → iPhone Push." };
  }
  if (!f.registered) {
    return { id: "push", label, ok: false, detail: "On, but this server isn't registered with the push gateway." };
  }
  return f.checkOk
    ? { id: "push", label, ok: true, detail: "Registered; the last check with the push gateway passed." }
    : { id: "push", label, ok: false, detail: "Registered, but the last check with the push gateway didn't pass." };
}

function checkAddress(requestHost: string | null): ServerCheck {
  const configured = process.env.NEXTAUTH_URL;
  if (!configured) {
    return { id: "address", label: "Public address", ok: false, detail: "NEXTAUTH_URL isn't set: sign-in links break." };
  }
  let host = "";
  try {
    host = new URL(configured).host;
  } catch {
    return { id: "address", label: "Public address", ok: false, detail: "NEXTAUTH_URL isn't a valid address." };
  }
  if (requestHost && requestHost !== host) {
    return {
      id: "address",
      label: "Public address",
      ok: false,
      detail: `You're on ${requestHost}, but the server thinks its address is ${host}. Links in emails and QR codes use ${host}.`,
    };
  }
  return { id: "address", label: "Public address", ok: true, detail: configured };
}

function checkTotp(): ServerCheck {
  const f = totpKeyFormat(process.env.TOTP_ENCRYPTION_KEY);
  const detail = {
    hex: "Set (64 hex characters).",
    derived: "Set (a generated key).",
    missing: "Not set: two-factor setup fails.",
    "too-short": "Too short: use 32 characters or more.",
  }[f];
  return { id: "totp", label: "Two-factor key", ok: f === "hex" || f === "derived", detail };
}

/**
 * Sync and call addresses (lib/org/serviceAddress.ts): a production server refuses plain
 * http:// and ws:// ones; development mode passes them and says so.
 */
export function checkServiceAddresses(env?: Record<string, string | undefined>): ServerCheck {
  const label = "Sync and call addresses";
  const plain = plainServiceSettings(env);
  if (plain.length === 0) {
    return { id: "service-addresses", label, ok: true, detail: "Encrypted, or not set." };
  }
  if (plain.some((s) => s.refused)) {
    return {
      id: "service-addresses",
      label,
      ok: false,
      detail: plain.map((s) => plainAddressMessage(s.name)).join(" "),
    };
  }
  return {
    id: "service-addresses",
    label,
    ok: null,
    detail:
      `${plain.map((s) => s.name).join(" and ")} start${plain.length === 1 ? "s" : ""} with http:// or ws://. ` +
      "Accepted in development mode; a production server refuses it.",
  };
}

export async function runServerChecks(requestHost: string | null): Promise<ServerCheck[]> {
  const [database, storage, notifications, push] = await Promise.all([
    checkDatabase(),
    checkStorage(),
    checkNotifications(),
    checkPush(),
  ]);
  const checks = [
    database,
    storage,
    notifications,
    push,
    checkAddress(requestHost),
    checkTotp(),
    checkServiceAddresses(),
  ];
  // DEMO_MODE set on a server that is not a demo: say so (lib/demo/switchCheck.ts).
  if (!demoEnvOn()) return checks;
  const demo = demoSwitchCheck(true, await isDemo());
  return demo ? [...checks, demo] : checks;
}
