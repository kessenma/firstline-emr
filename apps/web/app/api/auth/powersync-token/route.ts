import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import jwt from "jsonwebtoken";
import { JWT_CONFIG } from "@/lib/jwt-config";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { authOptions } from "@/lib/auth";
import { TEST_ACCOUNT_GATE, syncTokenLifetime, testAccountEnded } from "@/lib/testAccounts/gate";

// JWT_SECRET is not base64-encoded
const JWT_SECRET = process.env.JWT_SECRET || process.env.NEXTAUTH_SECRET || "";

export async function GET(request: NextRequest) {
  // Read like every other web session read: with the app's own sign-in options (lib/auth.ts).
  const session = await getServerSession(authOptions);

  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Only approved accounts may sync (sessions outlive a denial).
  const account = await db.query.users.findFirst({
    where: eq(users.email, session.user.email.toLowerCase()),
    columns: { id: true, email: true, authorized: true },
    with: { testAccount: TEST_ACCOUNT_GATE },
  });
  if (!account?.authorized || testAccountEnded(account)) {
    return NextResponse.json({ error: "Account not approved" }, { status: 403 });
  }

  // Generate PowerSync JWT token with kid header
  const token = jwt.sign(
    {
      sub: session.user.email,
      aud: JWT_CONFIG.AUDIENCE, // PowerSync requires 'aud' claim
      user_id: session.user.email,
      email: session.user.email,
      iat: Math.floor(Date.now() / 1000),
    },
    JWT_SECRET,
    {
      // The usual 24 hours; a temporary test account's token ends with the account.
      expiresIn: syncTokenLifetime(account, "24h"),
      header: {
        kid: JWT_CONFIG.KID,
        alg: JWT_CONFIG.ALG,
      },
    },
  );

  return NextResponse.json({ token });
}
