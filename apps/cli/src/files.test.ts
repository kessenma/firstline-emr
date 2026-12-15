import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ExitCode } from "@firstline/shared/cli";
import { checkTarget, countLines, outTarget, PrivateFile, type BinaryStdout } from "./files";
import { CliError } from "./output";

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "fl-files-"));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const tty: BinaryStdout = { isTTY: true, write: async () => {} };
const pipe: BinaryStdout = { isTTY: false, write: async () => {} };

function usage(fn: () => unknown): string {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(CliError);
    expect((err as CliError).exitCode).toBe(ExitCode.Usage);
    return (err as CliError).message;
  }
  throw new Error("expected a usage error");
}

describe("--out", () => {
  test("- is stdout, a trailing slash or an existing folder is a folder, anything else a zip", () => {
    expect(outTarget("-", "d.zip", { cwd: root })).toEqual({ kind: "stdout" });
    expect(outTarget("exports/", "d.zip", { cwd: root })).toEqual({ kind: "dir", path: join(root, "exports") });
    mkdirSync(join(root, "there"));
    expect(outTarget("there", "d.zip", { cwd: root })).toEqual({ kind: "dir", path: join(root, "there") });
    expect(outTarget("charts.zip", "d.zip", { cwd: root })).toEqual({ kind: "file", path: join(root, "charts.zip") });
    expect(outTarget(undefined, "firstline-export-2026-12-14.zip", { cwd: root })).toEqual({
      kind: "file",
      path: join(root, "firstline-export-2026-12-14.zip"),
    });
  });

  test("a single file target never turns into a folder", () => {
    expect(outTarget("bundle.json", "x.json", { cwd: root, folders: false })).toEqual({ kind: "file", path: join(root, "bundle.json") });
    expect(usage(() => outTarget("dir/", "x.json", { cwd: root, folders: false }))).toContain("file");
  });
});

describe("checkTarget", () => {
  test("an existing file is refused without --force (exit 2)", () => {
    writeFileSync(join(root, "charts.zip"), "old");
    const t = outTarget("charts.zip", "d.zip", { cwd: root });
    expect(usage(() => checkTarget(t, { force: false, json: false, stdout: pipe }))).toContain("--force");
    checkTarget(t, { force: true, json: false, stdout: pipe });
  });

  test("a folder is refused when one of the files would be replaced", () => {
    mkdirSync(join(root, "out"));
    writeFileSync(join(root, "out", "Patient.ndjson"), "old");
    const t = outTarget("out/", "d.zip", { cwd: root });
    expect(usage(() => checkTarget(t, { force: false, json: false, stdout: pipe, names: ["Patient.ndjson"] }))).toContain("Patient.ndjson");
    checkTarget(t, { force: false, json: false, stdout: pipe, names: ["Condition.ndjson"] });
  });

  test("the folder of a file must exist", () => {
    const t = outTarget("missing/charts.zip", "d.zip", { cwd: root });
    expect(usage(() => checkTarget(t, { force: false, json: false, stdout: pipe }))).toContain("missing");
  });

  test("patient data is not written to a terminal unless --force (Q150)", () => {
    expect(usage(() => checkTarget({ kind: "stdout" }, { force: false, json: false, stdout: tty }))).toContain("terminal");
    checkTarget({ kind: "stdout" }, { force: true, json: false, stdout: tty });
    checkTarget({ kind: "stdout" }, { force: false, json: false, stdout: pipe });
  });

  test("--json and --out - both want stdout", () => {
    expect(usage(() => checkTarget({ kind: "stdout" }, { force: false, json: true, stdout: pipe }))).toContain("--json");
  });
});

async function* parts(...texts: string[]) {
  for (const t of texts) yield new TextEncoder().encode(t);
}

describe("PrivateFile", () => {
  test("is written owner-only and appears only when committed", async () => {
    const path = join(root, "charts.zip");
    const f = await PrivateFile.create(path);
    await f.sink.write(new TextEncoder().encode("zip bytes"));
    expect(existsSync(path)).toBe(false);
    await f.commit({ force: false });
    expect(readFileSync(path, "utf8")).toBe("zip bytes");
    expect(statSync(path).mode & 0o777).toBe(0o600);
    expect(readdirSync(root)).toEqual(["charts.zip"]);
  });

  test("never replaces a file that appeared meanwhile, unless forced", async () => {
    const path = join(root, "charts.zip");
    const f = await PrivateFile.create(path);
    await f.sink.write(new TextEncoder().encode("new"));
    writeFileSync(path, "someone else's");
    await expect(f.commit({ force: false })).rejects.toThrow(CliError);
    expect(readFileSync(path, "utf8")).toBe("someone else's");
    expect(readdirSync(root)).toEqual(["charts.zip"]);

    const g = await PrivateFile.create(path);
    await g.sink.write(new TextEncoder().encode("new"));
    await g.commit({ force: true });
    expect(readFileSync(path, "utf8")).toBe("new");
    expect(statSync(path).mode & 0o777).toBe(0o600);
  });

  test("a failed write leaves nothing behind (disk full, broken download)", async () => {
    const path = join(root, "charts.zip");
    const f = await PrivateFile.create(path);
    await f.sink.write(new TextEncoder().encode("half"));
    await f.discard();
    expect(readdirSync(root)).toEqual([]);
  });
});

describe("countLines", () => {
  test("counts NDJSON lines while passing the bytes on", async () => {
    const seen: string[] = [];
    const counter = countLines(parts('{"a":1}\n{"a"', ':2}\n', '{"a":3}'));
    for await (const c of counter.chunks) seen.push(new TextDecoder().decode(c));
    expect(seen.join("")).toBe('{"a":1}\n{"a":2}\n{"a":3}');
    expect(counter.lines()).toBe(3);
    expect(counter.bytes()).toBe(23);
  });

  test("an empty file has no lines", async () => {
    const counter = countLines(parts());
    for await (const _ of counter.chunks) void _;
    expect(counter.lines()).toBe(0);
  });
});
