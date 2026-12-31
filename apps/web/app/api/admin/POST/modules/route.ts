// app/api/admin/POST/modules/route.ts
//
// Switch one organization module on or off, or apply a preset (Surgical missions, Telehealth,
// Both), for the whole organization (docs/features/org-modules/README.md, Phase 1, D18). Admins
// only; the demo refuses it (lib/demo/policy.ts). Every switch is recorded with who made it and
// when; a preset never deletes anything.
//
//   body {key, enabled}  one module with its own switch (Beta modules are switched in Beta features)
//   body {preset}        "surgical", "telehealth" or "both"

export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { validateModulesPost, type ModulesAdminResponse } from "@firstline/shared/modules";
import { applyPreset, setModule } from "@/lib/moduleSwitches";
import { errorSummary } from "@/lib/errorSummary";
import { requireAdmin } from "@/lib/org/http";

export async function POST(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  const parsed = validateModulesPost(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ message: parsed.error }, { status: 400 });
  try {
    const answer =
      parsed.value.kind === "preset"
        ? await applyPreset(parsed.value.preset, session.userId)
        : await setModule(parsed.value.key, parsed.value.enabled, session.userId);
    return NextResponse.json(answer satisfies ModulesAdminResponse);
  } catch (error) {
    console.error("[admin][modules][POST]", errorSummary(error));
    return NextResponse.json(
      { message: parsed.value.kind === "preset" ? "Could not apply the preset." : "Could not switch the module." },
      { status: 500 },
    );
  }
}
