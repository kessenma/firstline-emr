// Which theme the root layout puts on <html> before React loads.
//
// The themeMode cookie holds the signed-in user's choice. Signed-out pages (sign-in, signup,
// password reset) follow the operating system like their ThemeProvider ("neutral" → system):
// using a stale cookie from the last user there put the light theme on <html> while the page's
// ThemeProvider used the dark system theme, which mixed both on the sign-in page after sign-out.

export type ThemeMode = "light" | "dark" | "system";

/** next-auth's session cookie names (the __Secure- one is used over https). */
export const SESSION_COOKIE_NAMES = ["next-auth.session-token", "__Secure-next-auth.session-token"];

export function hasSessionCookie(has: (name: string) => boolean): boolean {
  return SESSION_COOKIE_NAMES.some((name) => has(name));
}

/** The theme for the first paint: the saved choice when signed in, else the system theme. */
export function bootThemeMode(signedIn: boolean, themeModeCookie: string | undefined): ThemeMode {
  if (!signedIn) return "system";
  return themeModeCookie === "light" || themeModeCookie === "dark" ? themeModeCookie : "system";
}

/** Server-rendered <html> class and data-theme (system is resolved by the boot script). */
export function initialHtmlTheme(mode: ThemeMode): { className?: string; dataTheme?: "light" | "dark" } {
  if (mode === "dark") return { className: "dark", dataTheme: "dark" };
  if (mode === "light") return { dataTheme: "light" };
  return {};
}
