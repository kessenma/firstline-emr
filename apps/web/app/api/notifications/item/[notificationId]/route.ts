// Docs: https://docs.firstline.care/developers/notifications/
// apps/web/app/api/notifications/item/[notificationId]/route.ts
// One notice of the signed-in person's list, in the shape the list answers
// (getUserNotifications). The phone reads it when a push is tapped, then routes it like a list
// tap (docs/features/notification-taps/plan.md, D4).
//
// Only the caller's own rows: a notice that is someone else's answers 404 exactly like one that
// doesn't exist, so the answer never says whether an id is in use. Same sign-in as the list:
// a phone's bearer token or the web session.
import { type NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { getUserNotification } from "@/utils/notifications";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const notFound = () => NextResponse.json({ error: "Notification not found" }, { status: 404 });

export async function GET(
  request: NextRequest,
  props: { params: Promise<{ notificationId: string }> },
) {
  const session = await verifySessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { notificationId } = await props.params;
  if (!notificationId || !UUID.test(notificationId)) return notFound();

  try {
    const notification = await getUserNotification(session.userId, notificationId);
    if (!notification) return notFound();
    return NextResponse.json({ notification });
  } catch (error) {
    if (process.env.NODE_ENV !== "production") {
      console.error("Error fetching notification:", error);
    }
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
