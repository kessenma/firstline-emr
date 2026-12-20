// apps/mobile/src/utils/statusBarInset.ts
// The room a screen leaves for Android's status bar. Pure.
//
// The Android app draws edge to edge, and React Native's own SafeAreaView is a plain View
// there: a screen that relies on it starts at the very top of the display, with its title under
// the clock. On iPhone that same SafeAreaView already keeps clear of the status bar, so there
// the answer is 0 and nothing changes.
//
// `top` is the top inset from the nearest SafeAreaProvider (useSafeAreaInsets). Under the demo
// banner that provider reports 0, because the banner has taken the status bar's room already.

/** Top padding in points for a screen wrapped in React Native's own SafeAreaView. */
export function androidStatusBarInset(os: string, top: number | null | undefined): number {
  if (os !== 'android') return 0;
  return typeof top === 'number' && Number.isFinite(top) && top > 0 ? top : 0;
}
