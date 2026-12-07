// app/api/org/logo/[size]/route.ts
//
// Public: the organization logo at one of the generated sizes. Only ever
// streams the key stored in the profile, so it can't be used to read other
// objects. URLs carry ?v={hash}; a matching hash is cached for a year.

export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { LOGO_SIZES } from "@firstline/shared/org";
import { getOrgProfile } from "@/lib/org/profile";
import { MAX_SERVED_BYTES } from "@/lib/org/logo";
import { storageService } from "@/lib/storage";

/** The Firstline mark (app/icon.png), when there is no logo or storage is down. */
function fallback(request: NextRequest) {
  const res = NextResponse.redirect(new URL("/icon.png", request.url), 307);
  res.headers.set("Cache-Control", "public, max-age=60");
  return res;
}

export async function GET(request: NextRequest, context: { params: Promise<{ size: string }> }) {
  const { size } = await context.params;
  if (!(LOGO_SIZES as readonly number[]).includes(Number(size))) {
    return NextResponse.json({ message: "Unknown size" }, { status: 404 });
  }
  const profile = await getOrgProfile();
  const key = profile.logoKeys?.[size as keyof NonNullable<typeof profile.logoKeys>];
  if (!profile.logoHash || !key) return fallback(request);

  const object = await storageService.getSmallObject(key, MAX_SERVED_BYTES);
  if (!object) return fallback(request);

  const current = request.nextUrl.searchParams.get("v") === profile.logoHash;
  return new NextResponse(new Uint8Array(object.body), {
    headers: {
      "Content-Type": "image/png",
      "Content-Length": String(object.body.length),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": current
        ? "public, max-age=31536000, immutable"
        : "public, max-age=60",
    },
  });
}
