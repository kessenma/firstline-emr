// Docs: https://docs.firstline.care/services/web/
// apps/web/app/api/health/route.ts
// Liveness for installers, Coolify and uptime checks: 200 when the app can
// reach its database, 503 when it can't. Public and deliberately bare — no
// versions, hostnames or error text.
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";

export async function GET() {
  try {
    await db.execute(sql`select 1`);
    return NextResponse.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[health] database check failed:", error);
    return NextResponse.json(
      { status: "unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
