// apps/web/app/api/user/[id]/route.ts
import { type NextRequest, NextResponse } from "next/server";
import { sessionEndReason, verifySessionFromRequest } from "@/lib/dal";
import { missionIdsExtra } from "@/lib/missions/membership";
import { missionIdsForSetup } from "@/lib/demo/setupMissions";
import { isSiteAsset } from "@/lib/profile/imageUrl";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { db } from "@/db/connection";
import { users, userProfileLogs, userProfileUpdateRequests, userSettings } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { Languages } from "@/data/languages.enum";
import { languagesUpdate } from "@/lib/profile/knownLanguages";
import { storageService } from "@/lib/storage";
import {
  ADMIN_APPROVAL_REQUIRED,
  DOCTOR_NEEDS_A_SPECIALTY,
  LAST_SPECIALTY_MESSAGE,
  PROVIDER_KIND_NEEDS_ADMIN,
  sessionEndCode,
  closedAsAsked,
  providerKindFieldsAsked,
  providerKindRequestMet,
  providerKindRequestValue,
  removesLastSpecialty,
  type ProfileLogChange,
  type StoredAccountType,
} from "@firstline/shared/user";
import {
  checkGender,
  checkStoredValue,
  closedLogChange,
  gatedChangesAllowed,
  gatedChangesIn,
  supersededRequestUpdate,
  type RequestedProfileField,
} from "@/lib/profile/adminGatedChanges";
import { demoBlocked } from "@/lib/demo/http";
import { isAnotherVisitorsAccount, isSeededAccount } from "@/lib/demo/visitorTargets";
import { personSpecialtiesExtra } from "@/lib/specialties/read";
import { checkPersonSpecialties, writePersonSpecialties } from "@/lib/specialties/assign";
import {
  PROVIDER_KIND_WITH,
  checkProviderKind,
  heldKindOfRow,
  providerKindFields,
  providerKindLogChanges,
  requestFieldsClosedBy,
} from "@/lib/providerKinds/statement";

interface UpdateUserData {
  firstName?: string;
  lastName?: string;
  gender?: "Male" | "Female" | null;
  dob?: string;
  countries?: string[];
  languages?: string[];
  languageLevels?: unknown;
  doctorSpecialty?: string[];
  accountType?: string;
  removeSpecialty?: string;
  userLanguage?: string;
  googleId?: string;
  googleEmail?: string;
  googleImage?: string;
  // The kind of care provider (its key), the profession in the person's own words, the stage.
  providerKind?: unknown;
  providerKindOther?: unknown;
  trainingStage?: unknown;
}

/** What GET returns: the profile the web and phone profile screens show. */
const PROFILE_COLUMNS = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  accountType: true,
  doctorSpecialty: true,
  languages: true,
  languageLevels: true,
  countries: true,
  gender: true,
  dob: true,
  image: true,
  medicalLicense: true,
  medicalLicenses: true,
  authorized: true,
  approvalDate: true,
  accountConfirmed: true,
  twoFactorStatus: true,
  // With the kind of care provider (read beside them): what the person stated about themselves.
  providerKindOther: true,
  trainingStage: true,
  createdAt: true,
  updatedAt: true,
} as const;
/**
 * The same without the specialties, which are read from their own tables. `missions` is added
 * to the answer from lib/missions/membership.ts.
 */
