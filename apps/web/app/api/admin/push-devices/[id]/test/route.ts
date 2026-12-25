// apps/web/app/api/admin/push-devices/[id]/test/route.ts
import { NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { db } from "@/db";
import { pushDevices } from "@/db/schema";
import { eq } from "drizzle-orm";
import { sendTestAlert } from "@/lib/push/gateway";
import { isDemo } from "@/lib/demo/config";
import { demoBlockedBody } from "@firstline/shared/demo";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    // Verify admin session
    const session = await verifySessionFromRequest(request);
    if (!session || !session.isAdmin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    // This route calls the push server itself, so it carries its own guard:
    // a demo server sends no push (docs/features/demo-mode-plan.md, D5).
    if (await isDemo()) {
      return NextResponse.json(demoBlockedBody(), { status: 403 });
    }

    const { id: deviceId } = await params;

    // Fetch device details
    const device = await db.query.pushDevices.findFirst({
      where: eq(pushDevices.id, deviceId),
      with: {
        user: {
          columns: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
      },
    });

    if (!device) {
      return NextResponse.json({ error: "Device not found" }, { status: 404 });
    }

    if (!device.isActive) {
      return NextResponse.json(
        { error: "Cannot send test notification to inactive device" },
        { status: 400 },
      );
    }

    const sent = await sendTestAlert(device);
    if (!sent.ok) {
      return NextResponse.json(
        {
          error: "Failed to send notification",
          details: sent.details,
          status: sent.status,
        },
        { status: 500 },
      );
    }

    const result = sent.result;
    console.log("✅ Test notification sent successfully:", result);

    return NextResponse.json({
      success: true,
      message: "Test notification sent successfully",
      device: {
        id: device.id,
        platform: device.platform,
        environment: device.environment,
        userName:
          device.user?.firstName && device.user?.lastName
            ? `${device.user.firstName} ${device.user.lastName}`
            : device.user?.email || "Unknown",
      },
      result,
    });
  } catch (error) {
    console.error("❌ Error sending test notification:", error);
    return NextResponse.json(
      {
        error: "Internal Server Error",
        details: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 },
    );
  }
}
