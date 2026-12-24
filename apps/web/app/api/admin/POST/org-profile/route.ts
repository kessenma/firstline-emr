// app/api/admin/POST/org-profile/route.ts
//
// Save organization profile fields. Only the fields sent are changed.

export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { contrastWarnings } from "@firstline/shared/org";
import { updateOrgProfile } from "@/lib/org/profile";
import { validateProfileInput } from "@/lib/org/validate";
import { listLegalDocuments } from "@/lib/org/legal";
import { requireAdmin } from "@/lib/org/http";
import { getTwoFactorResetPolicy, recordPolicyChange } from "@/lib/twoFactorResetPolicy";

export async function POST(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  const body = await request.json().catch(() => null);
  const { patch, errors } = validateProfileInput(body);
  if (Object.keys(errors).length > 0) {
    return NextResponse.json({ message: "Check the highlighted fields.", errors }, { status: 400 });
  }
  // Logo keys are only set by the logo route.
  delete patch.logoKeys;
  delete patch.logoOriginalKey;
  delete patch.logoHash;
  try {
    const policyBefore = patch.twoFactorResetPolicy ? await getTwoFactorResetPolicy() : null;
    const profile = await updateOrgProfile(patch, session.userId);
    if (policyBefore && patch.twoFactorResetPolicy) {
      // Logged, and the other administrators are told.
      await recordPolicyChange({ adminId: session.userId, from: policyBefore, to: patch.twoFactorResetPolicy });
    }
    const docs = await listLegalDocuments().catch(() => []);
    return NextResponse.json({
      ok: true,
      contrastWarnings: contrastWarnings(profile.primaryColor, profile.secondaryColor),
      documentsWithOldDetails: docs.filter((d) => d.detailsChanged).length,
    });
  } catch (error) {
    console.error("[admin][org-profile][POST]", error);
    return NextResponse.json({ message: "Could not save the organization profile." }, { status: 500 });
  }
}
