// app/api/admin-signup/confirm-account/route.ts
// Finishes an invitation: password and profile. Nothing else is stored from the
// form; fields it doesn't know (security questions from an old browser tab
// among them) are ignored.

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq, and, gt } from "drizzle-orm";
import { ensureUserModels } from "@/utils/user-model-utils";
import bcrypt from "bcryptjs";
import { checkPersonSpecialties, writePersonSpecialties } from "@/lib/specialties/assign";
import { enumValueProblem } from "@/lib/enumField";

export async function POST(request: NextRequest) {
  try {
    const { token, password, userData } = await request.json();

    if (!token || !password) {
      return NextResponse.json(
        { error: "Token and password are required" },
        { status: 400 },
      );
    }

    if (password.length < 8) {
      return NextResponse.json(
        { error: "Password must be at least 8 characters long" },
        { status: 400 },
      );
    }

    // gender goes into an enum column: a value outside the database's list is a 400 that names
    // the field (lib/enumField.ts), not a 500. Not sent or empty leaves it as it is.
    const genderProblem = userData?.gender ? enumValueProblem("gender", userData.gender, users.gender) : null;
    if (genderProblem) {
      return NextResponse.json({ error: genderProblem, field: "gender" }, { status: 400 });
    }

    // Find user with valid confirmation token
    const [user] = await db
      .select()
      .from(users)
      .where(
        and(
          eq(users.confirmationToken, token),
          gt(users.confirmationTokenExpiry, new Date()),
          eq(users.isAdminCreated, true),
          eq(users.accountConfirmed, false),
        ),
      )
      .limit(1);

    if (!user) {
      return NextResponse.json(
        { error: "Invalid or expired token" },
        { status: 400 },
      );
    }

    // Check if session has expired (user must complete form within time limit after verification)
    if (user.tokenSessionExpiry && new Date() > user.tokenSessionExpiry) {
      return NextResponse.json(
        {
          error:
            "Session expired. Please request a new verification code from your administrator.",
        },
        { status: 401 },
      );
    }

    // Which specialties the account may hold (lib/specialties/assign.ts).
    const held = userData?.doctorSpecialty
      ? await checkPersonSpecialties(db, user.id, userData.doctorSpecialty)
      : null;
    if (held && !held.ok) {
      return NextResponse.json({ error: held.message, code: held.code }, { status: 400 });
    }

    // Hash the password
    const hashedPassword = await bcrypt.hash(password, 12);

    // Prepare update data
    const updateData: any = {
      password: hashedPassword,
      accountConfirmed: true,
      confirmationToken: null,
      confirmationTokenExpiry: null,
      tokenSessionExpiry: null, // Clear session expiry after successful confirmation
      updatedAt: new Date(),
    };

    // Update user data if provided
    if (userData) {
      if (userData.firstName) updateData.firstName = userData.firstName;
      if (userData.lastName) updateData.lastName = userData.lastName;
      if (userData.email) updateData.email = userData.email;
      if (userData.dob) updateData.dob = new Date(userData.dob);
      if (userData.gender) updateData.gender = userData.gender;
    }

    // Update user
    await db.transaction(async (tx) => {
      if (held?.ok) await writePersonSpecialties(tx, user.id, held.value);
      await tx.update(users).set(updateData).where(eq(users.id, user.id));
    });

    // Backstop for users created before admin create-user initialised these.
    // Idempotent — creates the settings/messages rows only if missing.
    try {
      await ensureUserModels(user.id);
    } catch (settingsError) {
      console.error(
        `Failed to ensure user models for confirmed user ${user.id}:`,
        settingsError,
      );
    }

    return NextResponse.json({
      success: true,
      message: "Account confirmed successfully",
    });
  } catch (error) {
    console.error("Account confirmation error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
