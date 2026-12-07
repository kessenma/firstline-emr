// apps/web/app/api/staff-bot/_shared.ts
import { NextResponse } from "next/server";
import { StaffBotError } from "@/lib/staff-bot/linking";

/** Turn an error into a JSON response; StaffBotError carries its own status. */
export function staffBotErrorResponse(error: unknown, where: string) {
  if (error instanceof StaffBotError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  console.error(`[staff-bot] ${where}:`, error);
  return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
}

export const unauthorized = () =>
  NextResponse.json({ error: "Unauthorized" }, { status: 401 });
