// Docs: https://docs.firstline.care/openemr/connect/
// apps/web/components/adminDashboard/sections/data-exchange/ConnectionPanel.tsx
// Connect to OpenEMR in three short steps (address, pulling, sending), then the status, the
// document category, "Pull from OpenEMR" and Disconnect. Without FHIR_CONNECTION_KEY it only says
// what to set.
"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, Loader2, LogIn, PlugZap, Unplug } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { CopyButton } from "@/components/ui/CopyButton";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { TestResponse } from "@/lib/fhir/remote/api";
import { PRESCRIPTION_SCOPE_V2 } from "@/lib/fhir/remote/types";
import { cn } from "@/utils/classNames";
import { hostOf, jwkText, notSentRows, pinExpiryWarning, sendFailures, setupSteps, stepStateLabel, type StepState } from "./connectionDisplay";
import { MissionSelect } from "./MissionSelect";
import { CaPemInput, OWN_CA_LABEL, OwnCaSetting } from "./OwnCaField";
import { PIN_LABEL, PinnedCertCheck, PinnedCertHelp, PinnedCertSetting } from "./PinnedCertField";
import { formatWhen, Panel } from "./parts";
import type { DataExchangeViewModel } from "./DataExchangeViewModel";
import type { ConnectionViewModel } from "./useConnectionViewModel";

const STEP_TONE: Record<StepState, string> = {
  done: "border-green-500/40 bg-green-50 text-green-900 dark:bg-green-950/40 dark:text-green-200",
  todo: "border-border bg-muted text-muted-foreground",
  attention: "border-amber-500/50 bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200",
};

function Step({
  n,
  title,
  state,
  children,
}: {
  n: number;
  title: string;
  state: StepState;
  children: React.ReactNode;
}) {
  return (
    <li className="flex gap-3 rounded-md border border-border p-3">
      <span
        className={cn(
          "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold",
          STEP_TONE[state],
        )}
        aria-hidden
      >
        {state === "done" ? <CheckCircle2 className="h-4 w-4" /> : n}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="text-sm font-semibold">{`${n}. ${title}`}</h4>
          <span className={cn("rounded-full border px-2 py-0.5 text-xs", STEP_TONE[state])}>{stepStateLabel(state)}</span>
        </div>
        {children}
      </div>
    </li>
  );
}

function TestResult({ result }: { result: TestResponse | undefined }) {
  if (!result) return null;
  return (
    <div
      className={cn(
        "flex flex-col gap-1 rounded-md border p-2 text-sm",
        result.ok
          ? "border-green-500/40 bg-green-50 text-green-900 dark:bg-green-950/40 dark:text-green-200"
          : "border-destructive/50 bg-destructive/10 text-destructive",
      )}
      role="status"
    >
      <span>{result.message}</span>
      {result.fix && <span className="text-xs">{`In OpenEMR: ${result.fix}`}</span>}
    </div>
  );
}

export function ConnectionPanel({ vm, cvm }: { vm: DataExchangeViewModel; cvm: ConnectionViewModel }) {
  if (cvm.loading) {
    return (
      <Panel title="OpenEMR">
        <p className="text-sm text-muted-foreground">Loading…</p>
      </Panel>
    );
  }
  if (!cvm.configured) {
    return (
      <Panel title="OpenEMR">
        <div className="flex items-start gap-2 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden />
          <p>
            Connecting to OpenEMR isn&apos;t set up on this server. Whoever runs the server sets{" "}
            <code className="rounded bg-muted px-1 py-0.5 text-xs">FHIR_CONNECTION_KEY</code> (a random string of
            at least 32 characters) in its settings and restarts it. Everything else here works without it.
          </p>
        </div>
      </Panel>
    );
  }
  if (cvm.loadError) {
    return (
      <Panel title="OpenEMR">
        <p className="text-sm text-destructive">{cvm.loadError.message}</p>
      </Panel>
    );
  }
  return (
    <>
      <SetupPanel cvm={cvm} />
      {cvm.connection && <StatusPanel vm={vm} cvm={cvm} />}
    </>
  );
}

