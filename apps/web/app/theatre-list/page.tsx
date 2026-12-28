// apps/web/app/theatre-list/page.tsx
// The Theatre list: every room of a mission by day, week or the whole mission
// (docs/features/my-cases, Screens). `?mission=<id>&day=YYYY-MM-DD` opens a mission's day.
import { redirect } from "next/navigation";
import { isValidDay } from "@firstline/shared/my-cases";
import { verifySession } from "@/lib/dal";
import TheatreListView from "@/components/my-cases/TheatreListView";

export default async function TheatreListPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const account = await verifySession();
  if (!account) redirect("/auth/login");
  const sp = await searchParams;
  const mission = typeof sp.mission === "string" && sp.mission !== "org" ? sp.mission : null;
  const day = typeof sp.day === "string" && isValidDay(sp.day) ? sp.day : null;
  return <TheatreListView initialMissionId={mission} initialDay={day} />;
}
