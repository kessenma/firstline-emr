// apps/web/app/api/setup/check/route.ts
// Returns whether the database is empty (no users) — used by setup wizard.
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { count } from "drizzle-orm";
import { checkSetupCode, setupCodeRequired } from "@/lib/setup/setupCode";
import { singleUploadMaxBytes } from "@/lib/backup/parts/config";

export async function GET() {
  try {
    const [{ count: userCount }] = await db
      .select({ count: count() })
      .from(users);

    return NextResponse.json({
      isEmpty: userCount === 0,
      setupCodeRequired: userCount === 0 && setupCodeRequired(),
      // Largest backup the Setup page may upload (BACKUP_SINGLE_UPLOAD_MAX_MB).
      maxUploadBytes: singleUploadMaxBytes(),
    });
  } catch (error) {
    console.error("Setup check error:", error);
    return NextResponse.json(
      { message: "Failed to check database status" },
      { status: 500 },
    );
  }
}

// Checks a setup code before the wizard moves on, so a typo shows up on the
// first screen rather than at the end of sign-up.
export async function POST(request: Request) {
  const [{ count: userCount }] = await db.select({ count: count() }).from(users);
  if (userCount > 0) {
    return NextResponse.json({ message: "Setup is only available on an empty database" }, { status: 403 });
  }
  const { setupCode } = await request.json().catch(() => ({ setupCode: undefined }));
  const check = checkSetupCode(request, setupCode);
  if (!check.ok) return NextResponse.json({ message: check.message }, { status: check.status });
  return NextResponse.json({ ok: true });
}
