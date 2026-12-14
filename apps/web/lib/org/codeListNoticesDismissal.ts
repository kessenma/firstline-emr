// lib/org/codeListNoticesDismissal.ts
// Whether an admin closed the code list notices reminder (Q107), kept per account in
// user_settings.code_list_notices_dismissed_at so it stays closed on every device (Q124).
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { userSettings } from "@/db/schema";

export async function codeListNoticesDismissed(userId: string): Promise<boolean> {
  const [row] = await db
    .select({ at: userSettings.codeListNoticesDismissedAt })
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .limit(1);
  return !!row?.at;
}

/** Records the dismissal (creates the settings row with defaults when there is none). */
export async function dismissCodeListNotices(userId: string, at: Date = new Date()): Promise<void> {
  await db
    .insert(userSettings)
    .values({ userId, codeListNoticesDismissedAt: at })
    .onConflictDoUpdate({
      target: userSettings.userId,
      set: { codeListNoticesDismissedAt: at, updatedAt: at },
    });
}
