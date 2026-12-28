// apps/web/app/api/upload-license/route.ts

import { NextRequest, NextResponse } from "next/server";
import { demoBlockForUpload } from "@/lib/demo/uploadGate";
import { verifySessionFromRequest } from "@/lib/dal";
import { isAccountId, licenseUploadGrant } from "@/lib/licenseUploadAccess";
import { storageService } from "@/lib/storage";
import { UPLOAD_TAKES, checkUploadedFile, uploadBody } from "@/lib/storage/fileRules";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { demoBlockedResponse } from "@/lib/demo/http";
import { personSpecialtyNames } from "@/lib/specialties/read";

/**
 * POST /api/upload-license
 *
 * Uploads a medical license file to RustFS object storage and saves metadata to database.
 * Supports PDF and image file types.
 *
 * Accepted from the account's own signed-in session, from an admin, and from
 * the sign-up step right after the account was made (it has no session yet,
 * so the route is public in proxy.ts). The rule is lib/licenseUploadAccess.ts.
 *
 * Uses the shared StorageService for consistent upload handling.
 * See: apps/web/lib/storage/storage-service.ts
 *
 * @body FormData with 'file', 'firstName', 'lastName', 'specialty', and 'userId' fields
 * @returns File path, signed URL (7 days expiry), and metadata
 *
 * @example
 * curl -X POST http://localhost:3000/api/upload-license \
 *   -F "file=@license.pdf" \
 *   -F "firstName=John" \
 *   -F "lastName=Doe" \
 *   -F "specialty=Cardiology" \
 *   -F "userId=user123"
 *
 * Response:
 * {
 *   "filePath": "dev/medical_license/{userId}/cardiology/2024-01-15T10-30-00-license.pdf",
 *   "signedUrl": "https://emr.example.org/api/media/file/<ticket>/<name>",
 *   "fileName": "license.pdf",
 *   "fileSize": 12345,
 *   "contentType": "application/pdf",
 *   "fileType": "application/pdf"
 * }
 */
const MAX_LICENSE_BYTES = 10 * 1024 * 1024; // 10MB
const LICENSE_TOO_LARGE = "File size too large. Maximum size is 10MB.";
const LICENSE_WRONG_TYPE = "Invalid file type. Only PDF, PNG, and JPG files are allowed.";

