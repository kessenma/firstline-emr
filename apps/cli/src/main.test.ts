import { describe, expect, test } from "bun:test";
import { ExitCode } from "@firstline/shared/cli";
import { parseArgv, UsageError } from "./args";
import { COMMANDS, commandName } from "./commands";
import { HANDLERS, run, type Io } from "./main";

function io(env: Record<string, string> = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const i: Io = { out: (t) => void out.push(t), err: (t) => void err.push(t), env };
  return { io: i, out, err };
}

describe("parseArgv", () => {
  test("command words, arguments and options in any order", () => {
    const p = parseArgv(["--json", "export", "all", "--mission", "Clinic A", "--mission=Clinic B", "--out", "-"]);
    expect(p.command && commandName(p.command)).toBe("export all");
    expect(p.options).toEqual({ json: true, mission: ["Clinic A", "Clinic B"], out: "-" });
  });
  test("the longest command wins; a single word with an argument works", () => {
    expect(commandName(parseArgv(["import", "undo", "j1"]).command!)).toBe("import undo");
    const p = parseArgv(["import", "charts.zip", "--dry-run"]);
    expect(commandName(p.command!)).toBe("import");
    expect(p.args).toEqual({ file: "charts.zip" });
  });
  test("-- ends options", () => {
    expect(parseArgv(["import", "--", "-odd-name.zip"]).args).toEqual({ file: "-odd-name.zip" });
  });
  test("env defaults for --server and --config, options win", () => {
    const env = { FIRSTLINE_SERVER: "https://a.example.org", FIRSTLINE_CONFIG: "/tmp/fl" };
    expect(parseArgv(["whoami"], env).options).toEqual({ server: "https://a.example.org", config: "/tmp/fl" });
    expect(parseArgv(["whoami", "--server", "https://b.example.org"], env).options.server).toBe("https://b.example.org");
  });
  test("usage errors", () => {
    const bad = [
      ["export", "all", "--out"], // needs a value
      ["export", "all", "--force=yes"], // a flag with a value
      ["export", "all", "--out", "a", "--out", "b"], // twice
      ["import"], // missing <file>
      ["import", "a.zip", "b.zip"], // too many
      ["import", "a.zip", "--duplicates", "merge"], // not a choice
      ["openemr", "test", "both"], // argument choice
      ["openemr", "send"], // needs --patients or --mission
      ["openemr", "send", "--patients", "1", "--mission", "A"], // not both
      ["openemr", "recipe", "--docker", "--sql"], // at most one
      ["openemr", "recipe", "--out", "x.sh"], // --out only with --script
      ["openemr", "connect", "https://o.example.org", "--fingerprint", "sha256:x"], // needs --trust-certificate
      ["frobnicate"],
      ["-x"],
    ];
    for (const argv of bad) expect(() => parseArgv(argv)).toThrow(UsageError);
  });
  test("help and version need no arguments", () => {
    expect(parseArgv(["import", "--help"]).help).toBe(true);
    expect(parseArgv(["help", "openemr", "send"]).help).toBe(true);
    expect(parseArgv(["-h"]).help).toBe(true);
    expect(parseArgv(["--version"]).version).toBe(true);
  });
});

describe("run", () => {
  test("firstline --help prints every command, exit 0", async () => {
    const t = io();
    expect(await run(["--help"], t.io)).toBe(ExitCode.Ok);
    expect(t.out.join("")).toContain("openemr recipe");
    expect(t.err).toEqual([]);
  });
  test("firstline alone shows help on stderr, exit 2", async () => {
    const t = io();
    expect(await run([], t.io)).toBe(ExitCode.Usage);
    expect(t.err.join("")).toContain("Usage: firstline <command>");
  });
  test("a command's --help lists its options", async () => {
    const t = io();
    expect(await run(["openemr", "recipe", "--help"], t.io)).toBe(ExitCode.Ok);
    const text = t.out.join("");
    for (const o of ["--docker", "--sql", "--script", "--out", "--force", "--server", "--json"]) expect(text).toContain(o);
  });
  test("a group without a command lists the group", async () => {
    const t = io();
    expect(await run(["openemr"], t.io)).toBe(ExitCode.Usage);
    expect(t.err.join("")).toContain("openemr pull");
  });
  test("--version", async () => {
    const t = io();
    expect(await run(["--version"], t.io)).toBe(ExitCode.Ok);
    expect(t.out.join("")).toMatch(/^firstline \d+\.\d+\.\d+ \(contract \d+\.\d+\)\n$/);
  });
  test("usage errors exit 2 with a pointer to help", async () => {
    const t = io();
    expect(await run(["export", "all", "--nope"], t.io)).toBe(ExitCode.Usage);
    expect(t.err.join("")).toContain("See firstline export all --help");
  });
  test("commands not built yet say so, exit 1", async () => {
    // Uses a command without a handler; once every package has landed there is none left.
    const missing = COMMANDS.find((c) => !HANDLERS[commandName(c)]);
    if (!missing) return;
    const t = io();
    expect(await run([...missing.path, ...missing.args.filter((a) => a.required).map((a) => a.choices?.[0] ?? "x")], t.io)).toBe(ExitCode.Failed);
    expect(t.err.join("")).toContain("isn't built yet");
  });
});
