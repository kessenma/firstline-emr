// apps/web/app/whats-new/page.tsx
//
// What's new: the changelog lines this person can see, web and phone, newest first
// (docs/features/versions-and-whats-new/whats-new-in-the-apps.md, W2, W3, W5, W6). Any signed-in
// person; admins also see the lines for admins. Lines not in the person's seen set carry "New";
// once the page is shown the seen set is stored (MarkSeen), and the tags stay until the next visit.
import { redirect } from "next/navigation";
import { verifySession } from "@/lib/dal";
import { requestI18n } from "@/lib/i18n/server";
import { whatsNewPageFor } from "@/lib/whatsNew/server";
import { WhatsNewView } from "@/components/whatsNew/WhatsNewView";
import { MarkSeen } from "@/components/whatsNew/MarkSeen";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const { t } = await requestI18n();
  return { title: t("What's new") };
}

export default async function WhatsNewPage() {
  const account = await verifySession();
  if (!account) redirect("/auth/login");
  const { i18n } = await requestI18n();
  const page = await whatsNewPageFor(account);
  return (
    <>
      <WhatsNewView page={page} i18n={i18n} />
      {page.save && <MarkSeen userId={account.userId} seen={page.seen} />}
    </>
  );
}
