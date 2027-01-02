// apps/web/app/admin/new-signups/page.tsx
// An old notice link (sign-ups, before the notice catalog): rows that hold it stay in databases,
// so it sends people on to the admin section (packages/shared/src/notifications/links.ts).
import { redirect } from "next/navigation";
import { legacyNoticeRedirect } from "@firstline/shared/notifications";

export default function OldNewSignupsLink() {
  redirect(legacyNoticeRedirect("/admin/new-signups")!);
}
