// app/api/user/change-password/route.ts
//
// A signed-in user changes their own password (web profile and the phone's
// profile screen). The current password is required; wrong ones count on the
// account's one limit on tries (lib/signInLimits.ts). The new password follows
// the same rule as a forgot-password reset (@firstline/shared/user).
//
// A change ends the account's other sessions: both the web session version and
// the phone token version go up, and every other staff session of the account
// ends (lib/sessions/, end reason ended_by_you). The session that made the
// change keeps working: a browser gets its session cookie re-issued with the
// new version, a phone gets a new session token in the reply. Both keep their
// staff session; a session from before sessions were written starts one, and
// when that row can't be written nothing is changed.

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { userProfileLogs, users } from "@/db/schema";
import { verifySessionFromRequest } from "@/lib/dal";
import { signSessionToken } from "@/lib/sessionToken";
import { bearerSessionId, nextTokenVersion } from "@/lib/sessionTokenAccount";
import { endStaffSessionsAfter, isStaffSessionId, startStaffSession } from "@/lib/sessions";
import { nextWebSessionVersion, webSessionVersionOf } from "@/lib/webSessions";
import { noteSignIn, startSignInTry, tooManyTriesMessage } from "@/lib/signInLimits";
import {
  readWebSessionCookie,
  renewedSessionCookies,
  setSessionCookies,
} from "@/lib/webSessionCookie";
import {
  newPasswordProblem,
  type ChangePasswordResponse,
} from "@firstline/shared/user";
import { personSpecialtiesExtra } from "@/lib/specialties/read";

const reply = (body: ChangePasswordResponse, status: number) =>
  NextResponse.json(body, { status });

/** The answer when the server fails (the database, or a session row it can't write). */
const COULD_NOT_CHANGE = "Could not change the password. Try again.";

export async function POST(request: NextRequest) {
  const session = await verifySessionFromRequest(request);
  if (!session) return reply({ ok: false, message: "Sign in first" }, 401);
  const userId = session.userId;

  let currentPassword: unknown;
  let newPassword: unknown;
  try {
    ({ currentPassword, newPassword } = await request.json());
  } catch {
    currentPassword = undefined;
  }
  if (typeof currentPassword !== "string" || !currentPassword) {
    return reply({ ok: false, message: "Enter your current password" }, 400);
  }
  if (typeof newPassword !== "string") {
    return reply({ ok: false, message: "Enter a new password" }, 400);
  }
  const problem = newPasswordProblem(newPassword);
  if (problem) return reply({ ok: false, message: problem }, 400);
  if (newPassword === currentPassword) {
    return reply(
      { ok: false, message: "Choose a password different from your current one" },
      400,
    );
  }

  try {
    const attempt = await startSignInTry({ account: userId });
    if (!attempt.allowed) {
      return reply({ ok: false, message: tooManyTriesMessage(attempt, "passwords") }, 429);
    }

    const user = await db.query.users.findFirst({
      where: eq(users.id, userId),
      columns: {
        id: true,
        email: true,
        password: true,
        firstName: true,
        lastName: true,
        accountType: true,
        webSessionVersion: true,
      },
      extras: personSpecialtiesExtra(),
      with: { admin: true },
    });
    if (!user || !user.password) {
      await noteSignIn(attempt, "not-checked", { path: "account", factor: "password" });
      if (!user) return reply({ ok: false, message: "Sign in first" }, 401);
      return reply(
        { ok: false, message: "This account has no password yet. Use Forgot password to set one." },
        400,
      );
    }

    if (!(await bcrypt.compare(currentPassword, user.password))) {
      await noteSignIn(attempt, "failure", { path: "account", factor: "password" });
      return reply({ ok: false, message: "Your current password is not right" }, 400);
    }
    await noteSignIn(attempt, "success", { path: "account", factor: "password" });
    const webVersionBefore = user.webSessionVersion ?? 0;

    // Which session is renewed, and the staff session it names, are settled
    // before anything changes. Only a browser session that was still current
    // is renewed: a cookie that had already ended stays ended. A session from
    // before sessions were written starts one here; a row that can't be
    // written fails the change, with nothing changed (plan, Q25).
    const web = await readWebSessionCookie(request);
    const isThisBrowser =
      !!web &&
      (web.token.id === userId || web.token.sub === userId) &&
      webSessionVersionOf(web.token as { wv?: unknown }) === webVersionBefore;
    const staffSessionId =
      web && isThisBrowser
        ? isStaffSessionId(web.token.sid)
          ? web.token.sid
          : await startStaffSession({ userId, kind: "web", headers: request.headers })
        : (bearerSessionId(request, userId) ??
          (await startStaffSession({ userId, kind: "phone", headers: request.headers })));
    if (!staffSessionId) return reply({ ok: false, message: COULD_NOT_CHANGE }, 500);

    const hash = await bcrypt.hash(newPassword, 10);
    const [updated] = await db
      .update(users)
      .set({
        password: hash,
        // Every other phone and browser of this account is signed out; this
        // session is renewed below.
        tokenVersion: nextTokenVersion(),
        webSessionVersion: nextWebSessionVersion(),
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
      .returning({
        tokenVersion: users.tokenVersion,
        webSessionVersion: users.webSessionVersion,
      });
    if (!updated) return reply({ ok: false, message: "Sign in first" }, 401);

    await db.insert(userProfileLogs).values({
      userId,
      changedBy: userId,
      changes: [{ field: "password", oldValue: null, newValue: "changed" }],
      isAdminAction: false,
    });
    // Every other session of the account ends; this one stays. The versions
    // above already refuse the others' tokens, so a failure here is logged.
    await endStaffSessionsAfter(userId, { reason: "ended_by_you", keep: staffSessionId });

    const message = "Password changed. Your other browsers and phones are signed out.";
    if (web && isThisBrowser) {
      // This browser: same session, new versions.
      const renewed = {
        ...web.token,
        sid: staffSessionId,
        wv: updated.webSessionVersion ?? 0,
        accessToken: signSessionToken(
          { id: userId, email: user.email, isAdmin: !!user.admin, sessionId: staffSessionId },
          updated.tokenVersion ?? 0,
          process.env.NEXTAUTH_SECRET!,
        ),
      };
      const response = reply({ ok: true, message }, 200);
      setSessionCookies(
        response,
        await renewedSessionCookies(web.parts, renewed),
        web.parts.secure,
      );
      console.log(`[account] password changed for user ${userId} (web)`);
      return response;
    }

    // A phone (Bearer token): a new session token for this phone, in the same
    // staff session.
    const authToken = signSessionToken(
      {
        id: userId,
        email: user.email,
        accountType: user.accountType ?? undefined,
        isAdmin: !!user.admin,
        firstName: user.firstName ?? undefined,
        lastName: user.lastName ?? undefined,
        doctorSpecialty: user.doctorSpecialty ?? [],
        sessionId: staffSessionId,
      },
      updated.tokenVersion ?? 0,
    );
    console.log(`[account] password changed for user ${userId} (phone)`);
    return reply({ ok: true, message, authToken }, 200);
  } catch (error) {
    console.error(
      "[account] password change failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return reply({ ok: false, message: COULD_NOT_CHANGE }, 500);
  }
}
