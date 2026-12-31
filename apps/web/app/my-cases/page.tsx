// apps/web/app/my-cases/page.tsx
// My cases: the operations the signed-in person is on (docs/features/my-cases, D14).
// Part of the surgery module: while it is off, the "switched off" page (org-modules plan, D10).
import { redirect } from "next/navigation";
import { verifySession } from "@/lib/dal";
import { SURGERY_MODULE, moduleOffRefusal } from "@/lib/modules";
import { ModuleOffPage } from "@/components/modules/ModuleOffPage";
import MyCasesView from "@/components/my-cases/MyCasesView";

export default async function MyCasesPage() {
  const account = await verifySession();
  if (!account) redirect("/auth/login");
  const off = await moduleOffRefusal(SURGERY_MODULE, account);
  if (off) return <ModuleOffPage message={off.error} />;
  return <MyCasesView />;
}
