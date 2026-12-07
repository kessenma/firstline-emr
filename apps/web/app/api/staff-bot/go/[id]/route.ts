// apps/web/app/api/staff-bot/go/[id]/route.ts
// For the app: what a Telegram notice's /go/<id> link points at, so the app
// can open the right screen (the web page /go/<id> does the same for browsers).
// Marks the notification read, like opening it in the bell.
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { notificationDeliveries, notifications } from "@/db/schema";
import { verifySessionFromRequest } from "@/lib/dal";
import { markNotificationAsRead } from "@/lib/notification-helpers";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export interface StaffBotGoTarget {
  /** Template key, which matches the push `type` the app routes taps on. */
  kind: string;
  /** Web path, for clients that route by path. */
  path: string;
  notificationId: string | null;
  patientId: string | null;
}

export async function GET(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const session = await verifySessionFromRequest(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await props.params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const [row] = await db
    .select({
      userId: notificationDeliveries.userId,
      kind: notificationDeliveries.kind,
      targetPath: notificationDeliveries.targetPath,
      notificationId: notificationDeliveries.notificationId,
      patientId: notifications.patientId,
    })
    .from(notificationDeliveries)
    .leftJoin(notifications, eq(notifications.id, notificationDeliveries.notificationId))
    .where(eq(notificationDeliveries.id, id))
    .limit(1);

  if (!row) return NextResponse.json({ error: "This link has expired" }, { status: 404 });
  if (row.userId !== session.userId) {
    return NextResponse.json({ error: "This link was sent to a different account" }, { status: 403 });
  }
  if (row.notificationId) {
    await markNotificationAsRead(row.notificationId, session.userId).catch(() => {});
  }

  // Patient messages have no notification row; the patient is in the path.
  const pathPatient = row.targetPath?.match(/^\/patient\/([0-9a-f-]{36})/)?.[1] ?? null;
  const target: StaffBotGoTarget = {
    kind: row.kind,
    path: row.targetPath ?? "/notifications",
    notificationId: row.notificationId,
    patientId: row.patientId ?? pathPatient,
  };
  return NextResponse.json(target);
}
