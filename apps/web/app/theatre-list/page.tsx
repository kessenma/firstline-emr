// apps/web/app/theatre-list/page.tsx
// The Theatre list: every room of a mission by day, week or the whole mission
// (docs/features/my-cases, Screens). `?mission=<id>&day=YYYY-MM-DD&view=day` opens a mission's
// day; the view reads the address itself (theatreUrl.ts), so links, back and forward all work.
// Part of the surgery module: while it is off, the "switched off" page (org-modules plan, D10).
import { redirect } from "next/navigation";
import { verifySession } from "@/lib/dal";
import { SURGERY_MODULE, moduleOffRefusal } from "@/lib/modules";
import { ModuleOffPage } from "@/components/modules/ModuleOffPage";
import TheatreListView from "@/components/my-cases/TheatreListView";

export default async function TheatreListPage() {
  const account = await verifySession();
  if (!account) redirect("/auth/login");
  const off = await moduleOffRefusal(SURGERY_MODULE, account);
  if (off) return <ModuleOffPage message={off.error} />;
  return <TheatreListView />;
}
