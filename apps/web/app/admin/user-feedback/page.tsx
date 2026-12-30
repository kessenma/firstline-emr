// apps/web/app/admin/user-feedback/page.tsx
// An old notice link (feedback, before the notice catalog): rows that hold it stay in databases,
// so it sends people on to the admin section (packages/shared/src/notifications/links.ts).
import { redirect } from "next/navigation";
import { legacyNoticeRedirect } from "@firstline/shared/notifications";

export default function OldUserFeedbackLink() {
  redirect(legacyNoticeRedirect("/admin/user-feedback")!);
}
