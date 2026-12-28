// apps/web/app/my-cases/page.tsx
// My cases: the operations the signed-in person is on (docs/features/my-cases, D14).
import { redirect } from "next/navigation";
import { verifySession } from "@/lib/dal";
import MyCasesView from "@/components/my-cases/MyCasesView";

export default async function MyCasesPage() {
  const account = await verifySession();
  if (!account) redirect("/auth/login");
  return <MyCasesView />;
}
