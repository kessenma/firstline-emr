// apps/web/app/admin-dashboard/page.tsx
// An old notice link (profile change requests, before the notice catalog:
// /admin-dashboard?section=profileUpdateRequests&requestId=…). Rows that hold it stay in
// databases, so it sends people on to the admin section (packages/shared/src/notifications/links.ts).
import { redirect } from "next/navigation";
import { legacyNoticeRedirect } from "@firstline/shared/notifications";

export default async function OldAdminDashboardLink({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const section = (await searchParams).section;
  const search = typeof section === "string" ? `section=${encodeURIComponent(section)}` : "";
  redirect(legacyNoticeRedirect("/admin-dashboard", search)!);
}
