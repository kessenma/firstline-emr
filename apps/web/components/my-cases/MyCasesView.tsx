// Docs: https://docs.firstline.care/clinicians/my-cases/
// apps/web/components/my-cases/MyCasesView.tsx
"use client";
//
// My cases (D14): the operations the signed-in person is on, across missions. Today by
// default, tomorrow one tap away, a week, a month grid (next.md §2), or the picked mission's
// dates. "Today with" shows the faces of the people you operate with today. A case moved away
// or taken off stays for the rest of the day with a line saying so; signed cases fold under Done.

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ClipboardList, MoreHorizontal } from "lucide-react";
import { addDays, dayLabel, todayIn, type CaseListItem } from "@firstline/shared/my-cases";
import { IconButton, buttonVariants } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { PageHeader } from "@/components/ui/page-header";
import { useToast } from "@/components/hooks/useToast";
import { cn } from "@/lib/utils";
import * as api from "./casesApi";
import {
  NO_FILTERS,
  dayWord,
  daysOf,
  emptyMyCasesText,
  filterCases,
  filterOptions,
  groupDay,
  movedLine,
  myAsk,
  myRemoval,
  myRoles,
  rangeFor,
  rememberPlaces,
  takenOffLine,
  type CaseFilters,
  type CaseView,
  type SeenPlaces,
} from "./caseListView";
import { CaseRow } from "./CaseRow";
import { FaceRow, peopleOn } from "./Faces";
import { MonthGrid } from "./MonthGrid";
import { StartCaseDialog } from "./CaseDialogs";
import { timingFrom } from "./DayBoard";
import { StepsInfoSheet } from "./StepsInfoSheet";
import { roomSlots, showTime } from "./dayTimes";
import { useTimePrefs } from "./useTimePrefs";
import { FiltersRow, ViewAndDay } from "./ListControls";
import { missionOfToday, useCaseList, useCaseMissions, useCaseSettings, useMyCaseList, useRefreshCases, useViewer } from "./useCaseData";
// The anesthesia record's line under a running case (its own folder; mounted through CaseRow's `facts`).
import { CaseFactsNote, caseFactsLine } from "@/components/anesthesia-list/CaseFactsLine";
import { useCaseFacts } from "@/components/anesthesia-list/useCaseFacts";
import { t as tr, plural } from "@firstline/shared/i18n";

const seenKey = (today: string) => `fl_my_cases_seen:${today}`;

function readSeen(today: string): SeenPlaces {
  try {
    return JSON.parse(window.localStorage.getItem(seenKey(today)) ?? "{}") as SeenPlaces;
  } catch {
    return {};
  }
}

