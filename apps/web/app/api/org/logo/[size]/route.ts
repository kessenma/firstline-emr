// app/api/org/logo/[size]/route.ts
//
// Public: the organization logo at one of the generated sizes. Only ever
// streams the key stored in the profile, so it can't be used to read other
// objects. URLs carry ?v={hash}; a matching hash is cached for a year.
// Besides the square sizes (512, 192, 180, 64): `wide` and `dark-512` … `dark-64` for the
// extra logos (design-system Phase 9, Q8); those fall back to the square logo's route.

export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { LOGO_SIZES } from "@firstline/shared/org";
import { getOrgProfile } from "@/lib/org/profile";
import { MAX_SERVED_BYTES, logoFileFor } from "@/lib/org/logo";
import { storageService } from "@/lib/storage";
import { storedFileResponse } from "@/lib/storage/fileResponse";

/** The Firstline mark (app/icon.png), when there is no logo or storage is down. */
function fallback(request: NextRequest) {
  const res = NextResponse.redirect(new URL("/icon.png", request.url), 307);
  res.headers.set("Cache-Control", "public, max-age=60");
  return res;
}

/** `wide` or `dark-<size>`: the extra logos. */
const VARIANT_NAME = new RegExp(`^(wide|dark-(${LOGO_SIZES.join("|")}))$`);

export async function GET(request: NextRequest, context: { params: Promise<{ size: string }> }) {
  const { size } = await context.params;
  const isSquare = (LOGO_SIZES as readonly number[]).includes(Number(size));
  if (!isSquare && !VARIANT_NAME.test(size)) {
    return NextResponse.json({ message: "Unknown size" }, { status: 404 });
  }
  const profile = await getOrgProfile();
  let key: string | undefined;
  let hash: string | null;
  if (isSquare) {
    key = profile.logoKeys?.[size as `${(typeof LOGO_SIZES)[number]}`];
    hash = profile.logoHash;
  } else {
    const file = logoFileFor(profile.logoKeys, size);
    key = file?.key;
    hash = file?.hash ?? null;
  }
  if (!hash || !key) return fallback(request);

  const object = await storageService.getSmallObject(key, MAX_SERVED_BYTES);
  if (!object) return fallback(request);

  const current = request.nextUrl.searchParams.get("v") === hash;
  return storedFileResponse(new Uint8Array(object.body), {
    fileName: `logo-${size}.png`,
    file: { made: "logo" },
    size: object.body.length,
    cacheControl: current ? "public, max-age=31536000, immutable" : "public, max-age=60",
  });
}
