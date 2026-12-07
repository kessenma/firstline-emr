import { afterEach, describe, expect, test } from "bun:test";
import { appConnectLink, getServerBaseUrl, serverHostLabel } from "./serverUrl";

const saved = { ...process.env };
afterEach(() => {
  process.env = { ...saved };
});

describe("getServerBaseUrl", () => {
  test("prefers NEXTAUTH_URL and drops the trailing slash", () => {
    process.env.NEXTAUTH_URL = "https://emr.avicenna.test/";
    process.env.NEXT_PUBLIC_SITE_URL = "https://other.test";
    expect(getServerBaseUrl()).toBe("https://emr.avicenna.test");
  });
  test("falls back to the site URL, then the product domain", () => {
    delete process.env.NEXTAUTH_URL;
    process.env.NEXT_PUBLIC_SITE_URL = "http://localhost:3300";
    expect(getServerBaseUrl()).toBe("http://localhost:3300");
    delete process.env.NEXT_PUBLIC_SITE_URL;
    expect(getServerBaseUrl()).toBe("https://firstline.care");
  });
  test("ignores values that aren't addresses", () => {
    process.env.NEXTAUTH_URL = "not a url";
    delete process.env.NEXT_PUBLIC_SITE_URL;
    expect(getServerBaseUrl()).toBe("https://firstline.care");
  });
});

test("appConnectLink encodes the server", () => {
  expect(appConnectLink("https://emr.avicenna.test/")).toBe(
    "firstline://connect?server=https%3A%2F%2Femr.avicenna.test",
  );
  expect(appConnectLink("http://localhost:3300")).toBe(
    "firstline://connect?server=http%3A%2F%2Flocalhost%3A3300",
  );
});

test("serverHostLabel keeps the port", () => {
  expect(serverHostLabel("http://localhost:3300")).toBe("localhost:3300");
  expect(serverHostLabel("https://emr.avicenna.test")).toBe("emr.avicenna.test");
});
