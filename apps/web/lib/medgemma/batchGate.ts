// apps/web/lib/medgemma/batchGate.ts
//
// What runs before every batch (docs/features/medgemma, R5, D10): when the model runs on this
// server, the free memory is read; under 4 GB the batch waits for the next slot, the admin
// section says why, and the admins are told once a day in the app.
import { noticeLink } from "@firstline/shared/notifications";
import { errorSummary } from "@/lib/errorSummary";
import { decideOnMemory, readFreeMemoryBytes, type MemoryDecision } from "./memory";
import type { MedGemmaSettings } from "./settings";

export interface GateDeps {
  freeBytes: () => Promise<number | null>;
  write: (fields: Record<string, unknown>) => Promise<void>;
  notifyAdmins: (message: string) => Promise<void>;
}

async function notifyAdmins(message: string): Promise<void> {
  // Loaded lazily, as other background senders do (NotificationService pulls in lib/delivery).
  const { notificationService } = await import("@/lib/NotificationService");
  await notificationService.sendToAdmins({
    type: "system_notification",
    title: "MedGemma waited",
    subject: "MedGemma waited",
    message,
    redirectTo: noticeLink("admin.medgemma_waited"),
    external: false,
  });
}

export async function defaultGateDeps(): Promise<GateDeps> {
  const { writeRunnerFields } = await import("./settings");
  return { freeBytes: () => readFreeMemoryBytes(), write: (f) => writeRunnerFields(f), notifyAdmins };
}

/** The day as YYYY-MM-DD in UTC: admins are told at most once on it. */
const dayOf = (d: Date) => d.toISOString().slice(0, 10);

/**
 * May the batch start? On "own machine" always. On "this server" only with 4 GB free;
 * otherwise the batch is put off to the next slot (written here) and the admins are told,
 * once a day.
 */
export async function gateBeforeBatch(
  s: Pick<MedGemmaSettings, "runsOn" | "scheduleHours" | "waitedNoticeOn">,
  now: Date,
  deps: GateDeps,
): Promise<MemoryDecision> {
  if (s.runsOn !== "this_server") return { run: true, freeGb: null };
  const decision = decideOnMemory(await deps.freeBytes());
  if (decision.run) return decision;
  const today = dayOf(now);
  await deps.write({
    nextRunAt: new Date(now.getTime() + s.scheduleHours * 3_600_000),
    runRequestedAt: null,
    lastPostponedAt: now,
    lastPostponedDetail: decision.detail.slice(0, 200),
    ...(s.waitedNoticeOn === today ? {} : { waitedNoticeOn: today }),
  });
  if (s.waitedNoticeOn !== today) {
    try {
      await deps.notifyAdmins(`${decision.detail}.`);
    } catch (error) {
      console.error("[medgemma] could not tell the admins a batch waited:", errorSummary(error));
    }
  }
  return decision;
}
