// apps/web/app/patient-dashboard/page.tsx

import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import DashboardClientWrapper from "@/components/patient-dashboard/PatientDashboardClientWrapper";
import { authOptions } from "@/lib/auth";
import { verifySession } from "@/lib/dal";
import { fetchActivePatientsWithMessages } from "@/lib/server/patients";
import { requestI18n } from "@/lib/i18n/server";

export default async function DashboardPage() {
  await requestI18n(); // the page's text waits for the request's language
  // Get server-side session
  const session = await getServerSession(authOptions);

  if (!session) {
    redirect("/auth/login");
  }

  // Account type from the database (lib/dal.ts), not the session cookie.
  const account = await verifySession();
  if (!account?.accountType) {
    return <div>Error: User account type not available</div>;
  }

  // Pre-fetch initial patient data on the server
  const initialPatients = await fetchActivePatientsWithMessages();

  // Serialize data for client component (convert Dates to strings, ensure JSON compatibility)
  const serializedPatients = JSON.parse(JSON.stringify(initialPatients));

  return (
    <div className="w-full h-screen mt-12 mb-16">
      <DashboardClientWrapper
        session={session}
        initialPatients={serializedPatients}
      />
    </div>
  );
}