function SetupPanel({ cvm }: { cvm: ConnectionViewModel }) {
  const conn = cvm.connection;
  const steps = setupSteps(conn, cvm.tests);
  const [address, setAddress] = useState("");
  const [privateNetwork, setPrivateNetwork] = useState(false);
  const [ownCa, setOwnCa] = useState(false);
  const [caPem, setCaPem] = useState("");
  // "Trust this server's certificate" (Q35): the fingerprint the admin confirmed, for these facts.
  const [pin, setPin] = useState(false);
  const [pinConfirmed, setPinConfirmed] = useState<string | null>(null);
  const facts = cvm.certFacts;
  const pinReady = !!facts && pinConfirmed === facts.fingerprint256;
  const { clearCertificateCheck } = cvm;
  // A changed address or network choice needs a new check.
  useEffect(() => {
    setPinConfirmed(null);
    clearCertificateCheck();
  }, [address, privateNetwork, clearCertificateCheck]);
  const allDone = steps.address === "done" && steps.pull === "done" && steps.send === "done";
  const [open, setOpen] = useState(!allDone);
  useEffect(() => {
    if (!allDone) setOpen(true);
  }, [allDone]);

  return (
    <Panel
      title="Connect to OpenEMR"
      description={
        conn
          ? `Connected to ${hostOf(conn.baseUrl)}. Firstline pulls with one OpenEMR client and sends with another.`
          : "Pull patients from your OpenEMR, and send patients to it. Three short steps."
      }
      actions={
        conn && allDone ? (
          <Button type="button" intent="ghost" size="sm" onClick={() => setOpen((o) => !o)}>
            {open ? "Hide steps" : "Show steps"}
          </Button>
        ) : null
      }
    >
      {open && (
        <ol className="flex flex-col gap-3">
          <Step n={1} title="Server address" state={steps.address}>
            {conn ? (
              <div className="flex flex-col gap-1 text-sm">
                <span className="break-all">{conn.baseUrl}</span>
                <span className="text-muted-foreground">
                  {[
                    conn.serverSoftware ?? "FHIR server",
                    conn.serverVersion ? `version ${conn.serverVersion}` : "version shows after step 3",
                    conn.fhirVersion ? `FHIR ${conn.fhirVersion}` : null,
                    conn.privateNetwork ? "private network" : null,
                    conn.caCertificates ? "own certificate authority" : null,
                    conn.pinnedCertificate ? "trusted server certificate" : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
                {cvm.notes.length > 0 && (
                  <ul className="flex flex-col gap-1 text-muted-foreground">
                    {cvm.notes.map((n, i) => (
                      <li key={i}>{n}</li>
                    ))}
                  </ul>
                )}
              </div>
            ) : (
              <form
                className="flex flex-col gap-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (address.trim() && (!ownCa || caPem.trim()) && (!pin || pinReady)) {
                    cvm.connect.mutate({
                      baseUrl: address.trim(),
                      privateNetwork,
                      caCertificate: ownCa ? caPem : null,
                      pinnedCertificate: pin && facts ? { fingerprint256: facts.fingerprint256 } : null,
                    });
                  }
                }}
              >
                <div className="flex flex-col gap-1">
                  <Label htmlFor="dx-oe-address">OpenEMR address</Label>
                  <Input
                    id="dx-oe-address"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="https://emr.example.org"
                    autoComplete="off"
                    className="w-full sm:max-w-md"
                  />
                  <p className="text-xs text-muted-foreground">
                    The address you open OpenEMR with. Firstline adds /apis/default/fhir when it isn&apos;t there.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="dx-oe-private"
                    checked={privateNetwork}
                    onCheckedChange={(v) => setPrivateNetwork(v === true)}
                  />
                  <Label htmlFor="dx-oe-private" className="text-sm font-normal">
                    This server is on our private network
                  </Label>
                </div>
                <div className="flex flex-col gap-2">
                  <div className="flex items-center gap-2">
                    <Switch
                      id="dx-oe-own-ca"
                      checked={ownCa}
                      onCheckedChange={(v) => {
                        setOwnCa(v);
                        if (v) setPin(false);
                      }}
                    />
                    <Label htmlFor="dx-oe-own-ca" className="text-sm font-normal">
                      {OWN_CA_LABEL}
                    </Label>
                  </div>
                  {ownCa && <CaPemInput id="dx-oe-ca" value={caPem} onChange={setCaPem} />}
                </div>
                <div className="flex flex-col gap-2">
                  <div className="flex items-center gap-2">
                    <Switch
                      id="dx-oe-pin"
                      checked={pin}
                      onCheckedChange={(v) => {
                        setPin(v);
                        if (v) setOwnCa(false);
                      }}
                    />
                    <Label htmlFor="dx-oe-pin" className="text-sm font-normal">
                      {PIN_LABEL}
                    </Label>
                  </div>
                  {pin && (
                    <div className="flex flex-col gap-2 sm:max-w-xl">
                      <PinnedCertHelp />
                      <PinnedCertCheck
                        checking={cvm.checkCertificate.isPending}
                        facts={facts}
                        error={cvm.certError}
                        disabled={!address.trim()}
                        confirmed={pinReady}
                        onCheck={() => {
                          setPinConfirmed(null);
                          cvm.checkCertificate.mutate({ baseUrl: address.trim(), privateNetwork });
                        }}
                        onConfirm={(fp) => setPinConfirmed(fp)}
                      />
                    </div>
                  )}
                </div>
                {cvm.callbackUrl && (
                  <p className="text-xs text-muted-foreground">
                    {`OpenEMR will send you back to ${cvm.callbackUrl}. It is registered now and can't change later without connecting again.`}
                  </p>
                )}
                {cvm.connectError && (
                  <div className="flex flex-col gap-1 rounded-md border border-destructive/50 bg-destructive/10 p-2 text-sm text-destructive" role="alert">
                    <span>{cvm.connectError.message}</span>
                    {cvm.connectError.details.map((d, i) => (
                      <span key={i} className="text-xs">
                        {d}
                      </span>
                    ))}
                  </div>
                )}
                <div>
                  <Button intent="primary"
                    type="submit"
                    disabled={!address.trim() || (ownCa && !caPem.trim()) || (pin && !pinReady) || cvm.connect.isPending}
                  >
                    {cvm.connect.isPending ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
                    ) : (
                      <PlugZap className="mr-2 h-4 w-4" aria-hidden />
                    )}
                    Check and connect
                  </Button>
                </div>
              </form>
            )}
          </Step>

          <Step n={2} title="Pulling" state={conn ? steps.pull : "todo"}>
            {conn ? (
              <div className="flex flex-col gap-2 text-sm">
                <p>
                  In OpenEMR, open <span className="font-medium">{conn.pull.setupPath}</span>, press Edit next to{" "}
                  <span className="font-medium">Firstline (pull)</span>{" "}and then Enable Client. It already holds
                  Firstline&apos;s public key; if OpenEMR asks for it, paste this:
                </p>
                <div className="relative">
                  <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-md border border-border bg-muted/50 p-2 pr-12 text-xs">
                    {jwkText(conn.pull.publicJwk)}
                  </pre>
                  <div className="absolute right-2 top-2">
                    <CopyButton textToCopy={jwkText(conn.pull.publicJwk)} label="The public key" size="icon" />
                  </div>
                </div>
                {conn.pull.clientId && (
                  <p className="text-xs text-muted-foreground">{`Client id: ${conn.pull.clientId}`}</p>
                )}
                <div>
                  <Button
                    type="button"
                    intent="outline"
                    onClick={() => cvm.test.mutate("pull")}
                    disabled={cvm.test.isPending}
                  >
                    {cvm.test.isPending && cvm.test.variables === "pull" && (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
                    )}
                    Test pulling
                  </Button>
                </div>
                <TestResult result={cvm.tests.pull} />
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">After step 1.</p>
            )}
          </Step>

          <Step n={3} title="Sending" state={conn ? steps.send : "todo"}>
            {conn ? (
              <div className="flex flex-col gap-2 text-sm">
                <p>
                  Enable <span className="font-medium">Firstline (send)</span>{" "}the same way. Then sign in to
                  OpenEMR with an account that may add patients and allow access when it asks; it sends you back here.
                </p>
                {conn.send.signedIn ? (
                  <p className="text-muted-foreground">
                    {`Signed in${conn.send.signedInAs ? ` as ${conn.send.signedInAs}` : ""}`}
                    {conn.send.tokenHint ? ` (token ${conn.send.tokenHint})` : ""}
                  </p>
                ) : (
                  <p className="text-muted-foreground">Not signed in yet.</p>
                )}
                {conn.send.signedIn && conn.send.prescriptions === false && (
                  <p className="text-sm text-amber-700 dark:text-amber-300" data-testid="rx-sign-in-again">
                    Sign in again to send prescriptions. If this stays after signing in, add{" "}
                    <code className="text-xs">{PRESCRIPTION_SCOPE_V2}</code> to Firstline (send) in OpenEMR first ({`${conn.pull.setupPath} → Edit`}).
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="button" intent={conn.send.signedIn ? "outline" : "primary"} onClick={cvm.signIn} disabled={cvm.signingIn}>
                    {cvm.signingIn ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
                    ) : (
                      <LogIn className="mr-2 h-4 w-4" aria-hidden />
                    )}
                    {conn.send.signedIn ? "Sign in again" : "Sign in to OpenEMR"}
                  </Button>
                  <Button
                    type="button"
                    intent="outline"
                    onClick={() => cvm.test.mutate("send")}
                    disabled={!conn.send.signedIn || cvm.test.isPending}
                  >
                    {cvm.test.isPending && cvm.test.variables === "send" && (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
                    )}
                    Test sending
                  </Button>
                </div>
                {cvm.signingIn && (
                  <p className="text-xs text-muted-foreground">Finish signing in in the OpenEMR window.</p>
                )}
                {cvm.signInNote && (
                  <p className={cvm.signInNote.ok ? "text-sm text-green-700 dark:text-green-300" : "text-sm text-destructive"}>
                    {cvm.signInNote.message}
                  </p>
                )}
                <TestResult result={cvm.tests.send} />
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">After step 1.</p>
            )}
          </Step>
        </ol>
      )}
    </Panel>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

function StatusPanel({ vm, cvm }: { vm: DataExchangeViewModel; cvm: ConnectionViewModel }) {
  const conn = cvm.connection!;
  const [category, setCategory] = useState(conn.documentCategory);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  useEffect(() => setCategory(conn.documentCategory), [conn.documentCategory, cvm.categoryNote]);

  const lastSend = vm.jobs.find((j) => j.kind === "send") ?? null;
  const lastPull = vm.jobs.find((j) => j.kind === "pull") ?? null;
  const failures = sendFailures(lastSend);
  const notSent = notSentRows();
  const pullRunning = vm.jobs.some((j) => j.kind === "pull" && (j.status === "queued" || j.status === "running" || j.status === "applying"));
  const pinWarning = pinExpiryWarning(conn.pinnedCertificate?.expiresAt);

  return (
    <Panel
      title="OpenEMR status"
      actions={
        <Button type="button" intent="outline" onClick={() => setConfirmDisconnect(true)}>
          <Unplug className="mr-2 h-4 w-4" aria-hidden />
          Disconnect
        </Button>
      }
    >
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Fact label="Server">
          <span className="break-all">{hostOf(conn.baseUrl)}</span>
        </Fact>
        <Fact label="Version">{conn.serverVersion ? `${conn.serverSoftware ?? "OpenEMR"} ${conn.serverVersion}` : "Not known yet"}</Fact>
        <Fact label="Last worked">{conn.lastOkAt ? formatWhen(conn.lastOkAt) : "—"}</Fact>
        <Fact label="Last pull">{conn.pull.lastPullAt ? formatWhen(conn.pull.lastPullAt) : "Never"}</Fact>
        <Fact label="Last send">{conn.send.lastSendAt ? formatWhen(conn.send.lastSendAt) : "Never"}</Fact>
        <Fact label="Linked with OpenEMR">
          {`${conn.counts.patients} patients · ${conn.counts.listItems} list items · ${conn.counts.notes} notes · ${conn.counts.orders} medicine orders`}
        </Fact>
      </dl>

      {pinWarning && (
        <div
          className="flex items-start gap-2 rounded-md border border-amber-500/50 bg-amber-50 p-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
          role="status"
          data-testid="dx-oe-pin-expiry"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>{pinWarning}</span>
        </div>
      )}
      {conn.lastError && (
        <p className="text-sm text-destructive" role="alert">
          {`Last problem: ${conn.lastError}`}
        </p>
      )}
      {lastPull?.status === "failed" && lastPull.error && (
        <p className="text-sm text-destructive">{`Last pull failed: ${lastPull.error}`}</p>
      )}
      {lastSend?.status === "failed" && lastSend.error && (
        <p className="text-sm text-destructive">{`Last send stopped: ${lastSend.error}`}</p>
      )}
      <div className="flex flex-col gap-3 rounded-md border border-border p-3">
        <MissionSelect
          id="dx-pull-mission"
          label="Mission for new patients from OpenEMR (optional)"
          value={cvm.pullMissionId}
          onChange={cvm.setPullMissionId}
          missions={vm.missions}
          disabled={cvm.startPull.isPending || pullRunning}
        />
        <div>
          <Button intent="primary"
            type="button"
            onClick={() => cvm.startPull.mutate()}
            disabled={cvm.startPull.isPending || pullRunning}
          >
            {cvm.startPull.isPending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <Download className="mr-2 h-4 w-4" aria-hidden />
            )}
            Pull from OpenEMR
          </Button>
        </div>
      </div>

      {failures.length > 0 && (
        <div className="flex flex-col gap-1">
          <h4 className="text-sm font-medium">What didn&apos;t go in the last send</h4>
          <ul className="flex flex-col gap-1 text-sm text-muted-foreground">
            {failures.map((f) => (
              <li key={f.message}>{`${f.message} (${f.count})`}</li>
            ))}
          </ul>
        </div>
      )}

      <form
        className="flex flex-col gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          if (category.trim() && category.trim() !== conn.documentCategory) cvm.saveCategory.mutate(category.trim());
        }}
      >
        <Label htmlFor="dx-oe-category">Document category for notes</Label>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            id="dx-oe-category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full sm:w-64"
            autoComplete="off"
          />
          <Button
            type="submit"
            intent="outline"
            disabled={!category.trim() || category.trim() === conn.documentCategory || cvm.saveCategory.isPending}
          >
            {cvm.saveCategory.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
            Save
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          The OpenEMR document category notes are filed under, e.g. medical_record (spaces become _).
        </p>
        {cvm.categoryError && <p className="text-sm text-destructive">{cvm.categoryError}</p>}
        {cvm.categoryNote && <p className="text-sm text-green-700 dark:text-green-300">{cvm.categoryNote}</p>}
      </form>

      <OwnCaSetting
        stored={conn.caCertificates}
        saving={cvm.savingCa}
        error={cvm.caError}
        note={cvm.caNote}
        onSave={cvm.saveCaCertificate}
        blockedReason={conn.pinnedCertificate ? `Turn off "${PIN_LABEL}" first: Firstline uses one or the other.` : null}
      />

      <PinnedCertSetting
        stored={conn.pinnedCertificate}
        ownCaOn={!!conn.caCertificates}
        checking={cvm.checkCertificate.isPending}
        facts={cvm.certFacts}
        checkError={cvm.certError}
        onCheck={() => cvm.checkCertificate.mutate({})}
        onClearCheck={cvm.clearCertificateCheck}
        saving={cvm.savingPin}
        error={cvm.pinError}
        note={cvm.pinNote}
        onSave={cvm.savePinnedCertificate}
      />

      <details className="rounded-md border border-border p-3 text-sm">
        <summary className="cursor-pointer font-medium">What isn&apos;t sent to OpenEMR</summary>
        <ul className="mt-2 flex flex-col gap-1">
          {notSent.map((r) => (
            <li key={r.key}>
              <span className="font-medium">{r.record}</span>
              <span className="text-muted-foreground">{` — ${r.why}`}</span>
            </li>
          ))}
        </ul>
      </details>

      <Dialog open={confirmDisconnect} onOpenChange={setConfirmDisconnect}>
        <DialogContent size="md">
          <DialogHeader className="flex flex-col gap-2">
            <DialogTitle>{`Disconnect from ${hostOf(conn.baseUrl)}?`}</DialogTitle>
            <DialogDescription>
              Firstline forgets its keys and the OpenEMR sign-in. Nothing is deleted in either system, and
              Firstline remembers which records are linked, so connecting again won&apos;t make copies. The
              Firstline clients stay listed in OpenEMR; you can disable them there.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button type="button" intent="outline" onClick={() => setConfirmDisconnect(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              intent="destructive"
              disabled={cvm.disconnect.isPending}
              onClick={() => {
                setConfirmDisconnect(false);
                cvm.disconnect.mutate();
              }}
            >
              Disconnect
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Panel>
  );
}