export async function POST(req: NextRequest) {
  const demoBlock = await demoBlockForUpload(req);
  if (demoBlock) return demoBlock;
  try {
    // Parse form data, reading no more of the request than one licence file needs.
    const upload = await uploadBody(req, { maxBytes: MAX_LICENSE_BYTES, tooLargeMessage: LICENSE_TOO_LARGE });
    if (!upload.ok) {
      return NextResponse.json({ error: upload.message }, { status: 400 });
    }
    const formData = await upload.body.formData();
    const file = formData.get("file") as File | null;
    const firstName = formData.get("firstName") as string | null;
    const lastName = formData.get("lastName") as string | null;
    const specialty = formData.get("specialty") as string | null;
    const userId = formData.get("userId") as string | null;

    // Validate required fields
    if (!file) {
      return NextResponse.json({ error: "File is missing" }, { status: 400 });
    }

    if (!firstName || !lastName) {
      return NextResponse.json(
        { error: "First name and last name are required" },
        { status: 400 },
      );
    }

    if (!specialty) {
      return NextResponse.json(
        { error: "Specialty is required" },
        { status: 400 },
      );
    }

    if (!userId) {
      return NextResponse.json(
        { error: "User ID is required" },
        { status: 400 },
      );
    }

    // Validate file type - allow PDF and images
    const allowedTypes = [
      "application/pdf",
      "image/png",
      "image/jpeg",
      "image/jpg",
    ];
    if (!allowedTypes.includes(file.type)) {
      return NextResponse.json({ error: LICENSE_WRONG_TYPE }, { status: 400 });
    }

    // Check file size - limit to 10MB
    if (file.size > MAX_LICENSE_BYTES) {
      return NextResponse.json({ error: LICENSE_TOO_LARGE }, { status: 400 });
    }

    // The type is read from the file's content. What the client stated is not stored.
    const checked = await checkUploadedFile(file, UPLOAD_TAKES.photoOrPdf);
    if (!checked.ok) {
      return NextResponse.json({ error: LICENSE_WRONG_TYPE }, { status: 400 });
    }

    // Who is this file for, and may this caller add it? Decided before
    // anything is stored.
    const caller = await verifySessionFromRequest(req);
    const [account] = isAccountId(userId)
      ? await db
          .select({
            id: users.id,
            accountType: users.accountType,
            authorized: users.authorized,
            isAdminCreated: users.isAdminCreated,
            createdAt: users.createdAt,
            lastLogin: users.lastLogin,
            doctorSpecialty: personSpecialtyNames(),
            medicalLicenses: users.medicalLicenses,
          })
          .from(users)
          .where(eq(users.id, userId))
          .limit(1)
      : [];
    const grant = licenseUploadGrant(caller, account ?? null, specialty);
    if (!grant) {
      if (caller?.isAdmin && !account) {
        return NextResponse.json({ error: "User not found" }, { status: 404 });
      }
      return NextResponse.json(
        { error: "A license can't be uploaded for this account from here." },
        { status: 403 },
      );
    }

    // Clean specialty name for folder (remove spaces, special chars)
    const cleanSpecialty = specialty
      .replace(/[^a-zA-Z0-9]/g, "_")
      .toLowerCase();

    // Build base path for medical licenses
    // Format: medical_license/{userId}/{specialty}
    // The user id leads so the storage key itself names the owner — the admin
    // storage browser resolves ownership from the key's scope segment. Legacy
    // keys (medical_license/{specialty}/...) resolve via reverse lookup on
    // users.medicalLicenses instead.
    // Environment prefix (dev/staging/prod) is added automatically by storage service
    const sanitizedUserId = userId.replace(/[^a-zA-Z0-9_-]/g, "");
    const basePath = `medical_license/${sanitizedUserId}/${cleanSpecialty}`;

    // Upload using shared storage service
    // This handles:
    // - Environment prefixing (dev/staging/prod)
    // - File name sanitization and timestamping
    // - Upload to RustFS
    // - Signed URL generation
    // - Error handling
    const result = await storageService.upload({
      file,
      fileName: file.name,
      contentType: checked.contentType,
      basePath,
      metadata: {
        userId,
        specialty,
        firstName,
        lastName,
        uploadedAt: new Date().toISOString(),
      },
      signedUrlExpiry: 604800, // 7 days (the longest a file link lives)
    });

    console.log(
      "[upload-license] Medical license uploaded successfully:",
      result.filePath,
    );

    // Save license information to database
    const existingUser = await db
      .select({
        medicalLicenses: users.medicalLicenses,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!existingUser || existingUser.length === 0) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const currentLicenses = existingUser[0].medicalLicenses || [];
    const licenseData = {
      specialty,
      licenseUrl: result.filePath,
      uploadedAt: new Date(),
      mimeType: checked.contentType, // The type found in the file, for proper rendering
    };

    // Check if license for this specialty already exists
    const existingLicenseIndex = currentLicenses.findIndex(
      (license: any) => license.specialty === specialty,
    );

    let updatedLicenses;
    if (existingLicenseIndex >= 0) {
      // The sign-up step only fills an empty slot; a signed-in upload replaces.
      if (grant === "signup") {
        return NextResponse.json(
          { error: "A license can't be uploaded for this account from here." },
          { status: 403 },
        );
      }
      // Update existing license
      updatedLicenses = [...currentLicenses];
      updatedLicenses[existingLicenseIndex] = licenseData;
      console.log(
        "[upload-license] Updated existing license for specialty:",
        specialty,
      );
    } else {
      // Add new license
      updatedLicenses = [...currentLicenses, licenseData];
      console.log(
        "[upload-license] Added new license for specialty:",
        specialty,
      );
    }

    // Update the user record
    await db
      .update(users)
      .set({
        medicalLicenses: updatedLicenses,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));

    console.log("[upload-license] Database updated for user:", userId);

    return NextResponse.json(
      {
        ...result,
        fileType: checked.contentType, // Kept for clients that read the type from here
      },
      { status: 200 },
    );
  } catch (error: any) {
    // On a demo the storage guard refuses the file: say so plainly.
    const demoBlocked = demoBlockedResponse(error);
    if (demoBlocked) return demoBlocked;
    console.error(
      "[upload-license] Error in upload-license route:",
      error.message,
    );
    return NextResponse.json(
      { error: "Failed to upload license" },
      { status: 500 },
    );
  }
}
