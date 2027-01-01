export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/org/http";
import { db } from "@/db";
import { missions } from "@/db/schema/missions";
import { eq } from "drizzle-orm";
import { createGroupThread } from "@/lib/internal-messages-helpers";
import { enumValueProblem } from "@/lib/enumField";
import { dateFieldProblem, readDateField } from "@/lib/validation";

export async function POST(request: NextRequest) {
  try {
    const session = await requireAdmin(request);
    if (session instanceof NextResponse) return session;

    const { name, country, city, hospitals, description, status, startDate, endDate, urls } =
      await request.json();

    if (!name || !country) {
      return NextResponse.json(
        { message: "Name and country are required" },
        { status: 400 },
      );
    }

    // status goes into an enum column: a value outside the database's list is a 400 that names
    // the field (lib/enumField.ts), not a 500. Empty takes the default, as before.
    const statusProblem = status ? enumValueProblem("status", status, missions.status) : null;
    if (statusProblem) {
      return NextResponse.json({ message: statusProblem, field: "status" }, { status: 400 });
    }

    // Dates go into timestamp columns: text that is not a date is a 400 that names the field,
    // not Invalid Date and a 500.
    const start = readDateField(startDate);
    const end = readDateField(endDate);
    for (const [field, value] of [["startDate", start], ["endDate", end]] as const) {
      if (value === "invalid") {
        return NextResponse.json({ message: dateFieldProblem(field), field }, { status: 400 });
      }
    }

    const [mission] = await db
      .insert(missions)
      .values({
        name,
        country,
        city: city || null,
        hospitals: Array.isArray(hospitals) ? hospitals : [],
        description: description || null,
        status: status || "planned",
        startDate: start === "invalid" ? null : start,
        endDate: end === "invalid" ? null : end,
        urls: urls || [],
        isActiveIntake: false,
        createdBy: session.userId,
      })
      .returning();

    // Auto-create a mission group chat
    try {
      const result = await createGroupThread(session.userId, [], name);
      if (result.thread) {
        await db
          .update(missions)
          .set({ groupChatThreadId: result.thread.id })
          .where(eq(missions.id, mission.id));
        mission.groupChatThreadId = result.thread.id;
      }
    } catch (err) {
      console.error("Failed to create mission group chat:", err);
    }

    return NextResponse.json({ mission }, { status: 201 });
  } catch (error) {
    console.error("Error creating mission:", error);
    return NextResponse.json(
      { message: "Failed to create mission" },
      { status: 500 },
    );
  }
}
