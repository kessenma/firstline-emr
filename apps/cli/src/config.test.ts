import { afterEach, describe, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ExitCode } from "@firstline/shared/cli";
import { configDir, fileNameFor, findServer, listServers, normalizeServer, removeServer, saveServer, type ServerConfig } from "./config";
import { CliError } from "./output";
import { tempConfig } from "./fakeServer.test";

const posix = process.platform !== "win32";
let tmp = tempConfig();
afterEach(() => {
  tmp.cleanup();
  tmp = tempConfig();
});

function cfg(server: string, extra: Partial<ServerConfig> = {}): ServerConfig {
  return {
    version: 1,
    server,
    address: server,
    keyId: "key-made-up-1",
    keyName: "test laptop",
    userName: "Amira Test",
    scopes: ["export"],
    expiresAt: "2027-03-14T00:00:00.000Z",
    pairedAt: "2026-12-14T12:00:00.000Z",
    privateJwk: { kty: "EC", crv: "P-384", x: "made-up", y: "made-up", d: "made-up" },
    ...extra,
  };
}

function code(fn: () => unknown): number {
  try {
    fn();
  } catch (e) {
    if (e instanceof CliError) return e.exitCode;
    throw e;
  }
  return -1;
}

describe("where the config lives", () => {
  test("--config, then XDG_CONFIG_HOME, then ~/.config", () => {
    expect(configDir({ config: "/x/fl" }, {}, "/home/a")).toBe("/x/fl");
    expect(configDir({}, { XDG_CONFIG_HOME: "/xdg" }, "/home/a")).toBe(join("/xdg", "firstline"));
    expect(configDir({}, {}, "/home/a")).toBe(join("/home/a", ".config", "firstline"));
  });
});

describe("server addresses", () => {
  test("https, or http on this machine only; path and slash dropped", () => {
    expect(normalizeServer("https://emr.example.org/")).toBe("https://emr.example.org");
    expect(normalizeServer("https://EMR.example.org:8443/admin")).toBe("https://emr.example.org:8443");
    expect(normalizeServer("emr.example.org")).toBe("https://emr.example.org");
    expect(normalizeServer("http://localhost:3000")).toBe("http://localhost:3000");
    expect(normalizeServer("http://127.0.0.1:3000")).toBe("http://127.0.0.1:3000");
    expect(code(() => normalizeServer("http://emr.example.org"))).toBe(ExitCode.Usage);
    expect(code(() => normalizeServer("ftp://emr.example.org"))).toBe(ExitCode.Usage);
    expect(code(() => normalizeServer("https://"))).toBe(ExitCode.Usage);
  });
  test("one file name per server", () => {
    expect(fileNameFor("https://emr.example.org")).toBe("emr.example.org.json");
    expect(fileNameFor("http://127.0.0.1:3000")).toBe("http_127.0.0.1_3000.json");
  });
});

describe("saving and reading", () => {
  test("files are 600 in a 700 folder, and read back", () => {
    const path = saveServer(tmp.dir, cfg("https://emr.example.org"));
    if (posix) {
      expect(statSync(tmp.dir).mode & 0o777).toBe(0o700);
      expect(statSync(path).mode & 0o777).toBe(0o600);
    }
    expect(findServer(tmp.dir, undefined).config.keyName).toBe("test laptop");
    expect(JSON.parse(readFileSync(path, "utf8")).privateJwk.d).toBe("made-up");
  });

  test("a second login for the same server replaces the file", () => {
    saveServer(tmp.dir, cfg("https://emr.example.org"));
    saveServer(tmp.dir, cfg("https://emr.example.org", { keyId: "key-made-up-2" }));
    expect(listServers(tmp.dir).length).toBe(1);
    expect(findServer(tmp.dir, undefined).config.keyId).toBe("key-made-up-2");
  });

  test("not paired: exit 3 naming firstline login", () => {
    const e = (() => {
      try {
        findServer(tmp.dir, undefined);
      } catch (err) {
        return err as CliError;
      }
    })()!;
    expect(e.exitCode).toBe(ExitCode.KeyRefused);
    expect(e.message).toContain("firstline login");
  });

  test("several servers need --server; --server matches the typed address too", () => {
    saveServer(tmp.dir, cfg("https://a.example.org"));
    saveServer(tmp.dir, cfg("https://b.example.org", { address: "http://localhost:3000" }));
    expect(code(() => findServer(tmp.dir, undefined))).toBe(ExitCode.Usage);
    expect(findServer(tmp.dir, "a.example.org").config.server).toBe("https://a.example.org");
    expect(findServer(tmp.dir, "http://localhost:3000/").config.server).toBe("https://b.example.org");
    expect(code(() => findServer(tmp.dir, "https://c.example.org"))).toBe(ExitCode.KeyRefused);
  });

  test("removeServer deletes the file", () => {
    const path = saveServer(tmp.dir, cfg("https://emr.example.org"));
    removeServer(path);
    expect(existsSync(path)).toBe(false);
  });
});

describe.skipIf(!posix)("permissions (like SSH)", () => {
  test("a file others can read is refused with the chmod to run", () => {
    const path = saveServer(tmp.dir, cfg("https://emr.example.org"));
    chmodSync(path, 0o644);
    try {
      findServer(tmp.dir, undefined);
      throw new Error("not refused");
    } catch (e) {
      expect(e).toBeInstanceOf(CliError);
      expect((e as CliError).exitCode).toBe(ExitCode.KeyRefused);
      expect((e as CliError).message).toContain(`chmod 600 ${path}`);
    }
  });

  test("a folder others can read is refused", () => {
    saveServer(tmp.dir, cfg("https://emr.example.org"));
    chmodSync(tmp.dir, 0o755);
    expect(code(() => findServer(tmp.dir, undefined))).toBe(ExitCode.KeyRefused);
    // Saving refuses too, rather than writing a key into it.
    expect(code(() => saveServer(tmp.dir, cfg("https://b.example.org")))).toBe(ExitCode.KeyRefused);
  });

  test("a group-writable file is refused", () => {
    mkdirSync(tmp.dir, { recursive: true, mode: 0o700 });
    const path = join(tmp.dir, "emr.example.org.json");
    writeFileSync(path, JSON.stringify(cfg("https://emr.example.org")), { mode: 0o620 });
    chmodSync(path, 0o620);
    expect(code(() => findServer(tmp.dir, undefined))).toBe(ExitCode.KeyRefused);
  });

  test("a broken file is exit 3 with what to do", () => {
    mkdirSync(tmp.dir, { recursive: true, mode: 0o700 });
    writeFileSync(join(tmp.dir, "emr.example.org.json"), "{not json", { mode: 0o600 });
    expect(code(() => findServer(tmp.dir, undefined))).toBe(ExitCode.KeyRefused);
  });
});
