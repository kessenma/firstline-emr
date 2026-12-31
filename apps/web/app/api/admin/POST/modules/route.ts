// app/api/admin/POST/modules/route.ts
//
// Switch one organization module on or off, or apply a preset (Surgical missions, Telehealth,
// Both), for the whole organization (docs/features/org-modules/README.md, Phase 1, D18). Admins
// only; the demo refuses it (lib/demo/policy.ts). Every switch is recorded with who made it and
// when; a preset never deletes anything.
//
//   body {key, enabled}  one module with its own switch (Beta modules are switched in Beta features)
//   body {preset}        "surgical", "telehealth" or "both"
//   body {field, inUse}  one specialty field in use or not (the "Specialty fields in use" card,
//                        org-modules Phase 4); 404 for a field this server doesn't have

export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { validateModulesPost, type ModulesAdminResponse } from "@firstline/shared/modules";
import { UnknownSpecialtyFieldError, applyPreset, setModule, setSpecialtyFieldInUse } from "@/lib/moduleSwitches";
import { errorSummary } from "@/lib/errorSummary";
import { requireAdmin } from "@/lib/org/http";

export async function POST(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  const parsed = validateModulesPost(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ message: parsed.error }, { status: 400 });
  try {
    const v = parsed.value;
    const answer =
      v.kind === "preset"
        ? await applyPreset(v.preset, session.userId)
        : v.kind === "field"
          ? await setSpecialtyFieldInUse(v.field, v.inUse)
          : await setModule(v.key, v.enabled, session.userId);
    return NextResponse.json(answer satisfies ModulesAdminResponse);
  } catch (error) {
    if (error instanceof UnknownSpecialtyFieldError) {
      return NextResponse.json({ message: error.message }, { status: 404 });
    }
    console.error("[admin][modules][POST]", errorSummary(error));
    const kind = parsed.value.kind;
    return NextResponse.json(
      {
        message:
          kind === "preset"
            ? "Could not apply the preset."
            : kind === "field"
              ? "Could not change the specialty field."
              : "Could not switch the module.",
      },
      { status: 500 },
    );
  }
}
