// apps/web/components/adminDashboard/sections/data-exchange/OwnCaField.tsx
// "This server uses our own certificate authority" (Q54): a switch that reveals a field for the
// CA certificate (PEM). Used on the connect form, and in the status panel to set, replace or
// remove it later. Firstline trusts the pasted authority for this OpenEMR server only, on top of
// the public ones, and keeps checking every certificate.
"use client";

import React, { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { CaCertificateView } from "@/lib/fhir/remote/api";
import { OWN_CA_LABEL } from "@/lib/fhir/remote/ownCaLabel";
import { PIN_LABEL } from "@/lib/fhir/remote/pinnedCertWords";

export { OWN_CA_LABEL };

const PEM_PLACEHOLDER = "-----BEGIN CERTIFICATE-----\n…\n-----END CERTIFICATE-----";

export function OwnCaHelp() {
  return (
    <p className="text-xs text-muted-foreground">
      Ask whoever runs your OpenEMR server for the authority&apos;s certificate (the text from BEGIN CERTIFICATE
      to END CERTIFICATE). Firstline trusts it for this server only, as well as the usual public authorities,
      and still checks the server&apos;s certificate every time. For a certificate the server made for itself,
      use &ldquo;{PIN_LABEL}&rdquo; instead.
    </p>
  );
}

/** The PEM field, shown under the switch. */
export function CaPemInput({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>Certificate authority&apos;s certificate (PEM)</Label>
      <Textarea
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={PEM_PLACEHOLDER}
        rows={6}
        spellCheck={false}
        autoComplete="off"
        className="w-full font-mono text-xs sm:max-w-xl"
      />
      <OwnCaHelp />
    </div>
  );
}

function shortFingerprint(fp: string): string {
  const parts = fp.split(":");
  return parts.length > 8 ? `${parts.slice(0, 8).join(":")}…` : fp;
}

/** One line per trusted certificate: name, expiry, the start of its fingerprint. */
export function caLines(cas: readonly CaCertificateView[]): string[] {
  return cas.map(
    (c) =>
      `${c.subject}${c.selfSigned ? " (self-signed)" : ""} · expires ${c.validTo.slice(0, 10)} · SHA-256 ${shortFingerprint(c.fingerprint256)}`,
  );
}

/** Status panel: the stored authority, with Replace and a switch to remove it. */
export function OwnCaSetting({
  stored,
  saving,
  error,
  note,
  onSave,
  blockedReason = null,
}: {
  stored: CaCertificateView[] | null;
  saving: boolean;
  error: string | null;
  note: string | null;
  /** Resolves true when saved (the field closes), false when refused (the paste stays). */
  onSave: (pem: string | null) => Promise<boolean>;
  /** Why it can't be turned on now (a trusted server certificate is set, Q35), or null. */
  blockedReason?: string | null;
}) {
  const [editing, setEditing] = useState(false);
  const [pem, setPem] = useState("");
  const on = !!stored || editing;
  const blocked = !!blockedReason && !stored;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <Switch
          id="dx-oe-own-ca-setting"
          checked={on}
          disabled={saving || blocked}
          onCheckedChange={(v) => {
            if (v) {
              setEditing(true);
              return;
            }
            setEditing(false);
            setPem("");
            if (stored) void onSave(null);
          }}
        />
        <Label htmlFor="dx-oe-own-ca-setting" className="text-sm font-normal">
          {OWN_CA_LABEL}
        </Label>
      </div>
      {blocked && <p className="text-xs text-muted-foreground">{blockedReason}</p>}
      {stored && !editing && (
        <div className="flex flex-col gap-1 text-sm">
          <ul className="flex flex-col gap-0.5 text-muted-foreground">
            {caLines(stored).map((l) => (
              <li key={l} className="break-all">
                {`Trusted: ${l}`}
              </li>
            ))}
          </ul>
          <div>
            <Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)}>
              Replace
            </Button>
          </div>
        </div>
      )}
      {editing && (
        <form
          className="flex flex-col gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (pem.trim() && (await onSave(pem))) {
              setEditing(false);
              setPem("");
            }
          }}
        >
          <CaPemInput id="dx-oe-ca-setting" value={pem} onChange={setPem} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="outline" disabled={!pem.trim() || saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              Save
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setEditing(false);
                setPem("");
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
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
