// apps/web/components/my-cases/movedIn.ts
//
// Live cases that a draft moves into the range on screen from a day outside it (Move what
// didn't happen to tomorrow, a drag across days). The list only loads the range, so without
// them a moved case vanished from its new day and its draft change counted as "can't apply".

import type { CaseListItem, DraftData } from "@firstline/shared/my-cases";

export interface MovedIn {
  /** The draft days the cases come from (to load), or null when none. */
  from: string | null;
  to: string | null;
  /** The live case ids moved into the range. */
  ids: ReadonlySet<string>;
}

export function movedInto(drafts: ReadonlyArray<{ day: string; data: DraftData }>, range: { from: string; to: string }): MovedIn {
  const ids = new Set<string>();
  let from: string | null = null;
  let to: string | null = null;
  for (const d of drafts) {
    if (d.day >= range.from && d.day <= range.to) continue;
    for (const [id, c] of Object.entries(d.data.cases)) {
      const on = c.fields?.plannedOn;
      if (c.new || typeof on !== "string" || on < range.from || on > range.to) continue;
      ids.add(id);
      if (!from || d.day < from) from = d.day;
      if (!to || d.day > to) to = d.day;
    }
  }
  return { from, to, ids };
}

/** The range's live cases plus the moved-in ones the extra load found (no duplicates). */
export function withMovedIn(cases: readonly CaseListItem[], extra: readonly CaseListItem[] | undefined, ids: ReadonlySet<string>): CaseListItem[] {
  if (!extra || ids.size === 0) return [...cases];
  const have = new Set(cases.map((c) => c.id));
  return [...cases, ...extra.filter((c) => ids.has(c.id) && !have.has(c.id))];
}