const { doctorSpecialty: _specialties, ...STORED_PROFILE_COLUMNS } = PROFILE_COLUMNS;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const userId = request.nextUrl.pathname.split("/").pop();

  // Support both NextAuth sessions (web) and JWT tokens (mobile)
  // Authentication using DAL
  const session = await verifySessionFromRequest(request);

  if (!session) {
    // The phone asks this route whether its session still holds: say why it doesn't,
    // from the presented session's own account (never the id in the URL).
    const reason = await sessionEndReason(request);
    return NextResponse.json(
      reason
        ? {
            error: "Unauthorized",
            // APP_TOO_OLD for too_old; a staff session's own code (SIGNED_OUT,
            // ENDED_BY_ADMIN, ...) when its session ended.
            code: sessionEndCode(reason),
          }
        : { error: "Unauthorized" },
      { status: 401 },
    );
  }

  const isOwnProfile = session.userId === userId;
  const isAdmin = session.isAdmin === true;

  if (!isOwnProfile && !isAdmin) {
    return NextResponse.json(
      { error: "Unauthorized access to another user's profile" },
      { status: 403 },
    );
  }

  try {
    // Profile fields only: reset codes, links and tokens stay on the server.
    const existingUser = await db.query.users.findFirst({
      where: eq(users.id, userId as string),
      columns: STORED_PROFILE_COLUMNS,
      // Specialties and missions from their own tables (lib/missions/membership.ts).
      extras: { ...personSpecialtiesExtra(), ...missionIdsExtra() },
      // The phone re-reads its rights (admin flag included) from this answer.
      with: { admin: { columns: { userId: true } }, ...PROVIDER_KIND_WITH },
    });
    // A demo answers another visitor's own account like a missing one.
    if (!existingUser || (!isOwnProfile && (await isAnotherVisitorsAccount(session.userId, userId)))) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const safeUser: Record<string, unknown> & { image?: string | null } = {};
    for (const key of Object.keys(PROFILE_COLUMNS)) {
      safeUser[key] = (existingUser as Record<string, unknown>)[key] ?? null;
    }
    safeUser.isAdmin = !!(existingUser as { admin?: unknown }).admin;
    // A telehealth demo visitor's lists leave the seeded surgical missions out (lib/demo/setupMissions.ts).
    safeUser.missions = await missionIdsForSetup((existingUser as { missions?: string[] | null }).missions ?? [], session);
    // The kind of care provider and stage of training the person stated; all null: not stated.
    Object.assign(safeUser, providerKindFields(heldKindOfRow(existingUser)));

    // Sign image URL if it's a storage path (the app's own /assets/ pictures are shown as they are)
    if (
      safeUser.image &&
      !safeUser.image.startsWith("http") &&
      !isSiteAsset(safeUser.image)
    ) {
      try {
        safeUser.image = await storageService.getSignedUrl(
          safeUser.image,
          86400,
        ); // 24 hours
      } catch (e) {
        console.error("Failed to sign image url", e);
      }
    }

    return NextResponse.json(safeUser);
  } catch (error) {
    console.error("Error fetching user:", error);
    return NextResponse.json(
      { error: `Error Getting User ${error}` },
      { status: 500 },
    );
  }
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const userId = request.nextUrl.pathname.split("/").pop();

  // Support both NextAuth sessions (web) and JWT tokens (mobile)
  // Authentication using DAL
  const session = await verifySessionFromRequest(request);

  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const isOwnProfile = session.userId === userId;
  const isAdmin = session.isAdmin === true;

  if (!isOwnProfile && !isAdmin) {
    console.log(
      "❌ [PATCH /api/user/[id]] Authorization failed: not own profile and not admin",
    );
    return NextResponse.json(
      { error: "Unauthorized access to modify another user's profile" },
      { status: 403 },
    );
  }

  const {
    firstName,
    lastName,
    gender,
    dob,
    countries,
    languages,
    languageLevels,
    doctorSpecialty,
    accountType,
    removeSpecialty,
    userLanguage,
    googleId,
    googleEmail,
    googleImage,
    providerKind,
    providerKindOther,
    trainingStage,
  }: UpdateUserData = await request.json();

  try {
    const existingUser = await db.query.users.findFirst({
      where: eq(users.id, userId as string),
      extras: personSpecialtiesExtra(),
      with: PROVIDER_KIND_WITH,
    });
    // A demo answers another visitor's own account like a missing one.
    if (!existingUser || (!isOwnProfile && (await isAnotherVisitorsAccount(session.userId, userId)))) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    // Account type and specialties: an admin changes them; anyone else sends a request
    // (POST /api/profile-update-requests) that an admin approves. The one exception: a person
    // may remove their own specialties. Nothing is written when a non-admin's body asks for
    // anything else, so the other fields don't half-save either.
    const gated = gatedChangesIn(
      { accountType, doctorSpecialty, removeSpecialty },
      existingUser,
    );
    if (gated.length > 0 && !gatedChangesAllowed(gated, { isAdmin, isOwnProfile })) {
      return NextResponse.json(
        {
          error:
            "Account type and specialties are changed by an admin. Send a change request instead.",
          code: ADMIN_APPROVAL_REQUIRED,
          fields: gated.map((g) => g.field),
        },
        { status: 403 },
      );
    }
    // A kind of care provider and a stage of training: an admin sets them; anyone else sends a
    // request, as above. A body without the three fields (every build before them) reads
    // nothing here and changes nothing.
    const kindSent = { providerKind, providerKindOther, trainingStage };
    const kindIsSent = providerKind !== undefined || providerKindOther !== undefined || trainingStage !== undefined;
    const kindAsked = kindIsSent ? providerKindFieldsAsked(kindSent, heldKindOfRow(existingUser)) : [];
    if (kindAsked.length > 0 && !isAdmin) {
      return NextResponse.json(
        { error: PROVIDER_KIND_NEEDS_ADMIN, code: ADMIN_APPROVAL_REQUIRED, fields: kindAsked },
        { status: 403 },
      );
    }
    // On a demo, seeded staff keep their account type and specialties: a visitor changes only
    // their own account. Everywhere else this check doesn't run.
    if (gated.length > 0 && (await isSeededAccount(userId))) return demoBlocked();
    // The same for their kind of care provider and stage.
    if (kindAsked.length > 0 && (await isSeededAccount(userId))) return demoBlocked();
    const gatedValues: Partial<Record<"accountType" | "doctorSpecialty", unknown>> = {};
    for (const change of gated) {
      // Specialties: what this person may hold (lib/specialties/assign.ts).
      const checked =
        change.field === "doctorSpecialty"
          ? await checkPersonSpecialties(db, userId as string, change.requested, { ownSetup: true })
          : checkStoredValue(change.field, change.requested);
      if (!checked.ok) {
        return NextResponse.json({ error: checked.message }, { status: 400 });
      }
      gatedValues[change.field] = checked.value;
    }
    // A Doctor account keeps at least one specialty, for admins too, unless the same save
    // changes the account type away from Doctor.
    if (
      gatedValues.doctorSpecialty !== undefined &&
      removesLastSpecialty(
        gatedValues.accountType ?? existingUser.accountType,
        existingUser.doctorSpecialty,
        gatedValues.doctorSpecialty,
      )
    ) {
      return NextResponse.json(
        { error: LAST_SPECIALTY_MESSAGE, code: DOCTOR_NEEDS_A_SPECIALTY },
        { status: 400 },
      );
    }

    // The kind and stage this account may be given (lib/providerKinds/statement.ts).
    const kind =
      kindAsked.length > 0
        ? await checkProviderKind(db, {
            userId: userId as string,
            accountType: gatedValues.accountType ?? existingUser.accountType,
            sent: kindSent,
          })
        : null;
    if (kind && !kind.ok) {
      return NextResponse.json({ error: kind.message, code: kind.code }, { status: 400 });
    }
    const kindChange = kind?.changed ? kind : null;

    const changes: Array<{ field: string; oldValue: any; newValue: any }> = [];

    const newValues: Partial<typeof users.$inferInsert> = {};

    if (firstName !== undefined && firstName !== existingUser.firstName) {
      changes.push({
        field: "firstName",
        oldValue: existingUser.firstName,
        newValue: firstName,
      });
      newValues.firstName = firstName;
    }
    if (lastName !== undefined && lastName !== existingUser.lastName) {
      changes.push({
        field: "lastName",
        oldValue: existingUser.lastName,
        newValue: lastName,
      });
      newValues.lastName = lastName;
    }
    if (gender !== undefined && gender !== existingUser.gender) {
      const checked = checkGender(gender);
      if (!checked.ok) {
        return NextResponse.json({ error: checked.message }, { status: 400 });
      }
      if (checked.value !== existingUser.gender) {
        changes.push({
          field: "gender",
          oldValue: existingUser.gender,
          newValue: checked.value,
        });
        newValues.gender = checked.value as "Male" | "Female" | null;
      }
    }
    if (dob !== undefined) {
      const newDate = dob ? new Date(dob) : null;
      const oldDate = existingUser.dob;
      if (newDate?.toISOString() !== oldDate?.toISOString()) {
        changes.push({ field: "dob", oldValue: oldDate, newValue: newDate });
        newValues.dob = newDate as any;
      }
    }
    if (countries !== undefined) {
      const oldCountries = existingUser.countries || [];
      if (JSON.stringify(countries) !== JSON.stringify(oldCountries)) {
        changes.push({
          field: "countries",
          oldValue: oldCountries,
          newValue: countries,
        });
        newValues.countries = countries as any;
      }
    }
    // Languages and their levels (lib/profile/knownLanguages.ts): listed names plus the values
    // the person already has; levels for listed languages only. Not gated: no request needed.
    if (languages !== undefined || languageLevels !== undefined) {
      const spoken = languagesUpdate(
        { languages: existingUser.languages, languageLevels: existingUser.languageLevels },
        { languages, languageLevels },
      );
      if (!spoken.ok) {
        return NextResponse.json({ error: spoken.message }, { status: 400 });
      }
      changes.push(...spoken.changes);
      Object.assign(newValues, spoken.values);
    }
    if (
      userLanguage &&
      Object.values(Languages).includes(userLanguage as Languages)
    ) {
      const existing = new Set(existingUser.languages || []);
      if (!existing.has(userLanguage)) {
        const updated = [...existing, userLanguage];
        changes.push({
          field: "languages",
          oldValue: existingUser.languages,
          newValue: updated,
        });
        newValues.languages = updated as any;
      }
    }
    for (const change of gated) {
      changes.push({
        field: change.field,
        oldValue: change.oldValue,
        newValue: gatedValues[change.field],
      });
      if (change.field === "accountType") {
        newValues.accountType = gatedValues.accountType as StoredAccountType;
      }
    }
    if (kindChange) {
      changes.push(...providerKindLogChanges(kindChange.held, kindChange.value));
      Object.assign(newValues, kindChange.columns);
    }
    // The open requests an admin's change closes: field by field, the value it now holds, and
    // whether that is what a request asked for.
    const closes: Array<{ field: RequestedProfileField; value: unknown; asAsked: (asked: unknown) => boolean }> = [
      ...gated.map((change) => ({
        field: change.field,
        value: gatedValues[change.field],
        asAsked: (asked: unknown) => closedAsAsked(change.field, asked, gatedValues[change.field]),
      })),
      ...(kindChange
        ? requestFieldsClosedBy(kindChange.held, kindChange.value).map((field) => ({
            field,
            value: providerKindRequestValue(field, kindChange.value),
            asAsked: (asked: unknown) => providerKindRequestMet(field, asked, kindChange.value),
          }))
        : []),
    ];

    if (changes.length > 0) {
      // An admin's direct change of a field closes that person's open request for it.
      const admin =
        isAdmin && closes.length > 0
          ? await db.query.users.findFirst({
              where: eq(users.id, session.userId),
              columns: { email: true, firstName: true, lastName: true },
            })
          : null;

      await db.transaction(async (tx) => {
        if (gatedValues.doctorSpecialty !== undefined) {
          await writePersonSpecialties(tx, userId as string, gatedValues.doctorSpecialty as string[]);
        }
        await tx
          .update(users)
          .set({ ...newValues, updatedAt: new Date() })
          .where(eq(users.id, userId as string));

        const closings: ProfileLogChange[] = [];
        if (isAdmin) {
          for (const change of closes) {
            const value = change.value;
            const open = await tx
              .select({
                id: userProfileUpdateRequests.id,
                requestedValue: userProfileUpdateRequests.requestedValue,
              })
              .from(userProfileUpdateRequests)
              .where(
                and(
                  eq(userProfileUpdateRequests.userId, userId as string),
                  eq(userProfileUpdateRequests.fieldName, change.field),
                  eq(userProfileUpdateRequests.status, "pending"),
                ),
              );
            for (const request of open) {
              const closed = await tx
                .update(userProfileUpdateRequests)
                .set(
                  supersededRequestUpdate({
                    adminId: session.userId,
                    admin,
                    closedMatch: change.asAsked(request.requestedValue),
                  }),
                )
                .where(
                  and(
                    eq(userProfileUpdateRequests.id, request.id),
                    eq(userProfileUpdateRequests.status, "pending"),
                  ),
                )
                .returning({ id: userProfileUpdateRequests.id });
              if (Array.isArray(closed) && closed.length === 0) continue;
              closings.push(
                closedLogChange({
                  field: change.field,
                  value,
                  requestedValue: request.requestedValue,
                  requestId: request.id,
                  decision: "superseded",
                }),
              );
            }
          }
        }

        await tx.insert(userProfileLogs).values({
          userId: userId as string,
          changedBy: session.userId, // Use the authenticated user's ID
          changes: [...changes, ...closings],
          // An admin's change of account type or specialties counts as an admin action even
          // on their own profile: only admins can make it.
          isAdminAction: isAdmin && (!isOwnProfile || closes.length > 0),
        });

        // No settings mirror to maintain: accountType, countries and languages
        // are written to `users` above, which now owns them outright.
      });
    }

    const updated = await db.query.users.findFirst({
      where: eq(users.id, userId as string),
      extras: personSpecialtiesExtra(),
      with: PROVIDER_KIND_WITH,
    });
    const responseData = {
      id: updated?.id,
      firstName: updated?.firstName,
      lastName: updated?.lastName,
      gender: updated?.gender,
      dob: updated?.dob,
      countries: updated?.countries,
      languages: updated?.languages,
      languageLevels: updated?.languageLevels ?? null,
      doctorSpecialty: updated?.doctorSpecialty,
      accountType: updated?.accountType,
      ...providerKindFields(heldKindOfRow(updated)),
    };

    return NextResponse.json(responseData);
  } catch (error) {
    console.error("Error updating user:", error);
    return NextResponse.json(
      { error: `Error Updating User: ${error}` },
      { status: 500 },
    );
  }
}
