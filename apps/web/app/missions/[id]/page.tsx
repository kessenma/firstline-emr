// apps/web/app/missions/[id]/page.tsx
// An old notice link (mission updated, before the notice catalog): rows that hold it stay in
// databases, so it sends people on to their profile, where missions are listed
// (packages/shared/src/notifications/links.ts).
import { redirect } from "next/navigation";
import { legacyNoticeRedirect } from "@firstline/shared/notifications";

export default async function OldMissionLink({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(legacyNoticeRedirect(`/missions/${encodeURIComponent(id)}`)!);
}
