// packages/shared/src/staff-bot/admin.ts
// Admin dashboard API for the staff bot (GET/PATCH /api/admin/staff-bot,
// GET /api/admin/staff-bot/deliveries, POST /api/admin/staff-bot/actions).
import type { StaffBotDetailLevel, StaffBotMode, StaffBotQuietHoursBehavior } from "./messages";

export interface StaffBotAdminOverview {
  settings: {
    enabled: boolean;
    /** As stored; null means "never chosen" and the default applies. */
    mode: StaffBotMode | null;
    effectiveMode: StaffBotMode;
    detailLevel: StaffBotDetailLevel;
    quietHoursBehavior: StaffBotQuietHoursBehavior;
    callsEnabled: boolean;
    deleteOnRead: boolean;
    /** Staff may approve sign-ins in Telegram (organization sign-in plan, D7). */
    signInApproval: boolean;
    orgDisplayName: string | null;
  };
  bot: {
    configured: boolean;
    online: boolean;
    username: string | null;
    tokenHint: string | null;
    heartbeatAt: string | null;
    lastError: string | null;
    lastErrorAt: string | null;
    /**
     * Apple push works through the push gateway (apnsAvailable in apps/web/lib/push/status.ts).
     * The name stays for the iPhone app, which reads it; it no longer comes from the
     * staff_bot_settings.apns_configured column.
     */
    apnsConfigured: boolean;
  };
  stats: { queued: number; sent24h: number; failed24h: number; dropped24h: number };
  coverage: {
    total: number;
    push: number;
    telegram: number;
    both: number;
    neither: number;
    people: StaffBotCoverageRow[];
  };
}

export interface StaffBotCoverageRow {
  userId: string;
  name: string;
  email: string;
  accountType: string;
  hasPush: boolean;
  telegram: {
    status: string;
    username: string | null;
    firstName: string | null;
    lastDeliveryAt: string | null;
    lastError: string | null;
  } | null;
}

export interface StaffBotSettingsUpdate {
  enabled?: boolean;
  mode?: StaffBotMode;
  detailLevel?: StaffBotDetailLevel;
  quietHoursBehavior?: StaffBotQuietHoursBehavior;
  callsEnabled?: boolean;
  deleteOnRead?: boolean;
  signInApproval?: boolean;
  orgDisplayName?: string | null;
}

export interface DeliveryLogRow {
  id: string;
  userId: string;
  name: string;
  kind: string;
  status: string;
  dropReason: string | null;
  lastError: string | null;
  attempts: number;
  priority: number;
  createdAt: string;
  sentAt: string | null;
}

export type StaffBotAdminAction = "test" | "disconnect" | "remind";
