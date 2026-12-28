// apps/web/components/my-cases/theatreUrl.ts
//
// The Theatre list's address is the one source of its mission, day and view
// (`/theatre-list?mission=<id>&day=YYYY-MM-DD&view=day`). The page reads them on every change
// (links from notices and My cases, back and forward) and writes them back with
// history.replaceState when someone picks; nothing copies them into state with an effect.
// Two writers of one value (an effect choosing the address's mission once, the mission button
// and the stored choice) were how the page fell into a loop of updates.

import { isValidDay } from "@firstline/shared/my-cases";
import { CALENDAR_VIEWS, type CaseView } from "./caseListView";

export interface TheatreUrl {
  /** A mission id, "org" (no mission), or null (not in the address). */
  mission: string | null;
  day: string | null;
  view: CaseView | null;
}

const VIEWS: readonly string[] = [...CALENDAR_VIEWS, "mission"];

/** Reads the address's search part (unknown values are ignored, never fixed up). */
export function readTheatreUrl(params: { get(name: string): string | null } | null | undefined): TheatreUrl {
  const mission = params?.get("mission")?.trim() || null;
  const day = params?.get("day") ?? null;
  const view = params?.get("view") ?? null;
  return {
    mission,
    day: day && isValidDay(day) ? day : null,
    view: view && VIEWS.includes(view) ? (view as CaseView) : null,
  };
}

/** The address for a mission, day and view (each left out when null). */
export function theatreHref(state: TheatreUrl, path = "/theatre-list"): string {
  const q = new URLSearchParams();
  if (state.mission) q.set("mission", state.mission);
  if (state.day) q.set("day", state.day);
  if (state.view) q.set("view", state.view);
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}

/**
 * The mission shown: the address's when it names one of the viewer's missions ("org" = none),
 * else the stored or default pick. The address's mission is shown, not stored, so a link from
 * a notice doesn't change which mission My cases opens on.
 */
export function shownMission(url: TheatreUrl, missions: ReadonlyArray<{ id: string }>, picked: string | null): string | null {
  if (url.mission === "org") return null;
  if (url.mission && missions.some((m) => m.id === url.mission)) return url.mission;
  return picked;
}

/**
 * What a value from the mission button means: a mission id, null for "all", or undefined to
 * ignore. Radix Select's hidden native select answers a value it has no option for with ""
 * (while the options are still registering); taking that as a pick cleared the mission and
 * fed the next update.
 */
export function missionFromPicker(value: string, missions: ReadonlyArray<{ id: string }>, all: string): string | null | undefined {
  if (value === all) return null;
  return missions.some((m) => m.id === value) ? value : undefined;
}
