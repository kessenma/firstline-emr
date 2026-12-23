import { NextRequest, NextResponse } from "next/server";
import { and, inArray } from "drizzle-orm";
import { db } from "@/db";
import { patients } from "@/db/schema";
import { verifySessionFromRequest } from "@/lib/dal";
import { demoSpaceFilter } from "@/lib/demo/spaceFilter";
import { getBatchUnreadCounts } from "@/lib/telegram-db-helpers";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_IDS = 500;

/**
 * Unread message counts for many patient chats at once.
 *
 * Body `{ patientIds }` (the dashboard: the patient list carries no Telegram
 * chat ids) answers patientId -> count; body `{ chatIds }` answers
 * chatId -> count. Unknown ids count 0.
 */
export async function POST(request: NextRequest) {
  try {
    const session = await verifySessionFromRequest(request);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const { chatIds, patientIds } = (body ?? {}) as { chatIds?: unknown; patientIds?: unknown };

    if (Array.isArray(patientIds)) {
      const ids = [...new Set(patientIds.filter((id): id is string => typeof id === "string" && UUID.test(id)))]
        .slice(0, MAX_IDS);
      if (ids.length === 0) return NextResponse.json({}, { status: 200 });
      const rows = await db
        .select({ id: patients.id, chatId: patients.telegramChatId })
        .from(patients)
        .where(and(inArray(patients.id, ids), demoSpaceFilter(patients.demoSpace, session)));
      const chatOf = new Map(rows.filter((r) => r.chatId).map((r) => [r.id, r.chatId as string]));
      const counts = await getBatchUnreadCounts([...chatOf.values()]);
      const byPatient: Record<string, number> = {};
      for (const id of ids) {
        const chatId = chatOf.get(id);
        byPatient[id] = chatId ? counts[chatId] ?? 0 : 0;
      }
      return NextResponse.json(byPatient, { status: 200 });
    }

    if (!Array.isArray(chatIds)) {
      return NextResponse.json(
        { error: "patientIds or chatIds must be an array" },
        { status: 400 },
      );
    }
    const ids = [...new Set(chatIds.filter((id): id is string => typeof id === "string"))].slice(
      0,
      MAX_IDS,
    );
    if (ids.length === 0) return NextResponse.json({}, { status: 200 });
    return NextResponse.json(await getBatchUnreadCounts(ids), { status: 200 });
  } catch (error: any) {
    console.error("[Batch] Error in batch unread messages fetch:", error.message);
    return NextResponse.json(
      { error: "Failed to fetch batch unread messages" },
      { status: 500 },
    );
  }
}
