// app/anesthesia-drugs/[missionId]/page.tsx
//
// Drugs on this mission (docs/features/anesthesia/drugs-on-a-mission, phases DR2 and DR2A): the
// sheet of what is on site and what is needed, as people typed it. `org` in the address is an
// organization that keeps no missions.
//
// For the mission's current members and admins, while the anesthesia record is on. Anyone else,
// an address that names no mission and a server with the record off get the app's own not-found
// page (lib/anesthesia/drugSheetOpen.ts). Whether the caller may CHANGE the sheet is the sheet
// route's answer, asked by the page when it loads.
//
// The anesthesia record needs the surgery module: while surgery is off the page is the
// "switched off" page, which names surgery.
import { notFound, redirect } from "next/navigation";
import { fontVariables } from "@/app/fonts";
import { MissionDrugSheetPage } from "@/components/anesthesia-drugs/MissionDrugSheetPage";
import { ModuleOffPage } from "@/components/modules/ModuleOffPage";
import { openDrugSheetPage } from "@/lib/anesthesia/drugSheetOpen";
import { verifySession } from "@/lib/dal";
import { SURGERY_MODULE, moduleOffRefusal } from "@/lib/modules";

export const dynamic = "force-dynamic";

export const metadata = { title: "Drugs on this mission" };

export default async function AnesthesiaDrugsRoute({ params }: { params: Promise<{ missionId: string }> }) {
  const session = await verifySession();
  if (!session?.isAuth) redirect("/auth/login");
  const surgeryOff = await moduleOffRefusal(SURGERY_MODULE, session);
  if (surgeryOff) return <ModuleOffPage message={surgeryOff.error} />;
  const { missionId } = await params;
  const opened = await openDrugSheetPage(missionId, session);
  if (!opened) notFound();
  // The printed list (phase DR4) is copied into a frame of its own: it carries the page's font classes itself.
  return <MissionDrugSheetPage mission={opened.mission} isAdmin={session.isAdmin === true} printFontClass={`${fontVariables} print-fonts`} />;
}
