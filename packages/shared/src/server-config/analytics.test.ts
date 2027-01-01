import { describe, expect, test } from "bun:test";
import { analyticsLink } from "./analytics";

describe("analyticsLink", () => {
  test("nothing set, nothing shown", () => {
    expect(analyticsLink({})).toBeNull();
    expect(analyticsLink({ NEXT_PUBLIC_ANALYTICS_URL: "   " })).toBeNull();
  });

  test("the address as set, with its path", () => {
    expect(analyticsLink({ NEXT_PUBLIC_ANALYTICS_URL: "https://analytics.example.org/login" })).toEqual({
      url: "https://analytics.example.org/login",
      https: true,
    });
  });

  test("a bare domain means HTTPS; plain HTTP is said", () => {
    expect(analyticsLink({ NEXT_PUBLIC_ANALYTICS_URL: "analytics.example.org" })).toEqual({
      url: "https://analytics.example.org/",
      https: true,
    });
    expect(analyticsLink({ NEXT_PUBLIC_ANALYTICS_URL: "http://203.0.113.5:3001/login" })).toEqual({
      url: "http://203.0.113.5:3001/login",
      https: false,
    });
  });

  test("no other kinds of address, and no sign-in inside the address", () => {
    expect(analyticsLink({ NEXT_PUBLIC_ANALYTICS_URL: "javascript:alert(1)" })).toBeNull();
    expect(analyticsLink({ NEXT_PUBLIC_ANALYTICS_URL: "ftp://analytics.example.org" })).toBeNull();
    expect(analyticsLink({ NEXT_PUBLIC_ANALYTICS_URL: "https://user:pw@analytics.example.org" })).toBeNull();
    expect(analyticsLink({ NEXT_PUBLIC_ANALYTICS_URL: "https://" })).toBeNull();
  });
});
