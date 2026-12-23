// app/api/patient/[id]/list-items/[itemId]/route.ts
// PATCH  edit an item's fields or status
// DELETE remove an item: status entered_in_error, never a hard delete

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { validateUpdateListItem, type ListItemResponse } from "@firstline/shared/clinical";
import { checkPatientAccess, UUID_REGEX } from "@/lib/clinical/access";
import {
  ClinicalListError,
  getListItem,
  removeListItem,
  updateListItem,
} from "@/lib/clinical/listItems";
import { recordPatientEditor } from "@/lib/server/ensureCareTeamMembership";

type Params = { params: Promise<{ id: string; itemId: string }> };

const notFound = () => NextResponse.json({ error: "Item not found" }, { status: 404 });

function failure(error: unknown, label: string) {
  if (error instanceof ClinicalListError && error.code === "patient_not_found") {
    return NextResponse.json({ error: "Patient Not Found" }, { status: 404 });
  }
  if (error instanceof ClinicalListError && error.code === "allergy_conflict") {
    return NextResponse.json({ error: error.message }, { status: 409 });
  }
  console.error(`[list-items][${label}] failed:`, error instanceof Error ? error.message : error);
  return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
}

export async function PATCH(request: NextRequest, props: Params) {
  try {
    const { id: patientId, itemId } = await props.params;
    const access = await checkPatientAccess(request, patientId);
    if (!access.ok) return access.response;
    if (!UUID_REGEX.test(itemId)) return notFound();

    const current = await getListItem(db, patientId, itemId);
    if (!current) return notFound();

    const body = await request.json().catch(() => null);
    const parsed = validateUpdateListItem(body, current.kind);
    if (!parsed.ok) {
      return NextResponse.json({ error: "Invalid request", details: parsed.errors }, { status: 400 });
    }

    const item = await updateListItem(db, patientId, itemId, parsed.value, access.actor);
    if (!item) return notFound();

    await recordPatientEditor({
      patientId,
      userId: access.session.userId,
      accountType: access.session.accountType,
    });

    return NextResponse.json({ item } satisfies ListItemResponse);
  } catch (error) {
    return failure(error, "PATCH");
  }
}

export async function DELETE(request: NextRequest, props: Params) {
  try {
    const { id: patientId, itemId } = await props.params;
    const access = await checkPatientAccess(request, patientId);
    if (!access.ok) return access.response;
    if (!UUID_REGEX.test(itemId)) return notFound();

    const item = await removeListItem(db, patientId, itemId, access.actor);
    if (!item) return notFound();

    await recordPatientEditor({
      patientId,
      userId: access.session.userId,
      accountType: access.session.accountType,
    });

    return NextResponse.json({ item } satisfies ListItemResponse);
  } catch (error) {
    return failure(error, "DELETE");
  }
}
