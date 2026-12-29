// app/api/admin/get-medical-license/route.ts
//
// A user's medical licences with signed URLs, for the admin licence modal and
// the user's own profile. Only the licence holder or an admin gets them; anyone
// else gets the same 404 as an unknown user (as the media routes do).

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { storageService } from "@/lib/storage";
import { resolveS3Key } from "@/lib/storage/mediaProxy";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { isAnotherVisitorsAccount } from "@/lib/demo/visitorTargets";

/** 30 minutes for viewing. Signed by storageService (bare host or full URL endpoint). */
const LICENSE_URL_TTL_SECONDS = 1800;

function signLicense(filePath: string): Promise<string> {
  return storageService.getSignedUrl(
    resolveS3Key(filePath, process.env.OBJECT_STORAGE_BUCKET),
    LICENSE_URL_TTL_SECONDS,
  );
}

export async function GET(req: NextRequest) {
  // Authentication using DAL
  const session = await verifySessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get("userId");

    if (!userId) {
      return NextResponse.json(
        { error: "Missing userId parameter" },
        { status: 400 },
      );
    }

    if (!session.isAdmin && session.userId !== userId) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    // A demo answers another visitor's own account like a missing one.
    if (session.userId !== userId && (await isAnotherVisitorsAccount(session.userId, userId))) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    // Find the user
    console.log(`Looking for user with ID: ${userId}`);
    const [user] = await db
      .select({
        id: users.id,
        firstName: users.firstName,
        lastName: users.lastName,
        accountType: users.accountType,
        medicalLicense: users.medicalLicense,
        medicalLicenses: users.medicalLicenses,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!user) {
      console.log(`User not found with ID: ${userId}`);
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    console.log(
      `Found user ${user.id}, accountType: ${user.accountType}`,
    );

    // Check for both old and new license formats
    const hasOldLicense = user.medicalLicense;
    const hasNewLicenses =
      user.medicalLicenses &&
      Array.isArray(user.medicalLicenses) &&
      user.medicalLicenses.length > 0;

    console.log(
      `License check - hasOldLicense: ${!!hasOldLicense}, hasNewLicenses: ${hasNewLicenses}, newLicensesCount: ${user.medicalLicenses?.length || 0}`,
    );

    if (!hasOldLicense && !hasNewLicenses) {
      console.log(`User has no medical licenses`);
      return NextResponse.json(
        { error: "User has no medical licenses" },
        { status: 404 },
      );
    }

    const licenses = [];

    // Helper function to infer mimeType from file path
    const inferMimeType = (filePath: string): string | undefined => {
      const lowerPath = filePath.toLowerCase();
      if (lowerPath.endsWith('.pdf')) return 'application/pdf';
      if (lowerPath.match(/\.(jpg|jpeg)$/)) return 'image/jpeg';
      if (lowerPath.endsWith('.png')) return 'image/png';
      return undefined;
    };

    // Handle new format (multiple licenses with specialties)
    if (hasNewLicenses && user.medicalLicenses) {
      for (const license of user.medicalLicenses) {
        try {
          const filePath = license.licenseUrl;
          const signedUrl = await signLicense(filePath);

          // Use stored mimeType or infer from file path for backwards compatibility
          const mimeType = license.mimeType || inferMimeType(filePath);

          licenses.push({
            specialty: license.specialty,
            signedUrl,
            uploadedAt: license.uploadedAt,
            mimeType,
          });
        } catch (error) {
          console.error(
            `Error generating signed URL for license ${license.specialty}:`,
            error,
          );
          // Continue with other licenses even if one fails
        }
      }
    }

    // Handle old format (single license) for backward compatibility
    if (hasOldLicense && licenses.length === 0 && user.medicalLicense) {
      try {
        const filePath = user.medicalLicense;
        const signedUrl = await signLicense(filePath);

        licenses.push({
          specialty: "General", // Default specialty for old format
          signedUrl,
          uploadedAt: null,
          mimeType: inferMimeType(filePath),
        });
      } catch (error) {
        console.error("Error generating signed URL for legacy license:", error);
      }
    }

    if (licenses.length === 0) {
      return NextResponse.json(
        { error: "Failed to generate signed URLs for medical licenses" },
        { status: 500 },
      );
    }

    console.log(
      `Generated signed URLs for ${licenses.length} medical license(s)`,
    );

    return NextResponse.json(
      {
        licenses,
        // The licence holder (the modal's title and download names), not the caller.
        userId: user.id,
        userName: [user.firstName, user.lastName].filter(Boolean).join(" "),
        accountType: user.accountType,
      },
      { status: 200 },
    );
  } catch (error: any) {
    console.error(
      "Error generating medical license signed URL:",
      error.message,
    );
    return NextResponse.json(
      { error: "Failed to generate signed URL" },
      { status: 500 },
    );
  }
}
