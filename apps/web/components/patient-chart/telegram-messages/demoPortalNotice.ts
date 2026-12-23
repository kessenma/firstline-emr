// apps/web/components/patient-chart/telegram-messages/demoPortalNotice.ts
//
// Words for the demo's portal entry in the chart (DemoPortalEntry.tsx), kept apart from React so
// tests read them. Demo servers only: on a demo every Telegram send is simulated by the sender,
// so a notice that "went out" reached nobody.

/** The newest notice as GET /api/demo/portal-entry answers it (lib/demo/portalEntry.ts). */
export interface DemoNotice {
  kind: "doorbell" | "invite" | "mode_changed";
  status: "pending" | "sending" | "sent" | "skipped" | "failed";
  at: string;
  why: string | null;
}

export const DEMO_PORTAL_BUTTON = "Open this patient's portal";
export const DEMO_PORTAL_HINT =
  "Demo only: opens the portal in a new tab, signed in as this patient, so you can write back as them.";
export const DEMO_PORTAL_FAILED = "The portal could not be opened. Try again.";

const KIND_WORDS: Record<DemoNotice["kind"], string> = {
  doorbell: "Telegram notice",
  invite: "Telegram invite",
  mode_changed: "Telegram notice about the switch",
};

function clock(iso: string, timeZone?: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone });
}

/** One line about the patient's newest notice, or null when there is none. */
export function demoNoticeLine(notice: DemoNotice | null, timeZone?: string): string | null {
  if (!notice) return null;
  const what = KIND_WORDS[notice.kind] ?? "Telegram notice";
  const at = clock(notice.at, timeZone);
  switch (notice.status) {
    case "pending":
    case "sending":
      return `${what} waiting: it goes out at ${at} unless the patient reads your message in the portal first.`;
    case "sent":
      return `${what} simulated at ${at}. A demo sends nothing to Telegram.`;
    case "skipped":
      return notice.why === "read"
        ? `No ${what} needed: the patient read your message in the portal.`
        : `No ${what} sent (${notice.why ?? "not needed"}).`;
    case "failed":
      return `${what} not sent (${notice.why ?? "failed"}).`;
  }
}

/** Ask again soon while a notice waits; otherwise only when something changes. */
export function demoNoticeRecheckMs(notice: DemoNotice | null): number | null {
  return notice && (notice.status === "pending" || notice.status === "sending") ? 20_000 : null;
}
