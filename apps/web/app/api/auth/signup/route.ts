// app/api/auth/signup/route.ts
import { SPECIALTY_INPUT_REFUSED, specialtyInputWithinCap } from "@/lib/specialties/inputCap";
import { NextResponse } from "next/server";
import { db } from "@/db/connection";
import { users, admins, userSettings, totpCredentials, passkeyCredentials, missions, missionRequests } from "@/db/schema";
import { eq, count, inArray, and } from "drizzle-orm";
import { checkSetupCode } from "@/lib/setup/setupCode";
import { sendWelcomeEmail } from "@/utils/emails/user-signup";
import { notifyAdminsOfNewSignup } from "@/lib/notification-helpers";
import { recordStaffAgreements } from "@/lib/org/legal";
import bcrypt from "bcryptjs";
import { signSecondStepSetupToken } from "@/lib/secondStepSetup";
import { STORED_ACCOUNT_TYPES, isStoredAccountType } from "@firstline/shared/user";
import { checkPersonSpecialties, writePersonSpecialties } from "@/lib/specialties/assign";
import { enumValueProblem } from "@/lib/enumField";
import { checkProviderKind } from "@/lib/providerKinds/statement";
import { newAccountLanguages } from "@/lib/profile/knownLanguages";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      email,
      password,
      accountType,
      firstName,
      lastName,
      dob,
      doctorSpecialty,
      languages,
      languageLevels,
      countries,
      gender,
      totpCredentialData,
      passkeyCredentialData,
      missionIds,
    } = body;

    // Optional mission join requests — never fail signup over these
    const requestedMissionIds: string[] = Array.isArray(missionIds)
      ? [...new Set(missionIds.filter((id) => typeof id === "string"))].slice(0, 20)
      : [];

    // Validate required fields
    if (!email || !password || !accountType || !firstName || !lastName) {
      return NextResponse.json(
        { message: "Missing required fields" },
        { status: 400 },
      );
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return NextResponse.json(
        { message: "Invalid email format" },
        { status: 400 },
      );
    }

    // gender goes into an enum column: a value outside the database's list is a 400 that names
    // the field (lib/enumField.ts), not a 500. Not sent or empty is stored as none, as before.
    const genderProblem = gender ? enumValueProblem("gender", gender, users.gender) : null;
    if (genderProblem) {
      return NextResponse.json({ message: genderProblem, field: "gender" }, { status: 400 });
    }

    // Validate password length
    if (password.length < 8) {
      return NextResponse.json(
        { message: "Password must be at least 8 characters long" },
        { status: 400 },
      );
    }

    // The account type goes into the database's account_type list, which holds the two stored
    // words only: any other word is a 400 that names the field, not a 500.
    if (!isStoredAccountType(accountType)) {
      return NextResponse.json(
        { message: `accountType must be one of: ${STORED_ACCOUNT_TYPES.join(", ")}`, field: "accountType" },
        { status: 400 },
      );
    }

    // A ceiling on the specialty names sent, before anything is looked up; which names the
    // account may hold is checked below.
    if (!specialtyInputWithinCap(doctorSpecialty)) {
      return NextResponse.json({ message: SPECIALTY_INPUT_REFUSED }, { status: 400 });
    }

    // 1. Check if user already exists
    const existingUser = await db.query.users.findFirst({
      where: eq(users.email, email.toLowerCase()),
    });

    if (existingUser) {
      return NextResponse.json(
        { message: "User with this email already exists" },
        { status: 400 },
      );
    }

    // 2. Check if this is the first user (for automatic admin privileges)
    const [{ count: userCount }] = await db
      .select({ count: count() })
      .from(users);

    const isFirstUser = userCount === 0;

    // A new server's first account becomes the admin: on servers with a setup
    // code, that account needs it (see lib/setup/setupCode.ts).
    if (isFirstUser) {
      const check = checkSetupCode(request, body.setupCode);
      if (!check.ok) {
        return NextResponse.json({ message: check.message, setupCodeRequired: true }, { status: check.status });
      }
    }

    // Which specialties the new account may hold (lib/specialties/assign.ts).
    const held = await checkPersonSpecialties(
      db,
      null,
      doctorSpecialty && doctorSpecialty.length > 0 ? doctorSpecialty : [],
    );
    if (!held.ok) {
      return NextResponse.json({ message: held.message, code: held.code }, { status: 400 });
    }

    // What kind of care provider the person says they are, and their stage of training
    // (lib/providerKinds/statement.ts). Optional: a build that does not ask sends neither, and
    // the account reads "Not stated". The admin who approves the account accepts the statement.
    const kind = await checkProviderKind(db, {
      userId: null,
      accountType,
      sent: {
        providerKind: body.providerKind,
        providerKindOther: body.providerKindOther,
        trainingStage: body.trainingStage,
      },
    });
    if (!kind.ok) {
      return NextResponse.json({ message: kind.message, code: kind.code }, { status: 400 });
    }

    console.log(`📊 Current user count: ${userCount}`);
    console.log(`🔑 Is first user: ${isFirstUser}`);

    // Languages and their levels (lib/profile/knownLanguages.ts): listed names, three levels.
    const spoken = newAccountLanguages({ languages: languages ?? [], languageLevels });
    if (!spoken.ok) {
      return NextResponse.json({ message: spoken.message }, { status: 400 });
    }
    const spokenLanguages = spoken.values.languages ?? [];

    // 3. Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    // 4. Create user in transaction (all or nothing)
    const result = await db.transaction(async (tx) => {
      // Create user
      const [newUser] = await tx
        .insert(users)
        .values({
          email: email.toLowerCase(),
          password: hashedPassword,
          firstName,
          lastName,
          accountType,
          dob: dob ? new Date(dob) : null,
          languages: spokenLanguages.length > 0 ? spokenLanguages : null,
          languageLevels: spoken.values.languageLevels ?? null,
          countries: countries && countries.length > 0 ? countries : null,
          gender: gender || null,
          authorized: isFirstUser ? true : null, // First user is automatically authorized, others pending
          accountConfirmed: true,
          twoFactorStatus: totpCredentialData?.encryptedSecret ? "active" : null,
          ...kind.columns,
          createdAt: new Date(),
          updatedAt: new Date(),
        })
        .returning();
      if (held.value.length > 0) await writePersonSpecialties(tx, newUser.id, held.value);

      console.log(`✅ User created: ${newUser.id}`);
      console.log(`   Authorized: ${newUser.authorized}`);

      // Store TOTP credential if provided (from 2FA setup during signup)
      if (totpCredentialData?.encryptedSecret) {
        await tx.insert(totpCredentials).values({
          userId: newUser.id,
          encryptedSecret: totpCredentialData.encryptedSecret,
          encryptionIv: totpCredentialData.encryptionIv,
          encryptionTag: totpCredentialData.encryptionTag,
          isActive: true,
          isVerified: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
        console.log("✅ TOTP credential stored");
      }

      // Store passkey credential if provided
      if (passkeyCredentialData?.credentialId) {
        await tx.insert(passkeyCredentials).values({
          userId: newUser.id,
          credentialId: passkeyCredentialData.credentialId,
          publicKey: passkeyCredentialData.publicKey,
          counter: passkeyCredentialData.counter || 0,
          credentialDeviceType: passkeyCredentialData.credentialDeviceType,
          credentialBackedUp: passkeyCredentialData.credentialBackedUp,
          transports: passkeyCredentialData.transports || [],
          deviceName: passkeyCredentialData.deviceName || "Signup Device",
          aaguid: passkeyCredentialData.aaguid,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
        console.log("✅ Passkey credential stored");
      }

      // Create pending mission join requests for missions picked during signup.
      // Invalid/stale ids are silently filtered — signup must not fail over them.
      if (requestedMissionIds.length > 0) {
        const validMissions = await tx
          .select({ id: missions.id })
          .from(missions)
          .where(
            and(
              inArray(missions.id, requestedMissionIds),
              inArray(missions.status, ["planned", "active"]),
            ),
          );
        const joinable = validMissions.map((m) => m.id);
        if (joinable.length > 0) {
          await tx.insert(missionRequests).values(
            joinable.map((missionId) => ({
              userId: newUser.id,
              missionId,
              status: "pending" as const,
            })),
          );
          console.log(`✅ Created ${joinable.length} pending mission request(s)`);
        }
      }

      // Create user settings
      await tx.insert(userSettings).values({
        userId: newUser.id,
        // Preferences only — name/email/accountType/countries/languages/
        // doctorSpecialty all live on `users`, written just above.
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      console.log("✅ User settings created");

      // If first user, create admin record
      if (isFirstUser) {
        await tx.insert(admins).values({
          userId: newUser.id,
          firstName,
          lastName,
          email: email.toLowerCase(),
          adminStartDate: new Date(),
          createdAt: new Date(),
        });
        console.log("✅ Admin record created (first user)");
      }

      return newUser;
    });

    // 4b. Record agreement to the staff terms and privacy policy shown during
    // signup (version ids from /api/org/legal). Clients that don't send them
    // (older app builds with the text bundled) are recorded as such.
    {
      const sent = body?.agreements as Record<string, unknown> | undefined;
      const shown =
        sent && typeof sent === "object"
          ? {
              staff_terms: typeof sent.staff_terms === "string" ? sent.staff_terms : null,
              staff_privacy: typeof sent.staff_privacy === "string" ? sent.staff_privacy : null,
            }
          : { staff_terms: null, staff_privacy: null };
      const platform =
        sent?.platform === "ios" || sent?.platform === "android" || sent?.platform === "web"
          ? sent.platform
          : "unknown";
      // Awaited so a check right after signup sees what was agreed to.
      try {
        await recordStaffAgreements(result.id, shown, platform);
      } catch (err) {
        console.error("⚠️ Failed to record staff agreements:", err);
      }
    }

    // 5. Send welcome email (async, don't wait for it)
    sendWelcomeEmail(email, firstName, lastName, accountType).catch((err) => {
      console.error("⚠️ Failed to send welcome email:", err);
      // Don't fail the signup if email fails
    });

    // 6. Notify all admins of new user signup (only if not the first user)
    if (!isFirstUser) {
      notifyAdminsOfNewSignup({
        userId: result.id,
        firstName,
        lastName,
        email: email.toLowerCase(),
        accountType,
      }).catch((err) => {
        console.error("⚠️ Failed to notify admins of new signup:", err);
        // Don't fail the signup if notification fails
      });
    }

    console.log(`🎉 Signup successful (${accountType})`);
    if (isFirstUser) {
      console.log("👑 First user - Admin privileges granted automatically");
    }

    // Lets the signup form add the new account's first passkey or
    // authenticator right away (10 minutes, only while the account has none of
    // that kind; lib/secondStepSetup.ts). The field name is kept for released
    // apps.
    const passkeyRegistrationToken = signSecondStepSetupToken(result.id);

    return NextResponse.json(
      {
        message: "Signup successful",
        userId: result.id,
        isFirstUser,
        authorized: result.authorized,
        ...(passkeyRegistrationToken && { passkeyRegistrationToken }),
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("❌ Signup error:", error);

    // Provide more detailed error messages in development
    const isDev = process.env.NODE_ENV === "development";
    const errorMessage =
      error instanceof Error ? error.message : "Unknown error";

    return NextResponse.json(
      {
        message: `Error during signup${isDev ? ": " + errorMessage : ""}`,
        ...(isDev && {
          error: errorMessage,
          stack: error instanceof Error ? error.stack : undefined,
        }),
      },
      { status: 500 },
    );
  }
}
