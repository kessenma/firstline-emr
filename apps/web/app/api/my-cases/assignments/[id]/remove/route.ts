// app/api/my-cases/assignments/[id]/remove/route.ts
// POST take a person off a case (yourself, or someone else when the rule allows); withdraws an ask

export const dynamic = "force-dynamic";

import type { NextRequest } from "next/server";
import { withMyCasesSession, ok } from "@/lib/my-cases/http";
import { removeAssignment } from "@/lib/my-cases/cases";
import { assignmentRow } from "@/lib/my-cases/list";
import { readId } from "@/lib/my-cases/query";

type Params = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, props: Params) {
  return withMyCasesSession(request, "assignment remove", async (session) => {
    const id = readId((await props.params).id);
    return ok({ assignment: assignmentRow(await removeAssignment(id, session)) });
  });
}
