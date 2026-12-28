// Docs: https://docs.firstline.care/self-hosting/running-your-server/
// apps/web/lib/server-config/report.ts
//
// The plain-text diagnostic report an admin copies from Server Setup for a
// support request (docs/features/admin-first-class-plan.md, D4). It lists
// names, states and versions only: never a setting's value or hint, never
// patient data.

import type { FeatureStatus } from "@firstline/shared/server-config";
import type { ServerCheck } from "./checks";
import type { VersionInfo } from "./version";

export interface ReportRuntime {
  generatedAt: Date;
  address: string | null;
  node: string;
  postgres: string | null;
  migrations: number | null;
  uptimeSeconds: number;
  memoryMb: { total: number; free: number };
  processRssMb: number;
}

const mark = (ok: boolean | null) => (ok === true ? "ok  " : ok === false ? "FAIL" : "--  ");

function duration(seconds: number): string {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export function buildReport(input: {
  features: FeatureStatus[];
  checks: ServerCheck[];
  version: VersionInfo;
  runtime: ReportRuntime;
}): string {
  const { features, checks, version, runtime } = input;
  const lines: string[] = [];
  lines.push("Firstline diagnostic report");
  lines.push(`Generated ${runtime.generatedAt.toISOString()}`);
  lines.push("");
  lines.push("Version");
  lines.push(`  version     ${version.version}`);
  lines.push(`  commit      ${version.commit ?? "unknown"}`);
  lines.push(`  branch      ${version.branch ?? "unknown"}`);
  lines.push(`  repository  ${version.repo}`);
  const update =
    version.status === "behind"
      ? `${version.behindBy} commit${version.behindBy === 1 ? "" : "s"} behind ${version.branch}`
      : version.status === "current"
        ? "up to date"
        : version.status === "off"
          ? "check turned off"
          : version.status === "error"
            ? `couldn't check (${version.error})`
            : "unknown";
  lines.push(`  updates     ${update}`);
  lines.push("");
  lines.push("Server");
  lines.push(`  address     ${runtime.address ?? "not set"}`);
  lines.push(`  node        ${runtime.node}`);
  lines.push(`  postgres    ${runtime.postgres ?? "unknown"}`);
  lines.push(`  migrations  ${runtime.migrations ?? "unknown"} applied`);
  lines.push(`  uptime      ${duration(runtime.uptimeSeconds)} (web app)`);
  lines.push(
    `  memory      ${runtime.memoryMb.free} MB free of ${runtime.memoryMb.total} MB; web app uses ${runtime.processRssMb} MB`,
  );
  lines.push("");
  lines.push("Checks");
  for (const c of checks) lines.push(`  ${mark(c.ok)} ${c.label}: ${c.detail}`);
  lines.push("");
  lines.push("Features (state; settings not set)");
  for (const f of features) {
    const missing = f.missing.length ? `; missing ${f.missing.join(", ")}` : "";
    lines.push(`  ${f.state.padEnd(7)} ${f.label} [${f.level}]${missing}`);
  }
  lines.push("");
  lines.push("Settings that are set (names only)");
  const set = features.flatMap((f) => f.vars.filter((v) => v.set).map((v) => v.name));
  for (let i = 0; i < set.length; i += 4) lines.push(`  ${set.slice(i, i + 4).join(", ")}`);
  lines.push("");
  lines.push("No setting values, secrets or patient data are in this report.");
  return lines.join("\n");
}
