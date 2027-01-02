// lib/whatsNew/server.ts
//
// What's new for one signed-in person, from the real data: the generated file (lib/whatsNew/data.ts),
// this server's version and the person's stored seen set (user_settings.whats_new_seen). The
// rules are in lib/whatsNew/view.ts (docs/features/versions-and-whats-new/whats-new-in-the-apps.md,
// W6). Tests use view.ts with the fixture; this file imports the generated file, which isn't
// committed.

import { eq } from "drizzle-orm";
import { db } from "@/db/connection";
import { userSettings } from "@/db/schema";
import { serverVersion } from "@/lib/server-config/serverVersion";
import { whatsNew } from "./data";
import { readerFor, whatsNewDot, whatsNewPage, type WhatsNewPage } from "./view";

interface Reader {
  userId: string;
  isAdmin?: boolean | null;
}

/** The person's stored seen set as text, or null (no settings row, or never opened the page). */
async function storedSeen(userId: string): Promise<string | null> {
  const [row] = await db
    .select({ seen: userSettings.whatsNewSeen })
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .limit(1);
  return row?.seen ?? null;
}

export async function whatsNewPageFor(person: Reader): Promise<WhatsNewPage> {
  return whatsNewPage(whatsNew, serverVersion(), readerFor(person.isAdmin), await storedSeen(person.userId));
}

export async function whatsNewDotFor(person: Reader): Promise<boolean> {
  return whatsNewDot(whatsNew, serverVersion(), readerFor(person.isAdmin), await storedSeen(person.userId));
}
