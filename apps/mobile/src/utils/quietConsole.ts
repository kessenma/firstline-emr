// apps/mobile/src/utils/quietConsole.ts
//
// In a release build the app's progress lines are not written to the device log.
//
// console.log, console.info and console.debug do nothing there; console.warn and
// console.error stay, so a failure is still written (with what src/utils/logSafe.ts allows)
// and React Native still reports an error that nothing caught. A development build is left
// as it is.
//
// index.js imports this file before anything else, so that no module's start-up lines are
// written first. Importing it is what applies the rule; the function is exported for its test.

type QuietableConsole = Pick<Console, 'log' | 'info' | 'debug'>;

const nothing = (): void => {};

/** Turns the three progress levels off on `target` unless this is a development build. */
export function quietConsoleInRelease(target: QuietableConsole, isDevelopmentBuild: boolean): void {
  if (isDevelopmentBuild) return;
  target.log = nothing;
  target.info = nothing;
  target.debug = nothing;
}

quietConsoleInRelease(console, __DEV__);
