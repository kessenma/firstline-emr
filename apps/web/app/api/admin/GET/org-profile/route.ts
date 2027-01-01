// app/api/admin/GET/org-profile/route.ts
//
// The full organization profile for the Organization Profile admin section.

export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { contrastWarnings } from "@firstline/shared/org";
import { getOrgProfile, invalidateOrgProfile, logoUrls } from "@/lib/org/profile";
import { logoVariantUrls } from "@/lib/org/theme";
import { listLegalDocuments } from "@/lib/org/legal";
import { suggestionsForCurrentLogo } from "@/lib/org/logo-suggestions";
import { requireAdmin } from "@/lib/org/http";
import { db, users } from "@/db";
import { offeredUiLanguages } from "@/lib/i18n/offered";
import { eq } from "drizzle-orm";

export async function GET(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  try {
    invalidateOrgProfile();
    const profile = await getOrgProfile();
    const docs = await listLegalDocuments().catch(() => []);
    let updatedByName: string | null = null;
    if (profile.updatedBy) {
      const u = await db.query.users.findFirst({
        where: eq(users.id, profile.updatedBy),
        columns: { firstName: true, lastName: true, email: true },
      });
      updatedByName = u ? `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() || u.email : null;
    }
    return NextResponse.json({
      profile: {
        ...profile,
        updatedAt: profile.updatedAt?.toISOString() ?? null,
        updatedByName,
        logoUrls: logoUrls(profile),
        logoVariants: logoVariantUrls(profile) ?? null,
      },
      contrastWarnings: contrastWarnings(profile.primaryColor, profile.secondaryColor),
      suggestedColors: await suggestionsForCurrentLogo(profile),
      documentsWithOldDetails: docs.filter((d) => d.detailsChanged).length,
      // The Arabic month-name switch is shown only where staff can read Arabic screens (D22).
      arabicOffered: offeredUiLanguages().includes("ar"),
    });
  } catch (error) {
    console.error("[admin][org-profile][GET]", error);
    return NextResponse.json({ message: "Could not load the organization profile." }, { status: 500 });
  }
}
