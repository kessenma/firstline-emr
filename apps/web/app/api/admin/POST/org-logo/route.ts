// app/api/admin/POST/org-logo/route.ts
//
// POST: upload the organization logo (multipart, field "file").
// DELETE: remove it (pages fall back to the Firstline mark).

export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { demoBlockForUpload } from "@/lib/demo/uploadGate";
import { getOrgProfile, updateOrgProfile, logoUrls } from "@/lib/org/profile";
import {
  LogoError,
  MAX_LOGO_BYTES,
  deleteLogoObjects,
  processLogo,
  storeLogo,
} from "@/lib/org/logo";
import { requireAdmin } from "@/lib/org/http";
import { demoBlockedResponse } from "@/lib/demo/http";
import { uploadBody } from "@/lib/storage/fileRules";

export async function POST(request: NextRequest) {
  const demoBlock = await demoBlockForUpload(request);
  if (demoBlock) return demoBlock;
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;

  // No more of the request is read than one logo file needs.
  const upload = await uploadBody(request, {
    maxBytes: MAX_LOGO_BYTES,
    tooLargeMessage: "The file is bigger than 5 MB.",
  });
  if (!upload.ok) {
    return NextResponse.json({ message: upload.message }, { status: 413 });
  }
  let file: File | null = null;
  try {
    const form = await upload.body.formData();
    const value = form.get("file");
    file = value instanceof File ? value : null;
  } catch {
    file = null;
  }
  if (!file) return NextResponse.json({ message: "Choose an image to upload." }, { status: 400 });
  if (file.size > MAX_LOGO_BYTES) {
    return NextResponse.json({ message: "The file is bigger than 5 MB." }, { status: 413 });
  }

  try {
    const processed = await processLogo(Buffer.from(await file.arrayBuffer()));
    const before = await getOrgProfile();
    const stored = await storeLogo(processed);
    const profile = await updateOrgProfile(
      { logoOriginalKey: stored.originalKey, logoKeys: stored.keys, logoHash: stored.hash },
      session.userId,
    );
    // Delete the old files only after the profile points at the new ones.
    if (before.logoOriginalKey && before.logoHash !== stored.hash) {
      await deleteLogoObjects(before.logoOriginalKey, before.logoKeys);
    }
    return NextResponse.json({
      ok: true,
      logoHash: profile.logoHash,
      logoUrls: logoUrls(profile),
      width: processed.width,
      height: processed.height,
      padded: processed.padded,
      suggestedColors: processed.suggestedColors,
    });
  } catch (error) {
    // On a demo the storage guard refuses the file: say so plainly.
    const demoBlocked = demoBlockedResponse(error);
    if (demoBlocked) return demoBlocked;
    if (error instanceof LogoError) {
      return NextResponse.json({ message: error.message }, { status: 400 });
    }
    console.error("[admin][org-logo][POST]", error);
    return NextResponse.json(
      { message: "Could not save the logo. Check that object storage is running." },
      { status: 500 },
    );
  }
}

export async function DELETE(request: NextRequest) {
  const demoBlock = await demoBlockForUpload(request);
  if (demoBlock) return demoBlock;
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  try {
    const before = await getOrgProfile();
    await updateOrgProfile({ logoOriginalKey: null, logoKeys: null, logoHash: null }, session.userId);
    await deleteLogoObjects(before.logoOriginalKey, before.logoKeys);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[admin][org-logo][DELETE]", error);
    return NextResponse.json({ message: "Could not remove the logo." }, { status: 500 });
  }
}
