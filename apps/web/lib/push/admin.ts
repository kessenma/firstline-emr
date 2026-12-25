// apps/web/lib/push/admin.ts
// The admin dashboard's Push card (plan D7, "Admin experience"): its overview, the switch, and
// the Register now / Check / New key actions. The key itself never leaves this module: the card
// gets a hint (first and last two characters).
import { getOrgProfile } from "../org/profile";
import { invalidatePushGatewayConfig, pushGatewayConfig, pushGatewayEnv, PUSH_GATEWAY_DEFAULT_URL } from "./config";
import { ensureRegistered, installAddress, registerInstall, rotateKey, type RegistrationResult } from "./registration";
import { readPushSettingsRow, writePushSettings } from "./settings";
import { checkGatewayNow } from "./status";
import type { PushAdminAction, PushAdminActionResult, PushAdminOverview, PushDetailLevel } from "./adminTypes";

export function keyHint(key: string | null): string | null {
  if (!key) return null;
  return key.length > 8 ? `${key.slice(0, 2)}…${key.slice(-2)}` : "…";
}

export async function getPushAdminOverview(): Promise<PushAdminOverview> {
  const [config, row, profile] = await Promise.all([pushGatewayConfig(), readPushSettingsRow(), getOrgProfile()]);
  const env = pushGatewayEnv();
  const level = profile.pushDetailLevel as PushDetailLevel;
  return {
    enabled: config.enabled,
    enabledBy: config.enabledBy,
    gatewayUrl: config.url,
    urlFrom: env.url?.trim() ? "env" : row?.gatewayUrl?.trim() ? "setting" : "default",
    firstlineGateway: config.url === PUSH_GATEWAY_DEFAULT_URL,
    address: installAddress(),
    registered: !!config.key,
    keySource: config.keySource,
    keyHint: keyHint(config.key),
    storedKeyUnreadable: config.storedKeyUnreadable,
    installId: config.installId,
    registeredAt: row?.registeredAt?.toISOString() ?? null,
    lastCheck: row?.lastCheckAt
      ? { at: row.lastCheckAt.toISOString(), ok: !!row.lastCheckOk, detail: row.lastCheckDetail }
      : null,
    lastProblem:
      row?.lastProblem && row.lastProblemAt
        ? { problem: row.lastProblem, detail: row.lastProblemDetail, at: row.lastProblemAt.toISOString() }
        : null,
    detailLevel: level === "standard" || level === "full" ? level : "minimal",
  };
}

function registrationMessage(r: RegistrationResult | null): { ok: boolean; message: string } {
  if (!r) return { ok: true, message: "Saved." };
  return r.ok ? { ok: true, message: "Registered with the push gateway." } : { ok: false, message: r.detail };
}

/**
 * The switch. Turning it on with no key registers this server right away (the admin waits a
 * few seconds; a failure shows on the card and the switch stays on).
 */
export async function setPushEnabled(enabled: boolean, adminId: string): Promise<PushAdminActionResult> {
  await writePushSettings({ enabled, updatedBy: adminId });
  invalidatePushGatewayConfig();
  const registration = enabled ? await ensureRegistered() : null;
  if (registration?.ok) await checkGatewayNow();
  const { ok, message } = registrationMessage(registration);
  return { ok, message: enabled ? message : "Push is off.", overview: await getPushAdminOverview() };
}

export async function runPushAdminAction(action: PushAdminAction): Promise<PushAdminActionResult> {
  let ok = true;
  let message = "";
  if (action === "register") {
    const r = await registerInstall();
    ({ ok, message } = registrationMessage(r));
    if (r.ok) await checkGatewayNow();
  } else if (action === "rotate") {
    const r = await rotateKey();
    ok = r.ok;
    message = r.ok ? "New key stored. The old one no longer works." : r.detail;
    if (r.ok) await checkGatewayNow();
  } else {
    const c = await checkGatewayNow();
    ok = c.keyAccepted && c.appleKey !== false;
    message = c.detail;
  }
  return { ok, message, overview: await getPushAdminOverview() };
}
