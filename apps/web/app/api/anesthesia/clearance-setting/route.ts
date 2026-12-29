// Docs: https://docs.firstline.care/admin/anesthesia-settings/
// app/api/anesthesia/clearance-setting/route.ts
// Which clearances a patient needs before the status can be set to "Pre-Op / Cleared"
// (plan D16): triage only (the default, and how it works without this setting), anesthesia
// only, or both.
//
// GET  the setting as saved, and whether it is applied (only while the feature is on)
// POST { rule }  change it (admins, with the feature on)
//
// Clients read the setting in use from /api/org/profile (`surgeryClearance`).

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { validateSetClearanceSetting, type ClearanceSettingResponse } from "@firstline/shared/anesthesia";
import { clearanceSetting, saveSurgeryClearance } from "@/lib/anesthesia/clearance";
import { anesthesiaErrorResponse, badRequest, listWriteGate, readGate, readJson } from "@/lib/anesthesia/http";

export async function GET(request: NextRequest) {
  try {
    const gate = await readGate(request);
    if (!gate.ok) return gate.response;
    return NextResponse.json((await clearanceSetting()) satisfies ClearanceSettingResponse);
  } catch (error) {
    return anesthesiaErrorResponse(error, "clearance-setting GET");
  }
}

export async function POST(request: NextRequest) {
  try {
    const gate = await listWriteGate(request, "clearance_setting");
    if (!gate.ok) return gate.response;
    const parsed = validateSetClearanceSetting(await readJson(request));
    if (!parsed.ok) return badRequest([parsed.error]);
    const saved = await saveSurgeryClearance(parsed.value.rule, gate.session.userId);
    return NextResponse.json(saved satisfies ClearanceSettingResponse);
  } catch (error) {
    return anesthesiaErrorResponse(error, "clearance-setting POST");
  }
}
