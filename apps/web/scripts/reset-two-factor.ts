// scripts/reset-two-factor.ts
//
// For the server operator: reset someone's two-factor sign-in and print one
// temporary code (24 hours, works once), whatever the organization setting
// says. This is the way back in when resets are turned off in the app and the
// person has no backup codes left (two-factor recovery plan, D12 and Q7).
//
// Run it in apps/web with DATABASE_URL set to the server's database:
//
//   pnpm 2fa:reset person@example.org
//
// Confirm who the person is first, as an administrator would. Like an
// administrator's reset, it removes their authenticator app, passkeys and
// unused backup codes, signs them out everywhere, and tells them by email
// and in the staff bot when those are set up. It is logged in
// user_profile_logs.
import { eq, sql } from "drizzle-orm";
import { db, getPool } from "../db/connection";
import { userProfileLogs, users } from "../db/schema";
import { adminResetTwoFactor } from "../lib/recoveryCodes";
import { closeOpenRequests, tellPersonOfReset } from "../lib/twoFactorResetPolicy";

async function main(): Promise<number> {
  const email = (process.argv[2] ?? "").trim();
  if (!email || !email.includes("@")) {
    console.log("Usage: pnpm 2fa:reset <email>");
    return 1;
  }

  const [user] = await db
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(eq(sql`lower(${users.email})`, email.toLowerCase()))
    .limit(1);
  if (!user) {
    console.log(`No account with the email ${email}.`);
    return 1;
  }

  // No administrator account is involved: the record names the person, and
  // the log says the operator did it.
  const result = await adminResetTwoFactor({ adminId: user.id, userId: user.id });
  await db.insert(userProfileLogs).values({
    userId: user.id,
    changedBy: user.id,
    isAdminAction: true,
    changes: [
      {
        field: "twoFactorReset",
        oldValue: null,
        newValue: "Reset by the server operator (pnpm 2fa:reset)",
      },
    ],
  });
  const closed = await closeOpenRequests(user.id);
  await tellPersonOfReset(user.id, user.email);

  const removed = [
    result.removed.authenticator ? "authenticator app" : null,
    result.removed.passkeys ? `${result.removed.passkeys} passkey(s)` : null,
    result.removed.backupCodes ? `${result.removed.backupCodes} backup code(s)` : null,
  ].filter(Boolean);

  console.log(`Two-factor sign-in reset for ${user.email}.`);
  console.log(`Removed: ${removed.length ? removed.join(", ") : "nothing was set up"}.`);
  if (closed) console.log(`Closed ${closed} reset request(s) that were waiting in the app.`);
  console.log("");
  console.log(`Temporary code: ${result.code}`);
  console.log(`Works once, until ${new Date(result.expiresAt).toLocaleString()}.`);
  console.log("Give it to the person yourself. They sign in with their password and this code,");
  console.log("then set up their authenticator again.");
  return 0;
}

main()
  .then(async (code) => {
    await getPool().end().catch(() => undefined);
    process.exit(code);
  })
  .catch(async (error) => {
    console.error("Reset failed:", error instanceof Error ? error.message : error);
    await getPool().end().catch(() => undefined);
    process.exit(1);
  });
