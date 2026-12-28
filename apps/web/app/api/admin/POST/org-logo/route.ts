// app/api/admin/POST/org-logo/route.ts
//
// POST: upload the organization logo (multipart, field "file").
// DELETE: remove it (pages fall back to the Firstline mark).
// `?variant=wide` / `?variant=dark` (design-system Phase 9, Q8): the wide logo and the logo for
// dark backgrounds, each stored beside the square one. No variant: the square logo, as before.

export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { demoBlockForUpload } from "@/lib/demo/uploadGate";
import { getOrgProfile, updateOrgProfile, logoUrls } from "@/lib/org/profile";
import { logoVariantUrls } from "@/lib/org/theme";
import {
  LogoError,
  MAX_LOGO_BYTES,
  deleteLogoObjects,
  isLogoVariant,
  processLogo,
  processWideLogo,
  storeDarkLogo,
  storeLogo,
  storeWideLogo,
  withLogoEntry,
  type LogoVariant,
} from "@/lib/org/logo";
import { requireAdmin } from "@/lib/org/http";
import { demoBlockedResponse } from "@/lib/demo/http";
import { uploadBody } from "@/lib/storage/fileRules";

/** `?variant=` of the request; null for an unknown one (400). No parameter: the square logo. */
function variantOf(request: NextRequest): LogoVariant | null {
  const v = request.nextUrl.searchParams.get("variant");
  if (v === null) return "square";
  return isLogoVariant(v) ? v : null;
}

export async function POST(request: NextRequest) {
  const demoBlock = await demoBlockForUpload(request);
  if (demoBlock) return demoBlock;
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  const variant = variantOf(request);
  if (!variant) return NextResponse.json({ message: "Unknown logo." }, { status: 400 });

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
    const input = Buffer.from(await file.arrayBuffer());
    if (variant !== "square") {
      const before = await getOrgProfile();
      const old = before.logoKeys?.[variant];
      let stored;
      let notes: Record<string, unknown>;
      if (variant === "wide") {
        const wide = await processWideLogo(input);
        stored = await storeWideLogo(wide);
        notes = { width: wide.width, height: wide.height, notWide: wide.notWide };
      } else {
        const dark = await processLogo(input);
        stored = await storeDarkLogo(dark);
        notes = { width: dark.width, height: dark.height, padded: dark.padded };
      }
      const profile = await updateOrgProfile(
        { logoKeys: withLogoEntry(before.logoKeys, variant, stored) },
        session.userId,
      );
      if (old && old.hash !== stored.hash) await deleteLogoObjects(old.originalKey, old.keys);
      return NextResponse.json({ ok: true, variant, logoVariants: logoVariantUrls(profile) ?? {}, ...notes });
    }
    const processed = await processLogo(input);
    const before = await getOrgProfile();
    const stored = await storeLogo(processed);
    const profile = await updateOrgProfile(
      {
        logoOriginalKey: stored.originalKey,
        // The wide and dark logos stay as they are.
        logoKeys: withLogoEntry(before.logoKeys, "square", stored.keys),
        logoHash: stored.hash,
      },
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
  const variant = variantOf(request);
  if (!variant) return NextResponse.json({ message: "Unknown logo." }, { status: 400 });
  try {
    const before = await getOrgProfile();
    if (variant !== "square") {
      const old = before.logoKeys?.[variant];
      await updateOrgProfile({ logoKeys: withLogoEntry(before.logoKeys, variant, null) }, session.userId);
      if (old) await deleteLogoObjects(old.originalKey, old.keys);
      return NextResponse.json({ ok: true });
    }
    await updateOrgProfile(
      { logoOriginalKey: null, logoKeys: withLogoEntry(before.logoKeys, "square", null), logoHash: null },
      session.userId,
    );
    await deleteLogoObjects(before.logoOriginalKey, before.logoKeys);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[admin][org-logo][DELETE]", error);
    return NextResponse.json({ message: "Could not remove the logo." }, { status: 500 });
  }
}
