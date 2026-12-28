import { describe, expect, test } from "bun:test";
import { serverConfigStatus } from "@firstline/shared/server-config";
import { buildReport } from "./report";

describe("buildReport", () => {
  test("lists names and states but never a value or hint", () => {
    const secret = "re_supersecretvalue1234567";
    const db = "postgresql://firstline:hunter2pass@postgres:5432/firstline";
    const features = serverConfigStatus({
      RESEND_API_KEY: secret,
      DATABASE_URL: db,
      NEXTAUTH_SECRET: "nextauthsecretvalue-0987654321",
      TELEGRAM_BOT_TOKEN: "123456:AAbbCCddEEffGGhhIIjjKKllMMnnOOpp",
    });
    const text = buildReport({
      features,
      checks: [{ id: "database", label: "Database", ok: true, detail: "Connected." }],
      version: { version: "1.2.0+3.abc1234", commit: "abc1234def", shortCommit: "abc1234", branch: "main", repo: "kessenma/firstline-emr", status: "behind", behindBy: 3 },
      runtime: {
        generatedAt: new Date("2026-12-12T00:00:00Z"),
        address: "https://emr.example.org",
        node: "v22.0.0",
        postgres: "17.2",
        migrations: 53,
        uptimeSeconds: 90061,
        memoryMb: { total: 3900, free: 1200 },
        processRssMb: 310,
      },
    });
    expect(text).toContain("RESEND_API_KEY");
    expect(text).toContain("  version     1.2.0+3.abc1234");
    expect(text).toContain("3 commits behind main");
    expect(text).toContain("1d 1h");
    expect(text).toContain("ok   Database: Connected.");
    for (const leaked of ["supersecret", "hunter2", "nextauthsecret", "AAbbCC", "re…67", "…pp"]) {
      expect(text).not.toContain(leaked);
    }
  });
});
