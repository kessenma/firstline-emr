// apps/web/app/api/notifications/health/route.ts
import { NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { fetchTelegramBotsHealth, telegramBotsUrl } from "@/lib/telegramBots";

/**
 * Health of the telegram-bots container (apps/telegram-bots): its own /health, passed on.
 */
export async function GET(request: Request) {
  // Service status is server administration: admins only.
  const session = await verifySessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!session.isAdmin) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const botsUrl = telegramBotsUrl();

  try {
    console.log(
      `[telegram-bots health] Fetching from: ${botsUrl}/health`,
    );

    const response = await fetchTelegramBotsHealth({
      method: "GET",
      headers: {
        "Content-Type": "application/json",
      },
      // 5 second timeout
      signal: AbortSignal.timeout(5000),
    });

    // Get the raw text first for debugging
    const responseText = await response.text();
    console.log(
      `[telegram-bots health] Response status: ${response.status}, body: ${responseText.substring(0, 500)}`,
    );

    if (!response.ok) {
      return NextResponse.json(
        {
          status: "unhealthy",
          service: "telegram-bots",
          error: `HTTP ${response.status}: ${response.statusText}`,
          responseBody: responseText.substring(0, 200),
          timestamp: new Date().toISOString(),
        },
        { status: 503 },
      );
    }

    // Try to parse JSON
    try {
      const data = JSON.parse(responseText);
      return NextResponse.json(data, { status: 200 });
    } catch (parseError) {
      console.error(
        "[telegram-bots health] JSON parse error. Response was:",
        responseText,
      );
      return NextResponse.json(
        {
          status: "unhealthy",
          service: "telegram-bots",
          error: "Invalid JSON response from telegram-bots",
          responseBody: responseText.substring(0, 200),
          timestamp: new Date().toISOString(),
        },
        { status: 503 },
      );
    }
  } catch (error) {
    console.error(
      `[telegram-bots health] Failed to reach ${botsUrl}:`,
      error,
    );

    return NextResponse.json(
      {
        status: "unhealthy",
        service: "telegram-bots",
        url: botsUrl,
        error:
          error instanceof Error ? error.message : "Unknown error occurred",
        timestamp: new Date().toISOString(),
      },
      { status: 503 },
    );
  }
}
