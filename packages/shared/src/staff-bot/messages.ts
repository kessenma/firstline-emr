// packages/shared/src/staff-bot/messages.ts
// Everything the staff Telegram bot says. Kept short, and free of a product
// name: the organization name is passed in (it comes from the organization
// settings), so these work for any deployment.
//
// Keyed functions rather than strings so they can be translated later.

export interface StaffBotTextContext {
  /** The organization's display name, if set. */
  org?: string | null;
}

const from = (ctx?: StaffBotTextContext) => (ctx?.org ? ` from ${ctx.org}` : "");

export const staffBotText = {
  // Replies while linking (sent by the bot in answer to /start or a code)
  claimed: () =>
    "Almost done. Go back to the app and confirm that this is your Telegram account.",
  expired: () =>
    "This link has expired or was already used. Open your profile in the app to get a new one.",
  badCode: () =>
    "That code didn't work. Codes last 10 minutes; get a new one from your profile in the app.",
  linkedElsewhere: () =>
    "This Telegram account is already connected to another account. Disconnect it there first.",
  notAvailable: () => "Telegram notices aren't switched on right now. Ask your admin.",

  // Messages about the link (sent through the outbox)
  welcome: (ctx?: StaffBotTextContext) =>
    `Connected. You'll get short notices${from(ctx)} here when something needs you.\n\n` +
    "To set up the iPhone app, send /app.\n\n" +
    "This bot never asks for passwords or codes. To stop, send /stop or disconnect it in your profile.",
  rejected: () => "Not connected: the request was cancelled in the app.",
  disconnected: () =>
    "Disconnected. You won't get notices here anymore. You can reconnect from your profile in the app.",
  notLinked: () => "This Telegram account isn't connected.",
  /** Answer to /app from a connected account. */
  appSetup: (ctx?: StaffBotTextContext) =>
    `Open this on your phone to install the app and connect it${ctx?.org ? ` to ${ctx.org}` : ""}.`,
  appSetupButton: () => "Set up the app",
  test: (ctx?: StaffBotTextContext) =>
    `Test notice${from(ctx)}. Real notices will arrive here like this.`,
} as const;

/** How long a link token and its code stay valid. */
export const STAFF_BOT_LINK_TTL_MINUTES = 10;

/** Link statuses, as stored in staff_bot_links.status. */
export type StaffBotLinkStatus = "active" | "paused" | "blocked" | "needs_relink";

export type StaffBotMode = "bot_only" | "push_first" | "both";
export type StaffBotDetailLevel = "minimal" | "standard" | "full";
export type StaffBotQuietHoursBehavior = "drop" | "silent";

/** GET /api/staff-bot/me */
export interface StaffBotMe {
  /** The bot is switched on and the notifications server is running it. */
  available: boolean;
  botUsername: string | null;
  link: {
    status: StaffBotLinkStatus;
    telegramUsername: string | null;
    telegramFirstName: string | null;
    confirmedAt: string;
    lastError: string | null;
  } | null;
  /** A link started in the app and not yet confirmed. */
  pending: {
    tokenId: string;
    expiresAt: string;
    /** Set once the user pressed Start in Telegram. */
    claimedBy: { telegramUsername: string | null; telegramFirstName: string | null } | null;
  } | null;
}

/** POST /api/staff-bot/link-token */
export interface StaffBotLinkTokenResponse {
  tokenId: string;
  deepLink: string;
  code: string;
  expiresAt: string;
}
