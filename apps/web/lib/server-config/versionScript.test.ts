// scripts/release/version.sh writes the FIRSTLINE_VERSION build argument; serverVersion.ts reads
// it back. This runs the script in a throwaway git repository and checks that every shape it
// prints is one the server accepts (docs/features/versions-and-whats-new/plan.md, D12).
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { execFileSync } from "child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join, resolve } from "path";
import { parseSemver, versionLabel } from "@firstline/shared/version";
import { serverVersion } from "./serverVersion";

const SCRIPT = resolve(import.meta.dir, "../../../../scripts/release/version.sh");
let dir = "";

function git(...args: string[]): string {
  return execFileSync("git", args, {
    cwd: dir,
    encoding: "utf8",
    env: {
      ...process.env,
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_AUTHOR_NAME: "t",
      GIT_AUTHOR_EMAIL: "t@example.org",
      GIT_COMMITTER_NAME: "t",
      GIT_COMMITTER_EMAIL: "t@example.org",
    },
  }).trim();
}

let n = 0;
function commit(): string {
  writeFileSync(join(dir, "file.txt"), String(++n));
  git("add", "file.txt");
  git("commit", "-q", "-m", `change ${n}`);
  return git("rev-parse", "--short=7", "HEAD");
}

function run(): string {
  return execFileSync("sh", [join(dir, "scripts/release/version.sh")], { encoding: "utf8" }).trim();
}

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "fl-version-"));
  git("init", "-q");
  mkdirSync(join(dir, "scripts/release"), { recursive: true });
  copyFileSync(SCRIPT, join(dir, "scripts/release/version.sh"));
});

afterAll(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
});

describe("scripts/release/version.sh", () => {
  test("no release tag: 0.0.0-<commit>", () => {
    const sha = commit();
    expect(run()).toBe(`0.0.0-${sha}`);
    git("tag", "not-a-release");
    expect(run()).toBe(`0.0.0-${sha}`);
    expect(versionLabel(run())).toBe("no release yet");
  });

  test("on a release tag: the plain number", () => {
    git("tag", "-a", "v1.2.0", "-m", "Firstline 1.2.0");
    expect(run()).toBe("1.2.0");
  });

  test("commits after the tag: the count and the commit as build metadata", () => {
    commit();
    const sha = commit();
    expect(run()).toBe(`1.2.0+2.${sha}`);
    expect(versionLabel(run())).toBe("1.2.0 plus 2 commits");
  });

  test("a prerelease tag keeps its hyphens", () => {
    git("tag", "v1.3.0-rc.1");
    expect(run()).toBe("1.3.0-rc.1");
    const sha = commit();
    expect(run()).toBe(`1.3.0-rc.1+1.${sha}`);
  });

  test("every shape it prints is accepted by the server as is", () => {
    const out = run();
    expect(parseSemver(out)).not.toBeNull();
    expect(serverVersion({ FIRSTLINE_BUILD_VERSION: out }, "1.0")).toBe(out);
  });
});
