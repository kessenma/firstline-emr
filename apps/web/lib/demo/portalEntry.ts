// apps/web/lib/demo/portalEntry.ts
//
// The demo's "Open this patient's portal" (docs/features/patient-portal/phases/10-demo.md, D25).
// On a demo there is no real Telegram chat to sign in through, so a visitor who can open a
// patient's chart may open that patient's portal from the chart instead, in a second tab, and
// write as the patient. Nothing here exists outside a demo: both answers are 404 unless isDemo().
//
//   POST {patientId}   a portal session for that patient (device "Demo"), set as the portal
//                      cookie of this browser: 200 {ok: true, url}
//   GET ?patientId=    the patient's newest Telegram notice as the demo recorded it (a demo sends
//                      nothing; the sender answers in its place): 200 {notice}
//
// Both need a staff session and the chart rule (a chart the caller can't open answers 404, like a
// missing patient), so a visitor reaches only the patients of their own space
// (lib/demo/spaces.ts), and a patient who doesn't use the portal answers 404 too. The entry is
// keyed by the patient id alone: any patient of the visitor's space works, a seeded copy or one
// the visitor made (an intake form, a later demo bot).
//
// The route files only pass requests on (app/api/demo/portal-entry/route.ts); the logic is here
// so tests can import it.

import type { UserSession } from "@/lib/dal";
import type { NoticeKind, NoticeStatus } from "@firstline/shared/patient-portal";

/** The device label of a session made here; the staff chart and the patient's "Me" show it. */
export const DEMO_DEVICE_LABEL = "Demo";

/** Where the browser goes after the entry: the portal's home. */
export const PORTAL_HOME = "/portal";

/** The patient's newest notice, as GET answers it. */
export interface DemoNoticeView {
  kind: NoticeKind;
  status: NoticeStatus;
  /** When it went out ("sent"), else when it is due (pending) or was made. ISO. */
  at: string;
  /** Why it was skipped or failed (rules.ts SkipReason, an error code); null otherwise. */
  why: string | null;
}

export interface PortalEntryDeps {
  isDemo: () => Promise<boolean>;
  /** The caller's staff session (cookie or Bearer), or null. */
  session: () => Promise<UserSession | null>;
  /** The chart rule: may this session open this patient's chart? */
  mayOpenChart: (session: UserSession, patientId: string) => Promise<boolean>;
  /** The patient's Telegram chat when they may use the portal now, else null. */
  portalChatOf: (patientId: string) => Promise<string | null>;
  startSession: (input: { patientId: string; chatId: string; deviceLabel: string }) => Promise<{
    token: string;
    maxHours: number;
  }>;
  newestNotice: (patientId: string) => Promise<{
    kind: NoticeKind;
    status: NoticeStatus;
    dueAt: Date;
    sentAt: Date | null;
    createdAt: Date;
    errorCode: string | null;
  } | null>;
  /** Hands the due notices to the sender (the notice timer's tick). */
  sendDueNotices: () => Promise<void>;
  now: () => Date;
}

export type PortalEntryOutcome =
  | { status: 404 }
  | { status: 400 | 401; body: { error: string } }
  | { status: 200; body: { ok: true; url: string }; cookie: { token: string; maxAgeSeconds: number } };

export type NoticeOutcome =
  | { status: 404 }
  | { status: 400 | 401; body: { error: string } }
  | { status: 200; body: { notice: DemoNoticeView | null } };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The patient id of a POST body, or null when the body isn't `{patientId: <uuid>}`. */
