// app/api/anesthesia/templates/route.ts
// GET  the organization's case templates (empty: clients use the built-in starters)
// POST add a template, or change the one with this key (admins, with the feature on)
// A template holds the order of steps, the drug buttons and the reminders. Never a dose.

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { validateTemplateInput, type TemplatesResponse } from "@firstline/shared/anesthesia";
import { db } from "@/db";
import { anesthesiaErrorResponse, badRequest, listWriteGate, readGate, readJson } from "@/lib/anesthesia/http";
import { listTemplates, saveTemplate } from "@/lib/anesthesia/service";

export async function GET(request: NextRequest) {
  try {
    const gate = await readGate(request);
    if (!gate.ok) return gate.response;
    return NextResponse.json({ templates: await listTemplates(db) } satisfies TemplatesResponse);
  } catch (error) {
    return anesthesiaErrorResponse(error, "templates GET");
  }
}

export async function POST(request: NextRequest) {
  try {
    const gate = await listWriteGate(request);
    if (!gate.ok) return gate.response;
    const parsed = validateTemplateInput(await readJson(request));
    if (!parsed.ok) return badRequest(parsed.errors);
    return NextResponse.json({ template: await saveTemplate(db, parsed.value, gate.actor) });
  } catch (error) {
    return anesthesiaErrorResponse(error, "templates POST");
  }
}
