// app/api/admin/GET/agent-prompts/route.ts
//
// Admin: the prompts for an AI agent (check, sync, update) with this server's values filled
// in, for Server Setup → AI agent (docs/features/agent-setup/plan.md, D2). Reads only the five
// non-secret env keys the prompts use; a test checks no secret value comes out.

export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/org/http";
import { AGENT_PROMPTS_PAGE, agentPromptValues, agentPromptsFor } from "@firstline/shared/agent-prompts";

export async function GET(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  const values = agentPromptValues({
    PUBLIC_URL: process.env.PUBLIC_URL,
    OBJECT_STORAGE_ENDPOINT: process.env.OBJECT_STORAGE_ENDPOINT,
    PUBLIC_POWERSYNC_URL: process.env.PUBLIC_POWERSYNC_URL,
    FIRSTLINE_COOLIFY_URL: process.env.FIRSTLINE_COOLIFY_URL,
    FIRSTLINE_COOLIFY_RESOURCE_PATH: process.env.FIRSTLINE_COOLIFY_RESOURCE_PATH,
  });
  return NextResponse.json(
    { prompts: agentPromptsFor(values), page: AGENT_PROMPTS_PAGE },
    { headers: { "Cache-Control": "no-store" } },
  );
}
