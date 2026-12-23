// Docs: https://docs.firstline.care/clinicians/video-calls/
// apps/web/lib/video-call-access.ts
//
// Staff routes that act on one video call (notes, audio, ending it, the photo
// capture token, consult audio upload, the photo consent state) apply the
// chart rule to the call's patient: whoever may open that chart may act on
// its calls, and so may whoever started the call. Anyone else gets the same
// 404 as for a call that doesn't exist.

import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { videoCallSessions } from "@/db/schema";
import type { UserSession } from "@/lib/dal";
import { checkChartAccess } from "@/lib/patient/chartAccessDb";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const CALL_NOT_FOUND = "Call not found";

/** 404 unless the session may act on this call, else null. */
export async function denyUnlessCallAccess(
  session: UserSession,
  sessionId: unknown,
): Promise<NextResponse | null> {
  const notFound = NextResponse.json({ error: CALL_NOT_FOUND }, { status: 404 });
  if (typeof sessionId !== "string" || !UUID.test(sessionId)) return notFound;
  const [call] = await db
    .select({ patientId: videoCallSessions.patientId, startedById: videoCallSessions.startedById })
    .from(videoCallSessions)
    .where(eq(videoCallSessions.id, sessionId))
    .limit(1);
  if (!call) return notFound;
  if (call.startedById && call.startedById === session.userId) return null;
  const chart = await checkChartAccess(session, call.patientId);
  return chart.status === "allowed" ? null : notFound;
}
