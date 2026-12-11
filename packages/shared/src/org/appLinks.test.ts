import { describe, expect, test } from "bun:test";
import {
  appInviteLink,
  appInviteMessage,
  appSchemeConnectLink,
  inviteServerHost,
  parseInviteServer,
} from "./appLinks";

describe("parseInviteServer", () => {
  test("accepts http(s) base URLs and normalizes them", () => {
    expect(parseInviteServer("https://App.Example.org/")).toBe("https://app.example.org");
    expect(parseInviteServer(" http://127.0.0.1:3000 ")).toBe("http://127.0.0.1:3000");
    expect(parseInviteServer("https://[::1]:3000")).toBe("https://[::1]:3000");
    expect(parseInviteServer("HTTPS://clinic.example")).toBe("https://clinic.example");
  });

  test("refuses anything that isn't just an address", () => {
    for (const bad of [
      null,
      undefined,
      "",
      "app.example.org",
      "ftp://app.example.org",
      "javascript:alert(1)",
      "https://user@app.example.org",
      "https://app.example.org/path",
      "https://app.example.org?x=1",
      "https://app.example.org#x",
      "https://app.example.org:99999",
      "https://-bad.example",
      "https://app example.org",
      `https://${"a".repeat(300)}.org`,
    ]) {
      expect(parseInviteServer(bad as string)).toBeNull();
    }
  });
});

describe("links", () => {
  test("invite link carries the encoded base URL", () => {
    expect(appInviteLink("https://app.example.org/")).toBe(
      "https://firstline.care/connect?server=https%3A%2F%2Fapp.example.org",
    );
    expect(appSchemeConnectLink("http://127.0.0.1:3000")).toBe(
      "firstline://connect?server=http%3A%2F%2F127.0.0.1%3A3000",
    );
  });

  test("host and message", () => {
    expect(inviteServerHost("https://app.example.org")).toBe("app.example.org");
    const msg = appInviteMessage("Example Clinic", "https://app.example.org");
    expect(msg).toContain("connect it to Example Clinic: https://firstline.care/connect?server=");
    expect(msg).toContain("Or type app.example.org in the app.");
  });
});
