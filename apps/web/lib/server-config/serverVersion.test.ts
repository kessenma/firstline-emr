import { describe, expect, test } from "bun:test";
import { serverVersion } from "./serverVersion";

// A full commit id, built so no long random-looking literal sits in the file.
const SHA = "abaaf68".padEnd(40, "0");

describe("serverVersion", () => {
  test("the version baked in at build comes first", () => {
    expect(serverVersion({ FIRSTLINE_BUILD_VERSION: "1.2.0", SOURCE_COMMIT: SHA }, "1.1.0")).toBe("1.2.0");
    expect(serverVersion({ FIRSTLINE_BUILD_VERSION: " 1.2.0+12.abaaf68 " }, "1.1.0")).toBe("1.2.0+12.abaaf68");
    expect(serverVersion({ FIRSTLINE_BUILD_VERSION: "0.0.0-abaaf68" }, "1.0")).toBe("0.0.0-abaaf68");
  });

  test("a baked value that is not a version is passed over", () => {
    expect(serverVersion({ FIRSTLINE_BUILD_VERSION: "v1.2.0" }, "1.1.0")).toBe("1.1.0");
    expect(serverVersion({ FIRSTLINE_BUILD_VERSION: "" }, "1.1.0")).toBe("1.1.0");
  });

  test("a run-time FIRSTLINE_VERSION is never read", () => {
    expect(serverVersion({ FIRSTLINE_VERSION: "9.9.9", SOURCE_COMMIT: SHA }, "1.0")).toBe("0.0.0-abaaf68");
  });

  test("then the release number stamped in package.json, when it is a full x.y.z", () => {
    expect(serverVersion({ SOURCE_COMMIT: SHA }, "1.3.0")).toBe("1.3.0");
    expect(serverVersion({ SOURCE_COMMIT: SHA }, "1.0")).toBe("0.0.0-abaaf68");
    expect(serverVersion({ SOURCE_COMMIT: SHA }, "0.0.0")).toBe("0.0.0-abaaf68");
    expect(serverVersion({ SOURCE_COMMIT: SHA }, undefined)).toBe("0.0.0-abaaf68");
  });

  test("then the commit: Coolify's, else the image's build commit, else unknown", () => {
    expect(serverVersion({ SOURCE_COMMIT: SHA, FIRSTLINE_BUILD_COMMIT: "1234567" }, "1.0")).toBe("0.0.0-abaaf68");
    expect(serverVersion({ SOURCE_COMMIT: "", FIRSTLINE_BUILD_COMMIT: "1234567" }, "1.0")).toBe("0.0.0-1234567");
    expect(serverVersion({ SOURCE_COMMIT: "main" }, "1.0")).toBe("0.0.0-unknown");
    expect(serverVersion({}, "1.0")).toBe("0.0.0-unknown");
  });

  test("by default it reads the version in apps/web/package.json", async () => {
    const pkg = (await import("@/package.json")).default as { version: string };
    expect(serverVersion({ SOURCE_COMMIT: SHA })).toBe(serverVersion({ SOURCE_COMMIT: SHA }, pkg.version));
  });
});
