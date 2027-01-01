// Docs: https://docs.firstline.care/developers/auth-and-sessions/
// apps/web/lib/auth.ts
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import type { NextAuthOptions, User as NextAuthUser } from "next-auth";
import type { JWT } from "next-auth/jwt";
import type { Account, Profile } from "next-auth";

// Use the same JWT_SECRET as mobile-login and WebAuthn endpoints for consistency
const JWT_SECRET = process.env.JWT_SECRET || process.env.NEXTAUTH_SECRET || "";

import { db } from "@/db/connection";
import { users, admins, userSettings } from "@/db/schema";
import { FeatureFlags } from "@/lib/featureFlags";
import { eq } from "drizzle-orm";
import { Languages } from "@/data/languages.enum";
import { Countries } from "@/data/countries.enum";
import { DoctorSpecialtyList } from "@/data/doctorSpecialty.enum";
import { storageService } from "@/lib/storage";
import { isSiteAsset } from "@/lib/profile/imageUrl";
import { telegramSignInAvailable } from "@/lib/confirmations/signIn";
import { readSecondStepToken } from "@/lib/secondStepToken";
import {
  type SignInTry,
  noteSignIn,
  signInAddress,
  startSignInTry,
  uncountedTry,
  useSecondStepProofOnce,
} from "@/lib/signInLimits";
import { passwordSignInSecondStep } from "@/lib/signInSecondStep";
import {
  NOT_APPROVED_YET,
  WRONG_EMAIL_OR_PASSWORD,
  checkPasswordWithoutAccount,
} from "@/lib/signInAnswers";
import { signSecondStepSetupToken } from "@/lib/secondStepSetup";
import { signSessionToken } from "@/lib/sessionToken";
import { SESSION_NOT_STARTED, endStaffSession, signInHeaders, startStaffSession } from "@/lib/sessions";
import { WebSessionEndedError, currentWebSession, type WebSessionRights } from "@/lib/webSessions";
import { leaveSessionEndNotice } from "@/lib/sessions/endNotice";
import { sessionAccountType, sessionEndCode, type SessionAccountType } from "@firstline/shared/user";
import { personSpecialtiesExtra } from "@/lib/specialties/read";
import { TEST_ACCOUNT_GATE, testAccountEnded } from "@/lib/testAccounts/gate";

// What a session shows for a stored account type: sessionAccountType() in
// @firstline/shared/user. A word it does not know is shown as "Unknown", never as triage.
// Screens only: server checks read the account through lib/dal.ts.
type AccountType = SessionAccountType;

const isDev = process.env.NODE_ENV !== "production";

// Custom JWT interface with all necessary properties
interface ExtendedJWT {
  // Base JWT properties
  sub?: string;
  iat?: number;
  exp?: number;
  jti?: string;
  // Custom properties
  storageImage?: string;
  id: string;
  email?: string;
  accountType?: AccountType;
  firstName?: string;
  lastName?: string;
  city?: string;
  countries?: Countries[];
  languages?: Languages[];
  isAdmin?: boolean;
  dob?: string | Date;
  doctorSpecialty?: DoctorSpecialtyList[];
  gender?: "Male" | "Female";
  image?: string;
  userSettingsId?: string;
  accessToken?: string;
  /** Web session version (lib/webSessions.ts). */
  wv?: number;
  /** The staff session this sign-in started (lib/sessions/). */
  sid?: string;
  /** This read could not read the staff session: no session is answered for it. */
  unread?: boolean;
}

interface SessionUser extends NextAuthUser {
  id: string;
  _id: string;
  email: string;
  accountType: AccountType;
  firstName: string;
  lastName: string;
  city: string;
  countries: Countries[];
  languages: Languages[];
  doctorSpecialty?: DoctorSpecialtyList[];
  image?: string;
  isAdmin: boolean;
  dob?: string | Date;
  gender?: "Male" | "Female";
  token?: string;
  userSettingsId?: string;
  tokenVersion?: number;
  webSessionVersion?: number;
  /** The staff session the sign-in started (createSessionUser, lib/sessions/). */
  sessionId?: string;
}

interface Credentials {
  email: string;
  password?: string;
  passkeyToken?: string; // JWT token from passkey verification
}

