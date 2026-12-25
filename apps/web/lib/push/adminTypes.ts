// apps/web/lib/push/adminTypes.ts
// What the admin dashboard's Push card reads and sends (app/api/admin/push-gateway). No
// imports, so the client card can use it.

export type PushDetailLevel = "minimal" | "standard" | "full";

export interface PushAdminOverview {
  /** Push through the gateway is switched on. */
  enabled: boolean;
  /** env: PUSH_GATEWAY_ENABLED=true turns it on and the switch can't turn it off. */
  enabledBy: "env" | "setting" | null;
  gatewayUrl: string;
  urlFrom: "env" | "setting" | "default";
  /** Firstline's own gateway (push.firstline.care). */
  firstlineGateway: boolean;
  /** This server's address, as registration names it. Null: NEXTAUTH_URL isn't set. */
  address: string | null;
  /** There is a key to send with. */
  registered: boolean;
  keySource: "env" | "stored" | null;
  /** First and last two characters only. */
  keyHint: string | null;
  storedKeyUnreadable: boolean;
  installId: string | null;
  registeredAt: string | null;
  lastCheck: { at: string; ok: boolean; detail: string | null } | null;
  lastProblem: { problem: string; detail: string | null; at: string } | null;
  /** The organization's push detail level (Privacy Settings): what notice text leaves. */
  detailLevel: PushDetailLevel;
}

export type PushAdminAction = "register" | "check" | "rotate";
export const PUSH_ADMIN_ACTIONS: readonly PushAdminAction[] = ["register", "check", "rotate"];

export interface PushAdminActionResult {
  ok: boolean;
  /** One line for the admin. */
  message: string;
  overview: PushAdminOverview;
}
