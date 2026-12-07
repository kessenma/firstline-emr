// apps/web/lib/confirmations/loginToken.ts
// The 5-minute token issued after a correct password when a second step is
// needed (lib/auth.ts, /api/auth/mobile-login).
import jwt from "jsonwebtoken";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";

const JWT_SECRET = process.env.JWT_SECRET || process.env.NEXTAUTH_SECRET || "";

export async function userFromLoginToken(
  loginToken: unknown,
): Promise<{ id: string; email: string } | null> {
  if (typeof loginToken !== "string" || loginToken.length > 2000) return null;
  let data: { userId?: string; purpose?: string };
  try {
    data = jwt.verify(loginToken, JWT_SECRET) as typeof data;
  } catch {
    return null;
  }
  if (data.purpose !== "2fa_login" || !data.userId) return null;
  const [u] = await db
    .select({ id: users.id, email: users.email, authorized: users.authorized })
    .from(users)
    .where(eq(users.id, data.userId))
    .limit(1);
  if (!u || u.authorized !== true) return null;
  return { id: u.id, email: u.email };
}
