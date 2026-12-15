import { describe, expect, test } from "bun:test";
import { CLI_CONTRACT, ExitCode, type CliResult } from "@firstline/shared/cli";
import { CliError, Output, expiryWarning } from "./output";
import { CLI_VERSION } from "./version";
import { testIo } from "./fakeServer.test";

const NOW = new Date("2026-12-14T12:00:00.000Z");
const inDays = (d: number) => new Date(NOW.getTime() + d * 24 * 3600 * 1000).toISOString();

describe("expiry warning (CD15)", () => {
  test("none with more than 7 days left", () => {
    expect(expiryWarning(inDays(8), NOW)).toBeNull();
  });
  test("7, 3 and 1 days, and expired", () => {
    expect(expiryWarning(inDays(7), NOW)!.message).toBe(
      "This key expires in 7 days (2026-12-21). Make a new key in Data exchange and run firstline login again.",
    );
    expect(expiryWarning(inDays(3), NOW)!.daysLeft).toBe(3);
    const day = expiryWarning(inDays(0.5), NOW)!;
    expect(day.code).toBe("key_expiring");
    expect(day.message).toContain("expires within 24 hours (2026-12-15)");
    const gone = expiryWarning(inDays(-1), NOW)!;
    expect(gone.code).toBe("key_expired");
    expect(gone.daysLeft).toBe(0);
    expect(gone.message).toBe("This key expired on 2026-12-13. Make a new key in Data exchange and run firstline login again.");
  });
});

describe("Output", () => {
  test("human text on stdout, progress on stderr", () => {
    const t = testIo();
    const o = new Output(t.io, { command: "jobs", json: false, quiet: false });
    o.line("hello");
    o.progress("working");
    expect(t.stdout()).toBe("hello\n");
    expect(t.stderr()).toBe("working\n");
    expect(o.finish(ExitCode.Ok)).toBe(ExitCode.Ok);
    expect(t.stdout()).toBe("hello\n");
  });

  test("--quiet keeps errors and warnings only", () => {
    const t = testIo();
    const o = new Output(t.io, { command: "jobs", json: false, quiet: true });
    o.line("hello");
    o.progress("working");
    o.setJob("job-1");
    o.warn(expiryWarning(inDays(3), NOW)!);
    o.error("broken");
    expect(t.stdout()).toBe("");
    expect(t.stderr()).toContain("This key expires in 3 days");
    expect(t.stderr()).toContain("broken");
    expect(t.stderr()).not.toContain("job-1");
  });

  test("a warning prints once per command", () => {
    const t = testIo();
    const o = new Output(t.io, { command: "whoami", json: false, quiet: false });
    o.warn(expiryWarning(inDays(3), NOW)!);
    o.warn(expiryWarning(inDays(3), NOW)!);
    expect(t.stderr().match(/expires in 3 days/g)?.length).toBe(1);
  });

  test("--json prints exactly one CliResult with the cli block", () => {
    const t = testIo();
    const o = new Output(t.io, { command: "jobs show", json: true, quiet: false });
    o.line("not printed");
    o.setJob("job-1");
    o.addFile("/tmp/x.zip");
    o.warn(expiryWarning(inDays(3), NOW)!);
    o.finish(ExitCode.DoneWithProblems, { job: { id: "job-1" } });
    const lines = t.stdout().trim().split("\n");
    expect(lines.length).toBe(1);
    const r = JSON.parse(lines[0]) as CliResult;
    expect(r.cli).toEqual({
      command: "jobs show",
      exitCode: 7,
      files: ["/tmp/x.zip"],
      warnings: [expiryWarning(inDays(3), NOW)!],
      cliVersion: CLI_VERSION,
      contract: CLI_CONTRACT,
      jobId: "job-1",
    });
    expect(r.job).toEqual({ id: "job-1" });
    // The job id still goes to stderr first, for cron logs.
    expect(t.stderr()).toContain("job-1");
  });

  test("fail() maps a CliError to its exit code and resume line", () => {
    const t = testIo();
    const o = new Output(t.io, { command: "jobs watch", json: true, quiet: false });
    o.setJob("job-9");
    const code = o.fail(new CliError(ExitCode.Unreachable, "Couldn't reach the server"));
    expect(code).toBe(ExitCode.Unreachable);
    expect(t.stderr()).toContain("Couldn't reach the server");
    expect(t.stderr()).toContain("firstline jobs watch job-9");
    const r = JSON.parse(t.stdout()) as CliResult;
    expect(r.cli.exitCode).toBe(8);
    expect(r.error).toBe("Couldn't reach the server");
  });

  test("fail() turns an abort into 130 and names the job", () => {
    const t = testIo();
    const o = new Output(t.io, { command: "jobs watch", json: false, quiet: true });
    o.setJob("job-9");
    expect(o.fail(new DOMException("Aborted", "AbortError"))).toBe(ExitCode.Interrupted);
    expect(t.stderr()).toContain("firstline jobs watch job-9");
  });

  test("fail() hides the text of unexpected errors", () => {
    const t = testIo();
    const o = new Output(t.io, { command: "whoami", json: false, quiet: false });
    expect(o.fail(new Error("secret detail /home/x"))).toBe(ExitCode.Failed);
    expect(t.stderr()).not.toContain("secret detail");
  });
});
