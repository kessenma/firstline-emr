// app/anesthesia-settings/[missionId]/page.tsx
//
// A mission's Anesthesia settings (anesthesia round 2, plan D3 and D4): the four settings, the
// team with its leads and each person's level, and what the organization has set. `org` in the
// address is an organization that keeps no missions.
//
// For the mission's current members and admins, while the Beta feature is on. Anyone else, an
// address that names no mission and a server with the feature off get the app's own not-found
// page (lib/anesthesia-settings/open.ts). Whether the caller may CHANGE the settings is the
// settings route's answer, asked by the page when it loads.
import { notFound, redirect } from "next/navigation";
import { MissionAnesthesiaSettingsPage } from "@/components/anesthesia-settings/MissionAnesthesiaSettingsPage";
import { openSettingsPage } from "@/lib/anesthesia-settings/open";
import { verifySession } from "@/lib/dal";

export const dynamic = "force-dynamic";

export const metadata = { title: "Anesthesia settings" };

export default async function AnesthesiaSettingsRoute({ params }: { params: Promise<{ missionId: string }> }) {
  const session = await verifySession();
  if (!session?.isAuth) redirect("/auth/login");
  const { missionId } = await params;
  const opened = await openSettingsPage(missionId, session);
  if (!opened) notFound();
  return <MissionAnesthesiaSettingsPage mission={opened.mission} isAdmin={session.isAdmin === true} />;
}