export function patientIdFromBody(bodyText: string): string | null {
  let body: unknown;
  try {
    body = JSON.parse(bodyText);
  } catch {
    return null;
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const keys = Object.keys(body);
  const value = (body as Record<string, unknown>).patientId;
  if (keys.length !== 1 || typeof value !== "string" || !UUID.test(value)) return null;
  return value.toLowerCase();
}

function patientIdFromParam(value: string | null): string | null {
  return typeof value === "string" && UUID.test(value) ? value.toLowerCase() : null;
}

const BAD_REQUEST = { status: 400 as const, body: { error: "Send the patient's id" } };
const SIGNED_OUT = { status: 401 as const, body: { error: "Unauthorized" } };

async function deps(overrides: Partial<PortalEntryDeps>, request: Request | null): Promise<PortalEntryDeps> {
  if (
    overrides.isDemo && overrides.session && overrides.mayOpenChart && overrides.portalChatOf &&
    overrides.startSession && overrides.newestNotice && overrides.sendDueNotices && overrides.now
  ) {
    return overrides as PortalEntryDeps;
  }
  return { ...(await defaultDeps(request)), ...overrides };
}

/** POST: a portal session for a patient whose chart the caller may open. */
export async function enterPatientPortal(
  bodyText: string,
  overrides: Partial<PortalEntryDeps> = {},
  request: Request | null = null,
): Promise<PortalEntryOutcome> {
  const d = await deps(overrides, request);
  if (!(await d.isDemo())) return { status: 404 };
  const session = await d.session();
  if (!session) return SIGNED_OUT;
  const patientId = patientIdFromBody(bodyText);
  if (!patientId) return BAD_REQUEST;
  if (!(await d.mayOpenChart(session, patientId))) return { status: 404 };
  const chatId = await d.portalChatOf(patientId);
  if (!chatId) return { status: 404 };
  const started = await d.startSession({ patientId, chatId, deviceLabel: DEMO_DEVICE_LABEL });
  return {
    status: 200,
    body: { ok: true, url: PORTAL_HOME },
    cookie: { token: started.token, maxAgeSeconds: started.maxHours * 3600 },
  };
}

/**
 * GET: the patient's newest notice. A demo may have no notifications server knocking the notice
 * timer, so when this patient has a notice that is due, the due notices are handed to the sender
 * first; on a demo the sender contacts nobody and answers with a made-up message id.
 */
export async function patientNoticeOnDemo(
  patientIdParam: string | null,
  overrides: Partial<PortalEntryDeps> = {},
  request: Request | null = null,
): Promise<NoticeOutcome> {
  const d = await deps(overrides, request);
  if (!(await d.isDemo())) return { status: 404 };
  const session = await d.session();
  if (!session) return SIGNED_OUT;
  const patientId = patientIdFromParam(patientIdParam);
  if (!patientId) return BAD_REQUEST;
  if (!(await d.mayOpenChart(session, patientId))) return { status: 404 };
  let notice = await d.newestNotice(patientId);
  if (notice && notice.status === "pending" && notice.dueAt.getTime() <= d.now().getTime()) {
    await d.sendDueNotices();
    notice = await d.newestNotice(patientId);
  }
  return { status: 200, body: { notice: notice ? noticeView(notice) : null } };
}

/** The stored notice as the chart reads it. */
export function noticeView(n: NonNullable<Awaited<ReturnType<PortalEntryDeps["newestNotice"]>>>): DemoNoticeView {
  const at = n.status === "sent" ? (n.sentAt ?? n.createdAt) : n.status === "pending" ? n.dueAt : n.createdAt;
  return {
    kind: n.kind,
    status: n.status,
    at: at.toISOString(),
    why: n.status === "skipped" || n.status === "failed" ? (n.errorCode ?? null) : null,
  };
}

/** The real database, session and sender. Imported late, so tests that pass deps load none of it. */
async function defaultDeps(request: Request | null): Promise<PortalEntryDeps> {
  const { isDemo } = await import("./config");
  return {
    isDemo,
    session: async () => {
      if (!request) return null;
      const { verifySessionFromRequest } = await import("@/lib/dal");
      return verifySessionFromRequest(request as Parameters<typeof verifySessionFromRequest>[0]);
    },
    mayOpenChart: async (session, patientId) => {
      const { checkChartAccess } = await import("@/lib/patient/chartAccessDb");
      return (await checkChartAccess(session, patientId)).status === "allowed";
    },
    portalChatOf: async (patientId) => {
      const { currentChatOf, portalAccessFor } = await import("@/lib/portal/session/access");
      const [chat, access] = await Promise.all([currentChatOf(patientId), portalAccessFor(patientId)]);
      return chat && access.allowed ? chat : null;
    },
    startSession: async (input) => {
      const { startSession } = await import("@/lib/portal/session/sessions");
      return startSession(input);
    },
    newestNotice: async (patientId) => {
      const { getPool } = await import("@/db/connection");
      const { rows } = await getPool().query<{
        kind: NoticeKind;
        status: NoticeStatus;
        due_at: Date;
        sent_at: Date | null;
        created_at: Date;
        error_code: string | null;
      }>(
        `select kind, status, due_at, sent_at, created_at, error_code
           from portal_notices where patient_id = $1
          order by created_at desc, id desc limit 1`,
        [patientId],
      );
      const r = rows[0];
      return r
        ? { kind: r.kind, status: r.status, dueAt: r.due_at, sentAt: r.sent_at, createdAt: r.created_at, errorCode: r.error_code }
        : null;
    },
    sendDueNotices: async () => {
      const { runPortalTick } = await import("@/lib/portal/notices/tick");
      await runPortalTick();
    },
    now: () => new Date(),
  };
}
