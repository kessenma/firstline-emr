// apps/web/components/adminDashboard/sections/phone-builds/PhoneBuildsView.tsx
//
// Admin, Phone Builds (System Tools): each person's phones with the app build they run and
// when each was last seen, and how many phones are below the minimum build or on a build too
// old to say (PRG10). The minimum per platform is a server setting, shown here, set in
// Server Setup. Read-only.
"use client";

import { formatDistanceToNow } from "date-fns";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FIRST_VERSION_THAT_REPORTS, type PhoneBuildRow, type PhoneMinimums } from "@firstline/shared/version";
import { usePhoneBuildsViewModel } from "./PhoneBuildsViewModel";

const PLATFORM_NAMES = { ios: "iPhone", android: "Android" } as const;

function platformName(platform: PhoneBuildRow["platform"]): string {
  return platform ? PLATFORM_NAMES[platform] : "Phone";
}

function minimumLine(minimums: PhoneMinimums): string {
  const one = (p: keyof PhoneMinimums) =>
    `${PLATFORM_NAMES[p]} ${minimums[p] === null ? "none" : `build ${minimums[p]}`}`;
  return `Minimum: ${one("ios")} · ${one("android")}`;
}

function phones(n: number): string {
  return `${n} ${n === 1 ? "phone" : "phones"}`;
}

function StatusChip({ status }: { status: PhoneBuildRow["status"] }) {
  if (status === "below_minimum") {
    return (
      <span className="rounded-full border border-red-600/40 px-2 py-0.5 text-xs text-red-700 dark:text-red-400">
        Below the minimum
      </span>
    );
  }
  if (status === "unknown") {
    return (
      <span className="rounded-full border border-amber-600/40 px-2 py-0.5 text-xs text-amber-800 dark:text-amber-300">
        Unknown build
      </span>
    );
  }
  return null;
}

export default function PhoneBuildsView() {
  const vm = usePhoneBuildsViewModel();
  const report = vm.report;

  return (
    <div className="flex flex-col gap-4" data-testid="phone-builds">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">
          Which Firstline app build each signed-in phone runs, and when it last reached this server.
          Phones on a build below the minimum are asked to update and stop syncing until they do;
          their data stays on the phone.
        </p>
        <Button type="button" intent="outline" size="sm" onClick={() => vm.refresh()} disabled={vm.isRefreshing}>
          <RefreshCw className="mr-2 h-4 w-4" />
          Refresh
        </Button>
      </div>

      {vm.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
      {vm.error ? <p className="text-sm text-red-700 dark:text-red-400">{vm.error}</p> : null}

      {report ? (
        <>
          <div className="flex flex-col gap-1 rounded-lg border border-border bg-card p-4">
            <p
              className={
                report.counts.belowMinimum > 0
                  ? "font-medium text-red-700 dark:text-red-400"
                  : "font-medium"
              }
              data-testid="phone-builds-below"
            >
              {`${phones(report.counts.belowMinimum)} on a build older than the minimum`}
            </p>
            <p
              className={report.counts.unknown > 0 ? "text-amber-800 dark:text-amber-300" : "text-muted-foreground"}
              data-testid="phone-builds-unknown"
            >
              {`${phones(report.counts.unknown)} on an unknown build (older than ${FIRST_VERSION_THAT_REPORTS})`}
            </p>
            <p className="text-sm text-muted-foreground">
              {`${phones(report.counts.phones)} signed in · ${minimumLine(report.minimums)}`}
            </p>
            <p className="text-xs text-muted-foreground">
              The minimum is set per platform in Server Setup (PHONE_MIN_BUILD_IOS, PHONE_MIN_BUILD_ANDROID);
              empty means no minimum. Unknown builds are never refused: they are too old to show the
              update notice.
            </p>
          </div>

          {vm.people.length === 0 ? (
            <p className="text-sm text-muted-foreground">No phones are signed in.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs uppercase text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">Person</th>
                    <th className="py-2 pr-3 font-medium">Phone</th>
                    <th className="py-2 pr-3 font-medium">Build</th>
                    <th className="py-2 font-medium">Last seen</th>
                  </tr>
                </thead>
                <tbody>
                  {vm.people.flatMap((person) =>
                    person.phones.map((phone, i) => (
                      <tr key={`${person.userId}-${i}`} className="border-b border-border align-top">
                        <td className="py-2 pr-3">
                          {i === 0 ? (
                            <div className="flex flex-col">
                              <span>{person.name}</span>
                              {person.email ? (
                                <span className="text-xs text-muted-foreground">{person.email}</span>
                              ) : null}
                            </div>
                          ) : null}
                        </td>
                        <td className="py-2 pr-3">{platformName(phone.platform)}</td>
                        <td className="py-2 pr-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono">{phone.label}</span>
                            <StatusChip status={phone.status} />
                          </div>
                        </td>
                        <td className="py-2 whitespace-nowrap" title={new Date(phone.lastSeenAt).toLocaleString()}>
                          {formatDistanceToNow(new Date(phone.lastSeenAt), { addSuffix: true })}
                        </td>
                      </tr>
                    )),
                  )}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
