import { describe, expect, test } from "bun:test";
import { appLink, isPhone } from "./openInApp";

describe("open in app", () => {
  test("phones", () => {
    expect(isPhone("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)")).toBe(true);
    expect(isPhone("Mozilla/5.0 (Linux; Android 15; Pixel 9a)")).toBe(true);
    expect(isPhone("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)")).toBe(false);
    expect(isPhone(null)).toBe(false);
  });
  test("app link carries the server, encoded, without a trailing slash", () => {
    expect(appLink("0b5f0e7e-1111-2222-3333-444455556666", "https://emr.example.org/")).toBe(
      "firstline://go/0b5f0e7e-1111-2222-3333-444455556666?server=https%3A%2F%2Femr.example.org",
    );
  });
});