/**
 * The session user of a sign-in that passed every check, with the staff
 * session it starts (lib/sessions/): the cookie and its API token name it.
 * Both providers end here, with the sign-in request's headers (device label
 * and address). A row that can't be written fails the sign-in with the
 * generic answer, before any cookie is made (plan, Q25).
 */
async function createSessionUser(
  user: any,
  isAdmin: boolean,
  accountType: AccountType,
  settings: any,
  requestHeaders?: unknown,
): Promise<SessionUser> {
  const sessionId = await startStaffSession({
    userId: user.id,
    kind: "web",
    headers: signInHeaders(requestHeaders as Record<string, unknown> | undefined),
  });
  if (!sessionId) throw new Error(SESSION_NOT_STARTED);
  return {
    id: user.id,
    _id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    accountType,
    city: user.city || "",
    countries: (user.countries || []).filter((c: string): c is Countries =>
      Object.values(Countries).includes(c as Countries),
    ),
    languages: (user.languages || []).filter((l: string): l is Languages =>
      Object.values(Languages).includes(l as Languages),
    ),
    // Specialty lives on `users`, not `user_settings` — it's needed on every
    // session, so it can't come from the on-demand settings row (which
    // admin-created users don't always have).
    // What the person holds in the catalogue (lib/specialties/read.ts), not only the names
    // compiled into the app.
    doctorSpecialty: (user.doctorSpecialty || []) as DoctorSpecialtyList[],
    image: user.image,
    isAdmin: isAdmin,
    dob: user.dob,
    gender:
      user.gender === "Male" || user.gender === "Female"
        ? user.gender
        : undefined,
    token: undefined,
    userSettingsId: settings?.id,
    tokenVersion: user.tokenVersion ?? 0,
    webSessionVersion: user.webSessionVersion ?? 0,
    sessionId,
  };
}

