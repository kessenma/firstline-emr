// apps/web/scripts/test-staff-bot.ts
// Queue one Telegram notice of every kind for one user, at the detail level
// the admin has chosen, to see what staff will get. Needs the user to have
// connected Telegram and the bot to be switched on.
//
//   bun scripts/test-staff-bot.ts someone@example.org
//
// Uses DATABASE_URL like the app. The telegram-bots container sends them.
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { STAFF_BOT_TEMPLATES } from "@firstline/shared/staff-bot";
import { getStaffBotSettings } from "@/lib/staff-bot/settings";
import { enqueueStaffBotNotice } from "@/lib/delivery/staffBot";

const email = process.argv[2];
if (!email) {
  console.error("Usage: bun scripts/test-staff-bot.ts <email>");
  process.exit(1);
}

const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
if (!user) {
  console.error(`No user with email ${email}`);
  process.exit(1);
}
const settings = await getStaffBotSettings();
if (!settings?.enabled) {
  console.error("The staff bot is switched off (staff_bot_settings.enabled).");
  process.exit(1);
}

// Sample title and body that look like real ones, patient details included,
// so the detail level's effect is visible.
const sample = {
  title: "New case: Fatima Al-Sayed",
  body: "Fatima Al-Sayed, 34, needs an orthopaedic review today.",
};

for (const key of Object.keys(STAFF_BOT_TEMPLATES)) {
  await enqueueStaffBotNotice(
    { key, ...sample, senderId: user.id, targetPath: "/notifications" },
    settings,
    [user.id],
  );
}
console.log(
  `Queued ${Object.keys(STAFF_BOT_TEMPLATES).length} notices at detail level "${settings.detailLevel}". ` +
    "At one message a second per chat, they take about a minute to arrive.",
);
process.exit(0);
