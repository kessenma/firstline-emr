// app/api/patient/[id]/list-items/route.ts
// GET  list a patient's problems, surgeries, family history, allergies and medicines
// POST create one or many (route shapes: packages/shared/src/clinical/api.ts)

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import {
  isListItemKind,
  validateCreateListItems,
  type ListItemsResponse,
} from "@firstline/shared/clinical";
import { checkPatientAccess } from "@/lib/clinical/access";
import { ClinicalListError, createListItems, getListItems } from "@/lib/clinical/listItems";
import { recordPatientEditor } from "@/lib/server/ensureCareTeamMembership";

export async function GET(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  try {
    const { id: patientId } = await props.params;
    const access = await checkPatientAccess(request, patientId);
    if (!access.ok) return access.response;

    const { searchParams } = new URL(request.url);
    const kind = searchParams.get("kind");
    if (kind !== null && kind !== "" && !isListItemKind(kind)) {
      return NextResponse.json({ error: "Unknown kind" }, { status: 400 });
    }
    const items = await getListItems(db, patientId, {
      kind: kind && isListItemKind(kind) ? kind : undefined,
      includeEnteredInError: searchParams.get("all") === "1",
    });
    return NextResponse.json({ items } satisfies ListItemsResponse);
  } catch (error) {
    console.error("[list-items][GET] failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  try {
    const { id: patientId } = await props.params;
    const access = await checkPatientAccess(request, patientId);
    if (!access.ok) return access.response;

    const body = await request.json().catch(() => null);
    const parsed = validateCreateListItems(body);
    if (!parsed.ok) {
      return NextResponse.json({ error: "Invalid request", details: parsed.errors }, { status: 400 });
    }

    const items = await createListItems(db, patientId, parsed.value.items, {
      source: "clinician",
      user: access.user,
      actor: access.actor,
    });

    await recordPatientEditor({
      patientId,
      userId: access.session.userId,
      accountType: access.session.accountType,
    });

    return NextResponse.json({ items } satisfies ListItemsResponse, { status: 201 });
  } catch (error) {
    if (error instanceof ClinicalListError) {
      const status = error.code === "patient_not_found" ? 404 : 409;
      return NextResponse.json({ error: error.message }, { status });
    }
    console.error("[list-items][POST] failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