export const authOptions: NextAuthOptions = {
  session: {
    strategy: "jwt",
  },
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
        passkeyToken: { label: "Passkey Token", type: "text" },
      },
      async authorize(
        credentials: Credentials | undefined,
        req,
      ): Promise<SessionUser | null> {
        if (!credentials) throw new Error("Missing credentials");
        const { email, password, passkeyToken } = credentials;
        const isDev = process.env.NODE_ENV !== "production";
        if (isDev) console.log("🔐 Sign-in attempt");
        if (!email || (!password && !passkeyToken)) {
          throw new Error("Password or passkey token required");
        }
        const address = signInAddress(req?.headers);

        // Find user by email (case-insensitive)
        const found = await db.query.users.findFirst({
          where: eq(users.email, email.toLowerCase()),
          with: {
            admin: true,
            settings: true,
            testAccount: TEST_ACCOUNT_GATE,
          },
          extras: personSpecialtiesExtra(),
        });
        // A temporary test account past its time is answered like an address
        // with no account, with the same work (lib/testAccounts/gate.ts).
        const user = found && !testAccountEnded(found) ? found : undefined;

        // Until the password (or second-step proof) is right, the answer and
        // the work are the same for every address: with an account or
        // without, with a password or without, approved or not
        // (lib/signInAnswers.ts). Every try ends in noteSignIn
        // (lib/signInLimits.ts).
        let attempt: SignInTry;

        // Passkey authentication path
        if (passkeyToken) {
          // A finished second step (passkey, authenticator code or Telegram
          // approval) for this account, issued in the last 5 minutes, used
          // once.
          attempt = uncountedTry(user?.id ?? null);
          const proof = readSecondStepToken(passkeyToken, { secret: JWT_SECRET });
          if (
            !user ||
            !proof ||
            proof.userId !== user.id ||
            proof.email.toLowerCase() !== email.toLowerCase() ||
            !(await useSecondStepProofOnce(passkeyToken, proof))
          ) {
            if (isDev) console.log("❌ Second-step token refused");
            await noteSignIn(attempt, "failure", { path: "web", factor: "passkey-or-proof" });
            throw new Error("Invalid passkey authentication");
          }
          if (isDev) console.log("✅ Second step accepted:", proof.authMethod);
        }
        // Password authentication path
        else {
          // An email with no account counts on the client address only (when
          // addresses are counted); an account without a password counts on
          // the account like any wrong password. Both do the work of a
          // password check.
          if (!user?.password) {
            attempt = user
              ? await startSignInTry({ account: user.id, address })
              : address
                ? await startSignInTry({ address })
                : uncountedTry(null);
            await checkPasswordWithoutAccount(password);
            if (isDev) console.log("❌ Sign-in refused: wrong email or password");
            await noteSignIn(attempt, "failure", { path: "web", factor: "password" });
            throw new Error(WRONG_EMAIL_OR_PASSWORD);
          }

          // While the account waits after too many wrong tries, the answer is
          // the one for a wrong password, after the same work.
          attempt = await startSignInTry({ account: user.id, address });
          const isPasswordValid = await bcrypt.compare(password!, user.password);
          if (!isPasswordValid || !attempt.allowed) {
            if (isDev) console.log("❌ Sign-in refused: wrong email or password, or waiting");
            await noteSignIn(attempt, "failure", { path: "web", factor: "password" });
            throw new Error(WRONG_EMAIL_OR_PASSWORD);
          }
        }

        // The password or proof was right: now the account's state may be
        // told. The try is given back, as at admin sign-in.
        if (!user.authorized) {
          if (isDev) console.log("❌ Sign-in refused: account not approved");
          await noteSignIn(attempt, "refused", {
            path: "web",
            factor: passkeyToken ? "passkey-or-proof" : "password",
          });
          throw new Error(NOT_APPROVED_YET);
        }

        // Second step for password sign-ins (passkey and code sign-ins come
        // through as passkeyToken). An account with an authenticator app is
        // always asked; other second steps follow REQUIRE_2FA_LOGIN
        // (lib/signInSecondStep.ts). During a setup period the password alone
        // still signs in.
        if (password) {
          const step = await passwordSignInSecondStep(user, {
            secret: JWT_SECRET,
            telegram: telegramSignInAvailable,
            gracePeriodDays: FeatureFlags.TWO_FA_GRACE_PERIOD_DAYS,
          });
          if (step.kind === "ask") {
            await noteSignIn(attempt, "next-step", { path: "web", factor: "password" });
            throw new Error(
              `2FA_REQUIRED:${step.loginToken}:${step.methods.join(",")}`,
            );
          }
          if (step.kind === "setup-required") {
            await noteSignIn(attempt, "next-step", { path: "web", factor: "password" });
            // The password was right: the setup page may add this account's
            // first passkey and authenticator with this token
            // (lib/secondStepSetup.ts).
            const registrationToken = signSecondStepSetupToken(user.id, JWT_SECRET);
            throw new Error(
              registrationToken
                ? `2FA_SETUP_REQUIRED:${registrationToken}`
                : "2FA_SETUP_REQUIRED",
            );
          }
        }

        await noteSignIn(attempt, "success", {
          path: "web",
          factor: passkeyToken ? "passkey-or-proof" : "password",
        });

        // Update last login
        await db
          .update(users)
          .set({ lastLogin: new Date(), updatedAt: new Date() })
          .where(eq(users.id, user.id));

        if (isDev) console.log("✅ Sign-in finished");

        const isAdmin = !!user.admin;

        const accountType: AccountType = sessionAccountType(user.accountType);

        return await createSessionUser(
          user,
          isAdmin,
          accountType,
          user.settings,
          req?.headers,
        );
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user, account, profile, trigger, session }) {
      const extendedToken = token as unknown as ExtendedJWT;
      // Set below for this read only: the session row could not be read.
      delete extendedToken.unread;

      // An existing session ends once the account's web session version has
      // moved on (password change), or once its staff session (lib/sessions/)
      // has ended (sign-out, an admin, a password change) or when it names
      // none (cookies from before sessions were written). NextAuth then clears
      // the cookie, and the sign-in page is left the reason's code. The same
      // read gives the account's current rights (below). A row that could not
      // be read accepts nothing for this read and keeps the cookie (the
      // session callback answers no session).
      let currentRights: WebSessionRights | undefined;
      if (!user) {
        try {
          const current = await currentWebSession(extendedToken);
          currentRights = current.rights;
          if (current.unread) extendedToken.unread = true;
        } catch (error) {
          if (error instanceof WebSessionEndedError) {
            await leaveSessionEndNotice(sessionEndCode(error.reason));
          }
          throw error;
        }
      }

      if (trigger === "update" && session?.user?.languages) {
        extendedToken.languages = (session.user.languages as string[]).filter(
          (lang): lang is Languages =>
            Object.values(Languages).includes(lang as Languages),
        );
      }

      if (trigger === "update" && session?.user?.countries) {
        extendedToken.countries = (session.user.countries as string[]).filter(
          (country): country is Countries =>
            Object.values(Countries).includes(country as Countries),
        );
      }

      if (user) {
        const sessionUser = user as SessionUser;
        extendedToken.id = sessionUser.id;
        extendedToken.email = sessionUser.email;
        extendedToken.accountType = sessionUser.accountType;
        extendedToken.firstName = sessionUser.firstName;
        extendedToken.lastName = sessionUser.lastName;
        extendedToken.city = sessionUser.city;
        extendedToken.countries = sessionUser.countries;
        extendedToken.languages = sessionUser.languages;
        extendedToken.isAdmin = sessionUser.isAdmin;
        extendedToken.image = sessionUser.image;
        extendedToken.dob = sessionUser.dob;
        extendedToken.doctorSpecialty = sessionUser.doctorSpecialty || [];
        extendedToken.gender = sessionUser.gender;
        extendedToken.userSettingsId = sessionUser.userSettingsId;
        extendedToken.wv = sessionUser.webSessionVersion ?? 0;
        // The staff session the sign-in started (createSessionUser): the
        // cookie and its API token both name it (lib/sessions/).
        if (sessionUser.sessionId) extendedToken.sid = sessionUser.sessionId;
        // Same kind of session token as the phone's (purpose and token
        // version included), still signed with NEXTAUTH_SECRET as before.
        extendedToken.accessToken = signSessionToken(
          {
            id: sessionUser.id,
            email: sessionUser.email,
            isAdmin: sessionUser.isAdmin,
            sessionId: sessionUser.sessionId,
          },
          sessionUser.tokenVersion ?? 0,
          process.env.NEXTAUTH_SECRET!,
        );

        if (isDev) {
          console.log("🔑 JWT callback - Setting user ID:", sessionUser.id);
        }
      }

      // Ensure id is always present
      if (!extendedToken.id && extendedToken.sub) {
        extendedToken.id = extendedToken.sub;
      }

      // Healing: If storageImage is missing but we have a user ID, fetch from DB
      // This fixes existing sessions where image URL has expired and original path was lost
      if (!extendedToken.storageImage && extendedToken.sub) {
        try {
          const needsHealing =
            !extendedToken.image ||
            extendedToken.image.startsWith("http") ||
            extendedToken.image.startsWith("https");

          if (needsHealing) {
            const dbUser = await db.query.users.findFirst({
              where: eq(users.id, extendedToken.sub),
            });

            if (
              dbUser?.image &&
              !dbUser.image.startsWith("http") &&
              // The app's own /assets/ pictures (demo staff) are not storage keys.
              !isSiteAsset(dbUser.image)
            ) {
              extendedToken.storageImage = dbUser.image;
            }
          }
        } catch (error) {
          console.error("Error healing user image path:", error);
        }
      }

      // Always regenerate signed URL if we have a storage path
      if (extendedToken.storageImage) {
        try {
          const signedUrl = await storageService.getSignedUrl(
            extendedToken.storageImage,
            86400, // 24 hours
          );
          extendedToken.image = signedUrl;
        } catch (error) {
          console.error("Failed to sign profile image URL:", error);
        }
      } else if (
        extendedToken.image &&
        !extendedToken.image.startsWith("http") &&
        !isSiteAsset(extendedToken.image)
      ) {
        try {
          const originalPath = extendedToken.image;
          const signedUrl = await storageService.getSignedUrl(
            originalPath,
            86400,
          );
          extendedToken.image = signedUrl;
          extendedToken.storageImage = originalPath;
        } catch (error) {
          console.error("Failed to sign profile image URL:", error);
        }
      }

      // Admin flag, account type and specialties follow the database on every
      // session read (the read above), so a promotion or removal reaches the
      // cookie and useSession() without a new sign-in. A client's
      // `update({ user: { accountType } })` only asks for this re-read: its
      // values are not copied. Server checks read the account through
      // lib/dal.ts; proxy.ts uses isAdmin only to pick a redirect.
      if (currentRights) {
        extendedToken.isAdmin = currentRights.isAdmin;
        extendedToken.accountType = sessionAccountType(currentRights.accountType);
        extendedToken.doctorSpecialty = currentRights.doctorSpecialty as DoctorSpecialtyList[];
      }

      return extendedToken as unknown as JWT;
    },
    async session({ session, token }) {
      const extendedToken = token as unknown as ExtendedJWT;
      // The staff session could not be read: no session for this read (an
      // empty answer is "no session" to getServerSession and useSession).
      if (extendedToken?.unread) return {} as typeof session;
      if (extendedToken && session.user) {
        (session.user as SessionUser) = {
          ...session.user,
          id: extendedToken.id!,
          _id: extendedToken.id!,
          email: extendedToken.email || session.user.email || "",
          accountType: extendedToken.accountType as AccountType,
          firstName: extendedToken.firstName!,
          lastName: extendedToken.lastName!,
          city: extendedToken.city || "",
          countries: extendedToken.countries || [],
          languages: extendedToken.languages || [],
          isAdmin: !!extendedToken.isAdmin,
          doctorSpecialty: extendedToken.doctorSpecialty || [],
          image: extendedToken.image,
          dob: extendedToken.dob,
          gender: extendedToken.gender,
          token: extendedToken.accessToken,
          userSettingsId: extendedToken.userSettingsId,
        };
      }

      return session;
    },
    async signIn({ account, profile }): Promise<boolean | string> {
      if (process.env.NODE_ENV !== "production") {
        console.log("--- SignIn Callback ---");
        console.log("Account:", account?.provider);
      }

      return true; // Allow sign in for other providers
    },
  },

  pages: {
    signIn: "/auth/login",
  },

  events: {
    /**
     * Web sign-out ends the browser's staff session (lib/sessions/): its
     * cookie and the cookie's API token are refused from the next request on,
     * also if a copy of either is kept somewhere. With the JWT strategy
     * NextAuth v4 passes the decoded session cookie as `token` (core/routes/
     * signout.js); an error here is logged by NextAuth and the browser's cookie
     * is cleared all the same.
     */
    async signOut(message) {
      const token = (message as { token?: { sid?: unknown } | null }).token;
      // The sign-in page says "You signed out." (lib/sessions/endNotice.ts).
      await leaveSessionEndNotice("SIGNED_OUT");
      await endStaffSession(token?.sid, "signed_out");
    },
  },
};

