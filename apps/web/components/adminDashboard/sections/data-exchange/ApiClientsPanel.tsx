// Docs: https://docs.firstline.care/openemr/api/
// apps/web/components/adminDashboard/sections/data-exchange/ApiClientsPanel.tsx
// "API clients" in Data exchange (Phase 7, phase-7-fhir-api.md → Admin screen): other systems
// that may read this server over FHIR. The list (name, client id, record types, patients, bulk,
// last used, requests and refusals in 24 hours, state), the register / edit form, the details to
// give the other system (client id, FHIR base, token URL), and Revoke with a confirm naming the
// client. Nothing secret is shown: keys appear as key ids and short thumbprints only.
"use client";

import React from "react";
import { Ban, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/CopyButton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/utils/classNames";
import type { ApiClientView } from "@/lib/fhir/api/api";
import { ApiClientForm } from "./ApiClientForm";
import { API_DOCS_URL, lastUsedText, patientsSummary, typesSummary, usageText } from "./apiClientsDisplay";
import { apiExportTitle, describeJob, runSummary } from "./jobDisplay";
import { formatFinish, formatWhen, Panel, StatusBadge } from "./parts";
import type { DataExchangeViewModel } from "./DataExchangeViewModel";
import { useApiClientsViewModel, type ApiClientsViewModel } from "./useApiClientsViewModel";

export function ApiClientsPanel({ vm }: { vm: DataExchangeViewModel }) {
  const avm = useApiClientsViewModel(vm);
  return <ApiClientsPanelView avm={avm} />;
}

export function ApiClientsPanelView({ avm }: { avm: ApiClientsViewModel }) {
  const active = avm.clients.filter((c) => c.state === "active").length;
  return (
    <Panel
      title="API clients"
      description="Other systems that may read records from this server over FHIR. They can't change anything."
      actions={
        avm.form.kind === "closed" ? (
          <Button intent="primary" type="button" size="sm" onClick={avm.openRegister}>
            <Plus className="mr-1 h-4 w-4" aria-hidden />
            Register a system
          </Button>
        ) : null
      }
    >
      {avm.form.kind !== "closed" && <ApiClientForm avm={avm} />}
      {avm.loading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : avm.loadError ? (
        <p className="text-sm text-destructive">{avm.loadError.message || "Couldn't load the API clients."}</p>
      ) : avm.clients.length === 0 ? (
        avm.form.kind === "closed" && (
          <p className="text-sm text-muted-foreground">
            None yet. Until you register one, the FHIR API stays off on this server.
          </p>
        )
      ) : (
        <>
          {active === 0 && <p className="text-sm text-muted-foreground">Every client is revoked, so the FHIR API is off.</p>}
          <ul className="flex flex-col gap-2" data-testid="api-clients-list">
            {avm.clients.map((c) => (
              <ClientRow key={c.id} c={c} avm={avm} />
            ))}
          </ul>
        </>
      )}
      <RevokeDialog avm={avm} />
      <ApiExportsList avm={avm} />
    </Panel>
  );
}

/**
 * The clients' bulk exports, newest first (Kyle, 2026-12-15): when, which client, at which level,
 * how far, the records per type and when it finished. No download or Open: the files are that
 * system's. "Show more" asks for 20 more.
 */
function ApiExportsList({ avm }: { avm: ApiClientsViewModel }) {
  const rows = avm.apiExports;
  return (
    <section className="flex flex-col gap-2" aria-labelledby="dx-api-exports-title" data-testid="api-exports">
      <div className="flex flex-col gap-0.5">
        <h3 id="dx-api-exports-title" className="text-sm font-medium">
          Exports by these systems
        </h3>
        <p className="text-xs text-muted-foreground">
          Bulk exports the systems above ran over the FHIR API, newest first. The files are theirs, so there is nothing to
          download here.
        </p>
      </div>
      {avm.apiExportsLoading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : avm.apiExportsError && !rows.length ? (
        <p className="text-sm text-red-700 dark:text-red-400">{avm.apiExportsError.message || "Couldn't load the exports."}</p>
      ) : !rows.length ? (
        <p className="text-sm text-muted-foreground">None yet.</p>
      ) : (
        <>
          <div className="overflow-x-auto rounded-md border border-border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Started</th>
                  <th className="px-3 py-2 text-left font-medium">System</th>
                  <th className="px-3 py-2 text-left font-medium">Level</th>
                  <th className="px-3 py-2 text-left font-medium">Status</th>
                  <th className="px-3 py-2 text-left font-medium">Records</th>
                  <th className="px-3 py-2 text-left font-medium">Finished</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((job) => {
                  const t = apiExportTitle(job);
                  return (
                    <tr key={job.id} className="border-t border-border align-top" data-testid="api-export-row">
                      <td className="px-3 py-2 whitespace-nowrap">{formatWhen(job.startedAt ?? job.createdAt)}</td>
                      <td className="px-3 py-2 break-words">{t.clientName}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{t.level}</td>
                      <td className="px-3 py-2">
                        <StatusBadge status={describeJob(job, { live: false })} />
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">{runSummary(job) || "—"}</td>
                      <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">
                        {job.finishedAt ? formatFinish(job.startedAt ?? job.createdAt, job.finishedAt) : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {avm.apiExportsMore && (
            <div>
              <Button type="button" intent="outline" size="sm" onClick={avm.showMoreExports} disabled={avm.apiExportsFetching}>
                {avm.apiExportsFetching ? "Loading…" : "Show more"}
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-sm">{children}</span>
    </div>
  );
}

function ClientRow({ c, avm }: { c: ApiClientView; avm: ApiClientsViewModel }) {
  const revoked = c.state === "revoked";
  const open = avm.detailsId === c.id;
  const editingThis = avm.form.kind === "edit" && avm.form.id === c.id;
  return (
    <li
      className={cn("flex flex-col gap-3 rounded-md border border-border p-3", revoked && "opacity-60", editingThis && "border-primary")}
      data-testid={`api-client-${c.id}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium break-words">{c.name}</span>
            <StatusBadge status={revoked ? { label: "Revoked", tone: "muted", paused: false } : { label: "Active", tone: "good", paused: false }} />
          </div>
          {c.contact && <span className="text-xs text-muted-foreground break-words">{c.contact}</span>}
        </div>
        {!revoked && (
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" intent="outline" onClick={() => avm.toggleDetails(c.id)} aria-expanded={open}>
              {open ? "Hide details" : "Connection details"}
            </Button>
            <Button type="button" size="sm" intent="outline" onClick={() => avm.openEdit(c)} disabled={editingThis}>
              <Pencil className="mr-1 h-4 w-4" aria-hidden />
              Edit
            </Button>
            <Button type="button" size="sm" intent="outline" onClick={() => avm.askRevoke(c.id)}>
              <Ban className="mr-1 h-4 w-4" aria-hidden />
              Revoke
            </Button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3 lg:grid-cols-6">
        <Fact label="Records">{typesSummary(c.resourceTypes)}</Fact>
        <Fact label="Patients">{patientsSummary(c.patientScope, c.missionIds, avm.missionNames)}</Fact>
        <Fact label="Bulk export">{c.bulkAllowed ? "Yes" : "No"}</Fact>
        <Fact label="Last used">{lastUsedText(c.lastUsedAt ?? c.lastTokenAt, formatWhen)}</Fact>
        <Fact label="Last 24 hours">{usageText(c)}</Fact>
        <Fact label={revoked ? "Revoked" : "Registered"}>{formatWhen(revoked ? c.revokedAt : c.createdAt)}</Fact>
      </div>

      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        <span className="break-all">{`Client id ${c.id}`}</span>
        {!revoked && <CopyButton textToCopy={c.id} label="The client id" size="icon" className="h-7 w-7" />}
        <span className="break-all">
          {c.keySource === "url"
            ? `· Keys from ${c.jwksUrl ?? ""}`
            : `· Keys ${c.keyIds.join(", ")}${c.keyHint ? ` (${c.keyHint})` : ""}`}
        </span>
      </div>

      {open && !revoked && <ConnectionDetails c={c} fresh={avm.justSavedId === c.id} />}
    </li>
  );
}

/** What the other system needs; shown after registering and from the row. */
function ConnectionDetails({ c, fresh }: { c: ApiClientView; fresh: boolean }) {
  const rows: Array<{ label: string; value: string; copy: string }> = [
    { label: "Client id", value: c.id, copy: "The client id" },
    { label: "FHIR base URL", value: c.fhirBaseUrl, copy: "The FHIR base URL" },
    { label: "Token URL (aud)", value: c.tokenUrl, copy: "The token URL" },
  ];
  return (
    <div
      className="flex flex-col gap-2 rounded-md border border-green-500/40 bg-green-50 p-3 dark:bg-green-950/30"
      data-testid="api-client-details"
    >
      <p className="text-sm font-medium">{fresh ? "Registered. Give these to the other system:" : "Give these to the other system:"}</p>
      <dl className="flex flex-col gap-2">
        {rows.map((r) => (
          <div key={r.label} className="flex flex-col gap-0.5 sm:flex-row sm:items-center sm:gap-2">
            <dt className="text-xs text-muted-foreground sm:w-32 sm:shrink-0">{r.label}</dt>
            <dd className="flex min-w-0 items-center gap-2">
              <code className="min-w-0 break-all rounded bg-background/70 px-1.5 py-0.5 text-xs">{r.value}</code>
              <CopyButton textToCopy={r.value} label={r.copy} size="icon" className="h-7 w-7 shrink-0" />
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-muted-foreground">
        It signs in with its private key, which stays with it. How to connect:{" "}
        <a href={API_DOCS_URL} target="_blank" rel="noreferrer" className="text-xs underline">
          FHIR API guide
        </a>
        .
      </p>
    </div>
  );
}

function RevokeDialog({ avm }: { avm: ApiClientsViewModel }) {
  const c = avm.revokeTarget;
  return (
    <Dialog open={!!c} onOpenChange={(o) => !o && avm.cancelRevoke()}>
      <DialogContent size="md">
        <DialogHeader className="flex flex-col gap-2">
          <DialogTitle>{c ? `Revoke ${c.name}?` : "Revoke?"}</DialogTitle>
          <DialogDescription>
            It stops reading at once: its sign-ins end and any export it is running is stopped and deleted. A revoked client
            can&apos;t be turned back on; register it again if needed.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2">
          <Button type="button" intent="outline" onClick={avm.cancelRevoke}>
            Cancel
          </Button>
          <Button type="button" intent="destructive" onClick={avm.confirmRevoke} disabled={avm.revoking}>
            Revoke
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
