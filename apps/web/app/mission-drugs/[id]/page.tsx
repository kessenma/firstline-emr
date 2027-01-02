// Docs: https://docs.firstline.care/patients/for-local-staff/
// app/mission-drugs/[id]/page.tsx
//
// The page for local staff (docs/features/anesthesia/drugs-on-a-mission, phase DR5). Outside
// sign-in: the address holds a link's random id and nothing else. This file reads nothing: it
// hands the id to the page's one component, which asks the two routes under
// /api/mission-drug-report/. So the page is the same for a link that works, one that has ended
// and one that never was, and it says nothing until the six-digit code is passed.
//
// The address is not to be kept by anything but the person's own browser: no search engine, and
// no referrer to another site.
import type { Metadata } from "next";
import { LocalReportView } from "@/components/anesthesia-drugs/LocalReportView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Drugs at your clinic",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function MissionDrugsLocalRoute({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <LocalReportView linkId={id} />;
}
