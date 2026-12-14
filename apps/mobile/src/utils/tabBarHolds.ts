// apps/mobile/src/utils/tabBarHolds.ts
// Who is keeping the app's tab bar hidden. Pure, so it can be tested without React.
//
// Screens (patient chart, a message thread) and bottom sheets each hide the tab bar under their
// own key and release only that key. The bar shows again once nobody holds it. A single
// visible/hidden flag let a sheet closing on the patient chart show the bar again on top of the
// chart's own bottom bar (back, refresh, video, care team, send), because the sheet's "show"
// overrode the chart's "hide".

/** Keys currently hiding the tab bar (each at most once). */
export type TabBarHolds = readonly string[];

/** `key` hides the tab bar. Holding again changes nothing: one release undoes it. */
export function holdTabBar(holds: TabBarHolds, key: string): TabBarHolds {
  return holds.includes(key) ? holds : [...holds, key];
}

/** `key` no longer hides the tab bar. Other holds stay. */
export function releaseTabBar(holds: TabBarHolds, key: string): TabBarHolds {
  return holds.includes(key) ? holds.filter((k) => k !== key) : holds;
}

export function tabBarVisible(holds: TabBarHolds): boolean {
  return holds.length === 0;
}
