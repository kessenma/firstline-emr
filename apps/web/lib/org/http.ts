// apps/web/lib/org/http.ts
import { NextResponse } from "next/server";
import { verifySessionFromRequest, type UserSession } from "@/lib/dal";

/** The admin session, or a 403 response to return as-is. */
export async function requireAdmin(request: Request): Promise<UserSession | NextResponse> {
  const session = await verifySessionFromRequest(request);
  if (!session || !session.isAdmin) {
    return NextResponse.json({ message: "Unauthorized access" }, { status: 403 });
  }
  return session;
}
