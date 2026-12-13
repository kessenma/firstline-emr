// apps/web/components/adminDashboard/sections/data-exchange/PeoplePanel.tsx
// Read-only list of staff named in imported files (D9). They are not users; no invite here.
"use client";

import React from "react";
import { formatWhen, Panel } from "./parts";
import type { DataExchangeViewModel } from "./DataExchangeViewModel";

/** The other system's host, or the value itself when it isn't a URL. */
export function sourceLabel(sourceSystem: string): string {
  try {
    return new URL(sourceSystem).host || sourceSystem;
  } catch {
    return sourceSystem;
  }
}

export function PeoplePanel({ vm }: { vm: DataExchangeViewModel }) {
  return (
    <Panel
      title="People from OpenEMR"
      description={
        <>
          Doctors and nurses named in imported files. Their names stay on the records they wrote.
          They are not users here and can&apos;t sign in.
        </>
      }
    >
      {vm.peopleLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
      {vm.peopleError && !vm.peopleLoading && (
        <p className="text-sm text-destructive">{vm.peopleError.message}</p>
      )}
      {!vm.peopleLoading && !vm.peopleError && vm.people.length === 0 && (
        <p className="text-sm text-muted-foreground">Nobody yet. People appear here after an import.</p>
      )}
      {vm.people.length > 0 && (
        <div className="overflow-x-auto rounded-md border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Name</th>
                <th className="px-3 py-2 text-left font-medium">Role</th>
                <th className="px-3 py-2 text-left font-medium">Email</th>
                <th className="px-3 py-2 text-left font-medium">Phone</th>
                <th className="px-3 py-2 text-right font-medium">Records</th>
                <th className="px-3 py-2 text-left font-medium">From</th>
              </tr>
            </thead>
            <tbody>
              {vm.people.map((p) => (
                <tr key={p.id} className="border-t border-border align-top">
                  <td className="px-3 py-2">
                    <div className="flex flex-col">
                      <span className="font-medium">{p.name}</span>
                      {p.linkedUserId && <span className="text-xs text-muted-foreground">Now a user here</span>}
                    </div>
                  </td>
                  <td className="px-3 py-2">{p.role ?? "—"}</td>
                  <td className="px-3 py-2 break-all">{p.email ?? "—"}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{p.phone ?? "—"}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{p.recordCount.toLocaleString()}</td>
                  <td className="px-3 py-2">
                    <div className="flex flex-col">
                      <span>{sourceLabel(p.sourceSystem)}</span>
                      <span className="text-xs text-muted-foreground">{`First seen ${formatWhen(p.createdAt)}`}</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
