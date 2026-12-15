import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ExitCode, type CliResult } from "@firstline/shared/cli";
import { PAIR_CODE_TYPED, json, startFirstline, tempConfig } from "./fakeServer.test";

// The bundled file, run by Node as users run it (CD1): login with the code on stdin, a real
// SIGINT in the middle of `jobs watch` (CD7), and --json from the built file.

const node = Bun.which("node");
const cliDir = join(import.meta.dir, "..");
let outDir = "";
let bundle = "";

beforeAll(() => {
  outDir = mkdtempSync(join(tmpdir(), "fl-cli-build-"));
  bundle = join(outDir, "firstline.mjs");
  const b = Bun.spawnSync(["bun", "build", "src/bin.ts", "--target=node", "--format=esm", `--outfile=${bundle}`], { cwd: cliDir });
  if (b.exitCode !== 0) throw new Error(b.stderr.toString());
});
afterAll(() => rmSync(outDir, { recursive: true, force: true }));

async function runNode(args: string[], env: Record<string, string>, stdin?: string) {
  const p = Bun.spawn([node!, bundle, ...args], {
    env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", ...env },
    stdin: stdin === undefined ? "ignore" : new Blob([stdin]),
    stdout: "pipe",
    stderr: "pipe",
  });
  const [code, out, err] = await Promise.all([p.exited, new Response(p.stdout).text(), new Response(p.stderr).text()]);
  return { code, out, err };
}

describe.skipIf(!node)("the built file under Node", () => {
  test("is built, and prints its version", async () => {
    expect(existsSync(bundle)).toBe(true);
    expect(statSync(bundle).size).toBeGreaterThan(1000);
    const r = await runNode(["--version"], {});
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/^firstline \d+\.\d+\.\d+ \(contract \d+\.\d+\)/);
  });

  test("login from stdin, whoami --json, then Ctrl-C during jobs watch: exit 130, job left", async () => {
    const fl = startFirstline();
    const tmp = tempConfig();
    const env = { FIRSTLINE_CONFIG: tmp.dir };
    try {
      const login = await runNode(["login", fl.server], env, `${PAIR_CODE_TYPED}\n`);
      expect(login.err).toBe("");
      expect(login.code).toBe(0);

      const who = await runNode(["whoami", "--json"], env);
      expect(who.code).toBe(0);
      const r = JSON.parse(who.out) as CliResult;
      expect(r.cli.exitCode).toBe(0);

      // A job another caller holds: the CLI waits out a long Retry-After between steps.
      let steps = 0;
      let cancels = 0;
      const running = { id: "job-1", kind: "export_all", status: "running", counts: { Patient: 3 }, report: null, fileName: null, fileSize: null, error: null, steps: 1, createdById: null, createdByName: null, createdAt: "2026-12-14T12:00:00.000Z", startedAt: null, finishedAt: null, needsStep: false };
      fl.fake.on("GET /api/admin/data-exchange/jobs/job-1", (req) => (fl.bearerOk(req) ? json({ job: running }) : json({ error: "no" }, 401)));
      fl.fake.on("POST /api/admin/data-exchange/jobs/job-1/step", () => {
        steps++;
        return json({ job: running }, 200, { "Retry-After": "30" });
      });
      fl.fake.on("POST /api/admin/data-exchange/jobs/job-1/cancel", () => {
        cancels++;
        return json({ job: running });
      });

      const started = Date.now();
      const p = Bun.spawn([node!, bundle, "jobs", "watch", "job-1"], {
        env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", ...env },
        stdin: "ignore",
        stdout: "pipe",
        stderr: "pipe",
      });
      while (steps === 0 && Date.now() - started < 10_000) await Bun.sleep(50);
      expect(steps).toBe(1);
      p.kill("SIGINT");
      const [code, err] = await Promise.all([p.exited, new Response(p.stderr).text()]);
      expect(code).toBe(ExitCode.Interrupted);
      expect(err).toContain("Job job-1");
      expect(err).toContain("firstline jobs watch job-1");
      expect(Date.now() - started).toBeLessThan(10_000);
      expect(cancels).toBe(0);
      expect(steps).toBe(1);
    } finally {
      fl.fake.stop();
      tmp.cleanup();
    }
  }, 20_000);
});