/**
 * The same options plus the "demo" provider: one click signs a visitor in as
 * the seeded account of the role they picked, the demo admin or the demo
 * doctor (docs/features/demo-mode-contract.md, section 2). The role is one
 * word from the server's own list; lib/demo/session.ts refuses any other.
 * The entry's other choices (admin rights, a specialty, or the visitor's last
 * account again) are read the same way, from the server's lists only.
 *
 * Only the NextAuth route uses this, and only when the server is a demo, so
 * an organization's server never lists or accepts the provider. The provider
 * also checks for itself and refuses anywhere else.
 *
 * The session is filled by the callbacks above, exactly as for a password
 * sign-in.
 */
export function withDemoProvider(options: NextAuthOptions): NextAuthOptions {
  return {
    ...options,
    providers: [
      ...options.providers,
      CredentialsProvider({
        id: "demo",
        name: "Demo",
        credentials: {
          role: { label: "Role", type: "text" },
          adminRights: { label: "Admin rights", type: "text" },
          specialty: { label: "Specialty", type: "text" },
          resume: { label: "Resume", type: "text" },
          setup: { label: "Surgical missions or telehealth", type: "text" },
        },
        async authorize(credentials, req): Promise<SessionUser | null> {
          // Imported here so the demo code (and its seed data) is loaded only
          // when someone actually enters a demo.
          const { authorizeDemoVisitor } = await import("@/lib/demo/session");
          // Only these five fields are passed on, whatever else the form carried.
          const wanted = {
            role: credentials?.role,
            adminRights: credentials?.adminRights,
            specialty: credentials?.specialty,
            resume: credentials?.resume,
            setup: credentials?.setup,
          };
          const user = await authorizeDemoVisitor(wanted, {
            get: (name) => {
              const value = (req?.headers as Record<string, unknown> | undefined)?.[name];
              return typeof value === "string" ? value : null;
            },
          });
          if (!user) return null;
          const accountType: AccountType = sessionAccountType(user.accountType);
          return createSessionUser(user, !!user.admin, accountType, user.settings, req?.headers);
        },
      }),
    ],
  };
}
