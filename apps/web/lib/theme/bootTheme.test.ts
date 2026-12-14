import { describe, expect, test } from "bun:test";
import { bootThemeMode, hasSessionCookie, initialHtmlTheme } from "./bootTheme";

describe("theme on <html> before React loads", () => {
  test("signed out: the system theme, whatever the last user saved", () => {
    expect(bootThemeMode(false, "light")).toBe("system");
    expect(bootThemeMode(false, "dark")).toBe("system");
    expect(bootThemeMode(false, undefined)).toBe("system");
    expect(initialHtmlTheme("system")).toEqual({});
  });

  test("signed in: the saved choice", () => {
    expect(bootThemeMode(true, "dark")).toBe("dark");
    expect(bootThemeMode(true, "light")).toBe("light");
    expect(bootThemeMode(true, "system")).toBe("system");
    expect(bootThemeMode(true, "nonsense")).toBe("system");
    expect(initialHtmlTheme("dark")).toEqual({ className: "dark", dataTheme: "dark" });
    expect(initialHtmlTheme("light")).toEqual({ dataTheme: "light" });
  });

  test("signed in means a next-auth session cookie (http or https name)", () => {
    expect(hasSessionCookie((n) => n === "next-auth.session-token")).toBe(true);
    expect(hasSessionCookie((n) => n === "__Secure-next-auth.session-token")).toBe(true);
    expect(hasSessionCookie((n) => n === "themeMode")).toBe(false);
  });
});