export default function MyCasesView() {
  const viewer = useViewer();
  const { setToast } = useToast();
  const refresh = useRefreshCases();
  const missions = useCaseMissions();
  // The mission My cases opens on: the one the viewer's cases today are on, else the stored or
  // default pick. It waits for today's cases, so it doesn't show one mission and then jump to
  // another (the stored pick follows the Theatre list, often another mission).
  const deviceToday = todayIn(null);
  const todayAnyQ = useMyCaseList(deviceToday, deviceToday);
  const m = useMemo(() => {
    const id = missionOfToday(todayAnyQ.data?.cases ?? [], missions.missions) ?? missions.missionId;
    const ready = missions.ready && !todayAnyQ.isLoading;
    return { ...missions, ready, missionId: ready ? id : null, mission: ready ? (missions.missions.find((x) => x.id === id) ?? null) : null };
  }, [missions, todayAnyQ.data, todayAnyQ.isLoading]);
  const settingsQ = useCaseSettings(m.missionId, m.ready);
  const s = settingsQ.data;
  const today = todayIn(s?.settings.timeZone ?? null);
  const [view, setView] = useState<CaseView>("day");
  const [day, setDay] = useState(today);
  const [filters, setFilters] = useState<CaseFilters>(NO_FILTERS);
  const [starting, setStarting] = useState<CaseListItem | null>(null);
  useEffect(() => setDay(today), [today]);

  // Mission: the picked mission's dates (today on, 62 days, when it has none).
  const range = view === "mission" && !m.mission ? { from: today, to: addDays(today, 61) } : rangeFor(view, day, today, m.mission);
  const listQ = useMyCaseList(range.from, range.to);
  const anesthesiaFacts = useCaseFacts({ missionId: null, from: range.from, to: range.to, mine: true, missionZone: s?.settings.timeZone });
  const cases = listQ.data?.cases ?? [];
  // "Today with": everyone else on the viewer's cases today.
  const todayQ = useMyCaseList(today, today);
  const todayMine = (todayQ.data?.cases ?? []).filter((c) => !c.cancelledAt && myRoles(c, viewer?.userId).length > 0);
  const todayWith = peopleOn(todayMine, { leaveOut: viewer?.userId });

  // "About" times on the Day view: a case starts when the cases before it in its room end, so
  // they come from the mission's whole list for that day, not only the viewer's own cases.
  const timePrefs = useTimePrefs();
  const roomDayQ = useCaseList(m.missionId, day, day, m.ready && !!s && view === "day");
  const aboutTimes = useMemo(() => {
    const out = new Map<string, string>();
    if (!s || !roomDayQ.data) return out;
    const timing = timingFrom(s.settings);
    const g = groupDay(roomDayQ.data.cases.filter((c) => c.plannedOn === day), { missionRooms: s.settings.rooms });
    for (const r of g.rooms)
      for (const [id, slot] of roomSlots(r.cases, timing.dayStart, timing.minutesFor)) {
        const t = showTime(day, slot.start, { missionZone: timing.missionZone, prefs: timePrefs.prefs });
        out.set(id, `${t.text}${t.zoneLabel ? ` ${t.zoneLabel}` : ""}${t.dayShift ? ` (${t.dayShift})` : ""}`);
      }
    return out;
  }, [s, roomDayQ.data, day, timePrefs.prefs]);

  // The planner's banner for tomorrow (D10) comes with the mission's own list.
  const isPlannerish = !!s && (viewer?.isAdmin || s.mine.isPlanner || s.mine.isAnesthesiaLead);
  const tomorrowQ = useCaseList(m.missionId, addDays(today, 1), addDays(today, 1), m.ready && isPlannerish);

  // Where each case was when first seen today, for "Moved to …".
  const [seen, setSeen] = useState<SeenPlaces>({});
  useEffect(() => {
    if (!listQ.data) return;
    const before = readSeen(today);
    const after = rememberPlaces(before, cases.filter((c) => myRoles(c, viewer?.userId).length > 0));
    setSeen(before);
    try {
      window.localStorage.setItem(seenKey(today), JSON.stringify(after));
    } catch {
      // Not kept: no moved lines in this browser.
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listQ.data, today]);

  const shown = filterCases(cases, filters, viewer?.userId);
  const options = filterOptions(cases, s?.settings.rooms ?? []);

  const noteFor = (c: CaseListItem): string | null => {
    const removal = myRemoval(c, viewer?.userId);
    if (removal) return takenOffLine(removal, viewer?.name);
    return movedLine(seen[c.id], c);
  };

  const takeMeOff = async (c: CaseListItem) => {
    const mine = c.assignments.find((a) => a.userId === viewer?.userId && !a.removedAt);
    if (!mine) return;
    try {
      await api.removeAssignment(mine.id);
      setToast({ title: mine.state === "asked" ? "Ask withdrawn" : "You're off the case", variant: "success" });
      refresh();
    } catch (e) {
      setToast({ title: "Couldn't take you off", description: e instanceof Error ? e.message : "Try again.", variant: "destructive" });
    }
  };
  const confirm = async (c: CaseListItem) => {
    try {
      await api.confirmCase(c.id);
      setToast({ title: "Confirmed", variant: "success" });
      refresh();
    } catch (e) {
      setToast({ title: "Couldn't confirm", description: e instanceof Error ? e.message : "Try again.", variant: "destructive" });
    }
  };
  const start = async (c: CaseListItem) => {
    try {
      await api.startCase(c.id, { deviceId: "web" });
      setToast({ title: "Case started", description: "The patient is now Peri-Op / In Surgery.", variant: "success" });
      refresh();
    } catch (e) {
      setToast({ title: "Couldn't start the case", description: e instanceof Error ? e.message : "Try again.", variant: "destructive" });
    }
  };

  const menu = (c: CaseListItem) => {
    const planned = c.status === "planned" && !c.cancelledAt;
    const roles = myRoles(c, viewer?.userId);
    const onIt = roles.length > 0;
    const asked = !!myAsk(c, viewer?.userId);
    return (
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <IconButton type="button" label={`Actions for ${c.patient.initials}, ${c.operation}`} icon={<MoreHorizontal />} size="icon-sm" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem asChild>
            <Link href={`/theatre-list?mission=${c.missionId ?? "org"}&day=${c.plannedOn ?? today}`}>Open on the Theatre list</Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href={`/patient/${c.patientId}`}>Open the chart</Link>
          </DropdownMenuItem>
          {planned && !c.confirmedAt && roles.includes("surgeon") && <DropdownMenuItem onSelect={() => void confirm(c)}>Confirm (seen the patient)</DropdownMenuItem>}
          {planned && onIt && <DropdownMenuItem onSelect={() => setStarting(c)}>Start the case</DropdownMenuItem>}
          {planned && (onIt || asked) && <DropdownMenuItem onSelect={() => void takeMeOff(c)}>{asked && !onIt ? "Withdraw my ask" : "Take me off"}</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  };

  const days = view === "day" ? [day] : daysOf(range.from, range.to);
  const anyShown = shown.length > 0;

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 px-4 pt-24 pb-40 text-foreground">
      <PageHeader
        title="My cases"
        icon={<ClipboardList className="h-6 w-6 text-primary" aria-hidden />}
        description="The operations you're on, in order."
        actions={
          <>
            <Link href="/theatre-list" className={cn(buttonVariants({ intent: "outline", size: "sm" }))}>
              Theatre list
            </Link>
            <StepsInfoSheet />
          </>
        }
      />
      <CaseFactsNote facts={anesthesiaFacts} shown={view === "month" ? [] : shown} />
      <section aria-label="Today with" className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card p-3">
        <h2 className="text-sm font-semibold">Today with</h2>
        {todayQ.isLoading ? (
          <span className="text-sm text-muted-foreground">Loading…</span>
        ) : todayWith.length > 0 ? (
          <>
            <FaceRow people={todayWith} max={6} size="md" label="Today with" />
            <span className="text-sm text-muted-foreground">
              {plural(todayMine.length, { one: "{names} · # case", other: "{names} · # cases" }, { names: todayWith.map((p) => p.name).join(", ") })}
            </span>
          </>
        ) : (
          <span className="text-sm text-muted-foreground">{todayMine.length > 0 ? "Nobody else is on your cases today yet." : "No cases today."}</span>
        )}
      </section>
      <ViewAndDay view={view} onView={setView} day={day} today={today} onDay={setDay} onMission={m.mission ? () => setView("mission") : null} missionLabel={m.mission ? m.mission.name : undefined} />
      <FiltersRow filters={filters} onChange={setFilters} options={options} />

      {tomorrowQ.data?.reminder === "no_list_tomorrow" && (
        <div role="status" className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-600/40 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
          {tr("Tomorrow ({day}) has no published list yet.", { day: dayLabel(addDays(today, 1)) })}
          <Link href={`/theatre-list?mission=${m.missionId ?? "org"}&day=${addDays(today, 1)}`} className="font-medium underline">
            Open the Theatre list
          </Link>
        </div>
      )}

      {listQ.isError && <p className="text-sm text-red-700 dark:text-red-400">{listQ.error.message}</p>}
      {listQ.isLoading && <p className="text-sm text-muted-foreground">Loading your cases…</p>}

      {listQ.data && view === "month" && (
        <MonthGrid
          day={day}
          today={today}
          cases={shown}
          leaveOut={viewer?.userId}
          onPick={(d) => {
            setDay(d);
            setView("day");
          }}
        />
      )}

      {listQ.data && !anyShown && view !== "month" && (
        <div className="rounded-lg border border-dashed border-border p-6 text-center">
          <p className="font-medium">{view === "day" ? (dayWord(day, today) === "Today" ? tr("No cases today.") : tr("No cases on {day}.", { day: dayLabel(day) })) : "No cases ahead."}</p>
          <p className="mt-1 text-sm text-muted-foreground">{emptyMyCasesText(s?.settings.style)}</p>
        </div>
      )}

      {listQ.data &&
        anyShown &&
        view !== "month" &&
        days.map((d) => {
          const dayCases = shown.filter((c) => c.plannedOn === d);
          if (dayCases.length === 0 && view !== "day") return null;
          const g = groupDay(dayCases, { missionRooms: s?.settings.rooms ?? [], foldDone: true });
          return (
            <section key={d} aria-label={dayLabel(d)} className="flex flex-col gap-2">
              {view !== "day" && <h2 className="text-sm font-semibold">{`${dayWord(d, today)}${dayWord(d, today) !== dayLabel(d) ? ` · ${dayLabel(d)}` : ""}`}</h2>}
              {g.rooms.map((r) => (
                <div key={r.room} className="flex flex-col gap-2">
                  <h3 className="text-caption font-semibold text-muted-foreground">{r.room}</h3>
                  {r.cases.map((c) => (
                    <CaseRow key={c.id} c={c} viewerId={viewer?.userId ?? null} time={aboutTimes.get(c.id)} note={noteFor(c)} actions={menu(c)} facts={caseFactsLine(anesthesiaFacts, c.id)} />
                  ))}
                </div>
              ))}
              {g.standby.length > 0 && (
                <div className="flex flex-col gap-2">
                  <h3 className="text-caption font-semibold text-muted-foreground">Standby</h3>
                  {g.standby.map((c) => (
                    <CaseRow key={c.id} c={c} viewerId={viewer?.userId ?? null} note={noteFor(c)} actions={menu(c)} facts={caseFactsLine(anesthesiaFacts, c.id)} />
                  ))}
                </div>
              )}
              {g.cancelled.map((c) => (
                <CaseRow key={c.id} c={c} viewerId={viewer?.userId ?? null} note={noteFor(c)} compact />
              ))}
              {g.done.length > 0 && (
                <details>
                  <summary className="cursor-pointer text-sm font-semibold text-muted-foreground">{`Done (${g.done.length})`}</summary>
                  <div className="mt-2 flex flex-col gap-2">
                    {g.done.map((c) => (
                      <CaseRow key={c.id} c={c} viewerId={viewer?.userId ?? null} compact />
                    ))}
                  </div>
                </details>
              )}
            </section>
          );
        })}

      <StartCaseDialog c={starting} onOpenChange={(o) => !o && setStarting(null)} onSubmit={() => starting && void start(starting)} />
    </div>
  );
}
