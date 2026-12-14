// apps/mobile/src/utils/sheetTabBar.ts
// When a bottom sheet hides the tab bar. Pure, so it can be tested without the sheet.
//
// Sheet indexes (components/BottomSheet.tsx): -1 closed, 0 minimized pill (sits above the tab
// bar), 1 normal, 2 full-screen, 3+ the extra snap point @gorhom/bottom-sheet adds while the
// keyboard is up (keyboardBehavior "extend").
//
// Every sheet hides the tab bar at full-screen. A form sheet whose buttons sit at its bottom can
// also ask to hide it whenever it is open and not minimized: after the app's light/dark switch
// remounts the screens, the tab bar can draw over a sheet's last ~90 pt, so its Save button was
// reachable only by scrolling.

/** True when the tab bar should be hidden while a sheet rests at `index`. */
export function sheetHidesTabBar(index: number, hideWhileOpen: boolean): boolean {
  if (index === 2) return true;
  return hideWhileOpen && index >= 1;
}
