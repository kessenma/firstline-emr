// apps/web/components/adminDashboard/sections/data-exchange/PinnedCertField.tsx
// "Trust this server's certificate" (Q35): for an OpenEMR server on a private network with a
// certificate it made for itself. "Check certificate" shows the certificate the server presents
// (name, issuer, expiry, SHA-256 fingerprint); the admin compares the fingerprint with the server's
// and confirms. Used on the connect form and in the status panel (set, check again, remove).
"use client";

import React, { useState } from "react";
import { AlertTriangle, Loader2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { CertificateCheckResponse, PinnedCertificateView } from "@/lib/fhir/remote/api";
import { PIN_LABEL } from "@/lib/fhir/remote/pinnedCertWords";
import { OWN_CA_LABEL } from "@/lib/fhir/remote/ownCaLabel";
import { certificateFactRows, fingerprintLines, pinnedLine } from "./connectionDisplay";

export { PIN_LABEL };

export function PinnedCertHelp() {
  return (
    <p className="text-xs text-muted-foreground">
      For a server on your private network whose certificate it made for itself. Firstline shows the certificate
      the server presents; compare its fingerprint with the one on the OpenEMR server (ask whoever runs it) before
      you trust it. From then on Firstline talks to this server only while it presents exactly this certificate.
    </p>
  );
}

/** What the server presented, for the admin to compare before trusting it. */
export function CertificateFacts({ facts }: { facts: CertificateCheckResponse }) {
  return (
    <div className="flex flex-col gap-2 rounded-md border border-border bg-muted/40 p-3 text-sm" data-testid="dx-oe-cert-facts">
      <dl className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-[auto_1fr]">
        {certificateFactRows(facts).map((r) => (
          <React.Fragment key={r.label}>
            <dt className="text-xs text-muted-foreground">{r.label}</dt>
            <dd className="break-all">{r.value}</dd>
          </React.Fragment>
        ))}
        <dt className="text-xs text-muted-foreground">SHA-256 fingerprint</dt>
        <dd className="font-mono text-xs">
          {fingerprintLines(facts.fingerprint256).map((l) => (
            <span key={l} className="block break-all">
              {l}
            </span>
          ))}
        </dd>
      </dl>
      {facts.problem && (
        <p className="flex items-start gap-2 text-destructive" role="alert">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>{`It can't be trusted as it is: ${facts.problem}`}</span>
        </p>
      )}
      {!facts.problem && facts.publiclyTrusted && (
        <p className="text-muted-foreground">
          Firstline already trusts this certificate, so you don&apos;t need this option. Trusting it here also works,
          but then a renewed certificate has to be checked again.
        </p>
      )}
    </div>
  );
}

/** "Check certificate", the facts, and the confirm button (or the error). */
export function PinnedCertCheck({
  checking,
  facts,
  error,
  disabled,
  confirmed,
  confirming,
  confirmLabel = "Trust this certificate",
  onCheck,
  onConfirm,
}: {
  checking: boolean;
  facts: CertificateCheckResponse | null;
  error: { message: string; details: string[] } | null;
  disabled?: boolean;
  /** The connect form: the admin confirmed these facts (shown as a tick until they change). */
  confirmed?: boolean;
  confirming?: boolean;
  confirmLabel?: string;
  onCheck: () => void;
  onConfirm: (fingerprint256: string) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" intent="outline" size="sm" onClick={onCheck} disabled={disabled || checking}>
          {checking && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
          {facts ? "Check again" : "Check certificate"}
        </Button>
        {facts && !facts.problem && !confirmed && (
          <Button intent="primary" type="button" size="sm" onClick={() => onConfirm(facts.fingerprint256)} disabled={confirming}>
            {confirming ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <ShieldCheck className="mr-2 h-4 w-4" aria-hidden />
            )}
            {confirmLabel}
          </Button>
        )}
        {facts && confirmed && (
          <span className="flex items-center gap-1 text-sm text-green-700 dark:text-green-300">
            <ShieldCheck className="h-4 w-4" aria-hidden />
            Trusted for this connection
          </span>
        )}
      </div>
      {error && (
        <div className="flex flex-col gap-1 rounded-md border border-destructive/50 bg-destructive/10 p-2 text-sm text-destructive" role="alert">
          <span>{error.message}</span>
          {error.details.map((d, i) => (
            <span key={i} className="text-xs">
              {d}
            </span>
          ))}
        </div>
      )}
      {facts && <CertificateFacts facts={facts} />}
    </div>
  );
}

/** Status panel: the trusted certificate, "Check again" to replace it, a switch to remove it. */
export function PinnedCertSetting({
  stored,
  ownCaOn,
  checking,
  facts,
  checkError,
  onCheck,
  onClearCheck,
  saving,
  error,
  note,
  onSave,
}: {
  stored: PinnedCertificateView | null;
  /** Own certificate authority is on: the two exclude each other. */
  ownCaOn: boolean;
  checking: boolean;
  facts: CertificateCheckResponse | null;
  checkError: { message: string; details: string[] } | null;
  onCheck: () => void;
  onClearCheck: () => void;
  saving: boolean;
  error: string | null;
  note: string | null;
  /** Resolves true when saved. */
  onSave: (fingerprint256: string | null) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const on = !!stored || editing;
  const blocked = ownCaOn && !stored;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <Switch
          id="dx-oe-pin-setting"
          checked={on}
          disabled={saving || blocked}
          onCheckedChange={(v) => {
            onClearCheck();
            if (v) {
              setEditing(true);
              return;
            }
            setEditing(false);
            if (stored) void onSave(null);
          }}
        />
        <Label htmlFor="dx-oe-pin-setting" className="text-sm font-normal">
          {PIN_LABEL}
        </Label>
      </div>
      {blocked && <p className="text-xs text-muted-foreground">{`Turn off "${OWN_CA_LABEL}" first: Firstline uses one or the other.`}</p>}
      {stored && !editing && (
        <div className="flex flex-col gap-1 text-sm">
          <span className="break-all text-muted-foreground">{pinnedLine(stored)}</span>
          <div>
            <Button
              type="button"
              intent="outline"
              size="sm"
              onClick={() => {
                setEditing(true);
                onCheck();
              }}
            >
              Check again
            </Button>
          </div>
        </div>
      )}
      {editing && (
        <div className="flex flex-col gap-2">
          <PinnedCertHelp />
          <PinnedCertCheck
            checking={checking}
            facts={facts}
            error={checkError}
            confirming={saving}
            confirmed={!!facts && facts.fingerprint256 === stored?.fingerprint256}
            onCheck={onCheck}
            onConfirm={async (fp) => {
              if (await onSave(fp)) setEditing(false);
            }}
          />
          <div>
            <Button
              type="button"
              intent="ghost"
              size="sm"
              onClick={() => {
                setEditing(false);
                onClearCheck();
              }}
            >
              {stored ? "Done" : "Cancel"}
            </Button>
          </div>
        </div>
      )}
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
      {note && <p className="text-sm text-muted-foreground">{note}</p>}
    </div>
  );
}
