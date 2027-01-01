// app/api/admin/POST/create-user/route.ts

export const dynamic = "force-dynamic";

import { SPECIALTY_INPUT_REFUSED, specialtyInputWithinCap } from "@/lib/specialties/inputCap";
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/org/http";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { ensureUserModels } from "@/utils/user-model-utils";
import { randomHexCode } from "@/lib/randomCodes";
import {
  type StoredAccountType,
  STORED_ACCOUNT_TYPES,
  isClinician,
  isStoredAccountType,
  isTriage,
} from "@firstline/shared/user";
import { checkPersonSpecialties, writePersonSpecialties } from "@/lib/specialties/assign";
import { checkProviderKind } from "@/lib/providerKinds/statement";
import { newAccountLanguages } from "@/lib/profile/knownLanguages";
import { enumValueProblem } from "@/lib/enumField";
import { dateFieldProblem, readDateField } from "@/lib/validation";

interface CreateUserRequest {
  accountType: StoredAccountType;
  email: string;
  firstName: string;
  lastName: string;
  dob?: string;
  doctorSpecialty?: string[];
  languages?: string[];
  languageLevels?: unknown;
  gender: "Male" | "Female";
  countries?: string[];
  // The person's kind of care provider and stage of training, when the admin knows them.
  providerKind?: unknown;
  providerKindOther?: unknown;
  trainingStage?: unknown;
}

export async function POST(request: NextRequest) {
  try {
    // Verify admin access
    const session = await requireAdmin(request);
    if (session instanceof NextResponse) return session;

    // Parse request body
    const {
      accountType,
      email,
      firstName,
      lastName,
      dob,
      doctorSpecialty,
      languages,
      languageLevels,
      gender,
      countries,
      providerKind,
      providerKindOther,
      trainingStage,
    }: CreateUserRequest = await request.json();

    // Validate required fields
    if (!accountType || !email || !firstName || !lastName || !gender) {
      return NextResponse.json(
        {
          message:
            "Missing required fields: accountType, email, firstName, lastName, gender",
        },
        { status: 400 },
      );
    }

    // gender goes into an enum column: a value outside the database's list is a 400 that names
    // the field (lib/enumField.ts), not a 500.
    const genderProblem = enumValueProblem("gender", gender, users.gender);
    if (genderProblem) {
      return NextResponse.json({ message: genderProblem, field: "gender" }, { status: 400 });
    }

    // dob goes into a date column: text that is not a date is a 400 that names the field,
    // not Invalid Date and a 500.
    const dobDate = readDateField(dob);
    if (dobDate === "invalid") {
      return NextResponse.json({ message: dateFieldProblem("dob"), field: "dob" }, { status: 400 });
    }

    // A ceiling on the specialty names sent, before anything is looked up; which names the
    // account may hold is checked below.
    if (!specialtyInputWithinCap(doctorSpecialty)) {
      return NextResponse.json({ message: SPECIALTY_INPUT_REFUSED }, { status: 400 });
    }

    // Validate account type specific fields
    if (
      isClinician(accountType) &&
      (!doctorSpecialty || doctorSpecialty.length === 0)
    ) {
      return NextResponse.json(
        { message: "A specialty is required for Clinician accounts" },
        { status: 400 },
      );
    }

    if (isTriage(accountType) && (!languages || languages.length === 0)) {
      return NextResponse.json(
        { message: "Languages are required for Triage accounts" },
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

    // Check if user already exists
    const [existingUser] = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (existingUser) {
      return NextResponse.json(
        { message: "User with this email already exists" },
        { status: 409 },
      );
    }

    // Generate verification code for account setup
    const verificationCode = randomHexCode(3);
    const verificationCodeExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

    // Get admin user ID for tracking
    const adminUserId = session.userId as string;
    const adminEmail = session.email as string;
    const adminName =
      `${session.firstName || ""} ${session.lastName || ""}`.trim();

    // Create user data object
    const userData: any = {
      firstName,
      lastName,
      email,
      accountType,
      gender,
      authorized: true, // Admin-created users are pre-authorized
      approvalDate: new Date(),
      verificationCode,
      verificationCodeExpiry,
      isAdminCreated: true, // Mark as admin-created for tracking
      accountConfirmed: false, // User needs to confirm account during signup
      // HIPAA compliance tracking
      adminCreatedBy: {
        adminId: adminUserId,
        adminEmail: adminEmail,
        adminName: adminName,
        createdAt: new Date(),
      },
      adminCreatedDate: new Date(),
    };

    // Add dob if provided
    if (dobDate) {
      userData.dob = dobDate;
    }

    // Add account-specific fields. Which specialties the account may hold:
    // lib/specialties/assign.ts.
    const held =
      isClinician(accountType) && doctorSpecialty
        ? await checkPersonSpecialties(db, null, doctorSpecialty)
        : null;
    if (held && !held.ok) {
      return NextResponse.json({ message: held.message, code: held.code }, { status: 400 });
    }
    // The kind of care provider and stage, both optional (lib/providerKinds/statement.ts).
    const kind = await checkProviderKind(db, {
      userId: null,
      accountType,
      sent: { providerKind, providerKindOther, trainingStage },
    });
    if (!kind.ok) {
      return NextResponse.json({ message: kind.message, code: kind.code }, { status: 400 });
    }
    Object.assign(userData, kind.columns);
    // Languages and their levels (lib/profile/knownLanguages.ts): listed names, three levels.
    if (languages || languageLevels) {
      const spoken = newAccountLanguages({ languages: languages ?? [], languageLevels });
      if (!spoken.ok) {
        return NextResponse.json({ message: spoken.message }, { status: 400 });
      }
      userData.languages = spoken.values.languages ?? [];
      userData.languageLevels = spoken.values.languageLevels ?? null;
    }
    if (countries) {
      userData.countries = countries;
    }

    // Create the user
    const [newUser] = await db.transaction(async (tx) => {
      const made = await tx.insert(users).values(userData).returning();
      if (held?.ok) await writePersonSpecialties(tx, made[0].id, held.value);
      return made;
    });

    // Every other creation path (signup) also creates the user_settings and
    // user_messages rows. Without them the session hydrates `countries` and
    // `languages` as empty, because auth.ts reads those from user_settings.
    // Non-fatal: the user row is already committed, and ensureUserModels is
    // idempotent, so a failure here self-heals on account confirmation.
    let settingsWarning: string | undefined;
    try {
      await ensureUserModels(newUser.id);
    } catch (settingsError) {
      settingsWarning =
        "User created, but their settings row could not be initialised.";
      console.error(
        `Failed to create user models for admin-created user ${newUser.id}:`,
        settingsError,
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: "User created successfully",
        userId: newUser.id,
        ...(settingsWarning ? { warning: settingsWarning } : {}),
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Error creating user:", error);

    if (error instanceof Error) {
      // Handle specific database errors
      if (
        error.message.includes("unique") ||
        error.message.includes("duplicate")
      ) {
        return NextResponse.json(
          { message: "User with this email already exists" },
          { status: 409 },
        );
      }

      return NextResponse.json(
        { message: `Error creating user: ${error.message}` },
        { status: 500 },
      );
    }

    return NextResponse.json(
      { message: "Internal server error" },
      { status: 500 },
    );
  }
}
