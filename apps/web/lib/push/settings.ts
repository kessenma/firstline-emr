// apps/web/lib/push/settings.ts
// The push gateway settings stored on this install (db/schema/pushGateway.ts): the admin's
// switch, the key (sealed with TOTP_ENCRYPTION_KEY, like the stored sign-in key), the open
// registration challenge and what the admin card shows. The only reader and writer of
// push_gateway_settings.
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { pushGatewaySettings, type PushGatewaySettings } from "@/db/schema";
import { decryptSecret, encryptSecret } from "../totp";

export type { PushGatewaySettings };

/** What pushGatewayConfig() needs from the row. */
export interface StoredPushSettings {
  enabled: boolean;
  gatewayUrl: string | null;
  installId: string | null;
  /** The key, decrypted. Null when none is stored. */
  key: string | null;
  /** A key is stored but can't be read (TOTP_ENCRYPTION_KEY changed). */
  keyUnreadable: boolean;
}

const ROW = 1;

export async function readPushSettingsRow(): Promise<PushGatewaySettings | null> {
  const [row] = await db.select().from(pushGatewaySettings).where(eq(pushGatewaySettings.id, ROW)).limit(1);
  return row ?? null;
}

/** Seal a key for the row. Throws when TOTP_ENCRYPTION_KEY isn't set. */
export function sealKey(key: string): { keyEncrypted: string; keyIv: string; keyTag: string } {
  const sealed = encryptSecret(key);
  return { keyEncrypted: sealed.encrypted, keyIv: sealed.iv, keyTag: sealed.tag };
}

export function openKey(row: Pick<PushGatewaySettings, "keyEncrypted" | "keyIv" | "keyTag">): string | null {
  if (!row.keyEncrypted || !row.keyIv || !row.keyTag) return null;
  return decryptSecret(row.keyEncrypted, row.keyIv, row.keyTag);
}

export function storedFromRow(row: PushGatewaySettings | null): StoredPushSettings | null {
  if (!row) return null;
  let key: string | null = null;
  let keyUnreadable = false;
  try {
    key = openKey(row);
  } catch {
    keyUnreadable = true;
  }
  return { enabled: row.enabled, gatewayUrl: row.gatewayUrl, installId: row.installId, key, keyUnreadable };
}

export async function loadStoredPushSettings(): Promise<StoredPushSettings | null> {
  return storedFromRow(await readPushSettingsRow());
}

export type PushSettingsUpdate = Partial<
  Pick<
    PushGatewaySettings,
    | "enabled"
    | "gatewayUrl"
    | "installId"
    | "keyEncrypted"
    | "keyIv"
    | "keyTag"
    | "registeredAt"
    | "challengeToken"
    | "challengeExpiresAt"
    | "lastCheckAt"
    | "lastCheckOk"
    | "lastCheckDetail"
    | "lastProblem"
    | "lastProblemDetail"
    | "lastProblemAt"
    | "updatedBy"
  >
>;

/** Create the row if needed and change the given columns. */
export async function writePushSettings(update: PushSettingsUpdate): Promise<void> {
  const values = { ...update, updatedAt: new Date() };
  await db
    .insert(pushGatewaySettings)
    .values({ id: ROW, ...values })
    .onConflictDoUpdate({ target: pushGatewaySettings.id, set: values });
}

/** The open challenge's token, when it is still open. */
export async function openChallengeToken(now: Date = new Date()): Promise<string | null> {
  const [row] = await db
    .select({ token: pushGatewaySettings.challengeToken })
    .from(pushGatewaySettings)
    .where(
      sql`${pushGatewaySettings.id} = ${ROW} and ${pushGatewaySettings.challengeToken} is not null and ${pushGatewaySettings.challengeExpiresAt} > ${now}`,
    )
    .limit(1);
  return row?.token ?? null;
}
