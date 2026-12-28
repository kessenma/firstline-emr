// apps/web/components/adminDashboard/sections/data-exchange/ApiClientForm.tsx
// Register or edit an API client (phase-7-fhir-api.md → Admin screen): name, contact, the public
// key (pasted, or its key set URL with the private-network tick of the OpenEMR connection), the
// record types (Practitioner and CareTeam unticked at first, Q132), the patients (chosen missions,
// or all patients after a confirm, Q131) and bulk export. Nothing secret is asked for.
"use client";

import React from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { API_RESOURCE_TYPES, UNTICKED_BY_DEFAULT } from "@/lib/fhir/api/types";
import { ALL_PATIENTS_WARNING, apiTypeLabel } from "./apiClientsDisplay";
import type { ApiClientsViewModel } from "./useApiClientsViewModel";

const JWKS_PLACEHOLDER = '{ "keys": [ { "kty": "EC", "crv": "P-384", "kid": "…", "x": "…", "y": "…" } ] }';

export function ApiClientForm({ avm }: { avm: ApiClientsViewModel }) {
  const d = avm.draft;
  const editing = avm.editing;
  const busy = avm.saving;
  return (
    <form
      className="flex flex-col gap-4 rounded-md border border-border p-3"
      data-testid="api-client-form"
      onSubmit={(e) => {
        e.preventDefault();
        avm.requestSave();
      }}
    >
      <h4 className="text-sm font-semibold">{editing ? `Edit ${editing.name}` : "Register a system"}</h4>

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="flex flex-1 flex-col gap-1">
          <Label htmlFor="dx-api-name">Name</Label>
          <Input
            id="dx-api-name"
            value={d.name}
            onChange={(e) => avm.update({ name: e.target.value })}
            placeholder="District reporting server"
            autoComplete="off"
            maxLength={120}
          />
        </div>
        <div className="flex flex-1 flex-col gap-1">
          <Label htmlFor="dx-api-contact">Contact (optional)</Label>
          <Input
            id="dx-api-contact"
            value={d.contact}
            onChange={(e) => avm.update({ contact: e.target.value })}
            placeholder="Who runs it"
            autoComplete="off"
            maxLength={300}
          />
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">Public key</span>
        <RadioGroup
          value={d.keyMode}
          onValueChange={(v) => avm.update({ keyMode: v as "paste" | "url" })}
          className="flex flex-wrap gap-4"
          disabled={busy}
        >
          <div className="flex items-center gap-2">
            <RadioGroupItem value="paste" id="dx-api-key-paste" />
            <Label htmlFor="dx-api-key-paste" className="text-sm font-normal">
              Paste it
            </Label>
          </div>
          <div className="flex items-center gap-2">
            <RadioGroupItem value="url" id="dx-api-key-url" />
            <Label htmlFor="dx-api-key-url" className="text-sm font-normal">
              Key set URL
            </Label>
          </div>
        </RadioGroup>
        {d.keyMode === "paste" ? (
          <div className="flex flex-col gap-1">
            <Textarea
              id="dx-api-jwks"
              aria-label="Public key set (JWKS)"
              value={d.jwksText}
              onChange={(e) => avm.update({ jwksText: e.target.value })}
              placeholder={JWKS_PLACEHOLDER}
              rows={5}
              spellCheck={false}
              autoComplete="off"
              className="w-full font-mono text-xs sm:max-w-xl"
            />
            <p className="text-xs text-muted-foreground">
              {editing?.keySource === "jwks"
                ? `Leave empty to keep the current key (${editing.keyIds.join(", ")}). To change keys, paste a set with the old and the new key.`
                : "The public key set (JWKS) or one public key, as the other system gives it. Never the private key."}
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <Input
              id="dx-api-jwks-url"
              aria-label="Key set URL"
              value={d.jwksUrl}
              onChange={(e) => avm.update({ jwksUrl: e.target.value })}
              placeholder="https://reports.example.org/.well-known/jwks.json"
              autoComplete="off"
              className="w-full sm:max-w-xl"
            />
            <div className="flex items-center gap-2">
              <Checkbox
                id="dx-api-private"
                checked={d.allowPrivateAddress}
                onCheckedChange={(v) => avm.update({ allowPrivateAddress: v === true })}
              />
              <Label htmlFor="dx-api-private" className="text-sm font-normal">
                This server is on our private network
              </Label>
            </div>
            <p className="text-xs text-muted-foreground">Firstline checks the address now and reads the keys from there when the system signs in.</p>
          </div>
        )}
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">Records it may read</legend>
        <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
          {API_RESOURCE_TYPES.map((t) => (
            <li key={t} className="flex items-center gap-2">
              <Checkbox
                id={`dx-api-type-${t}`}
                checked={d.resourceTypes.includes(t)}
                onCheckedChange={(v) => avm.toggleType(t, v === true)}
                disabled={busy}
              />
              <Label htmlFor={`dx-api-type-${t}`} className="text-sm font-normal">
                {apiTypeLabel(t)}
                {UNTICKED_BY_DEFAULT.includes(t) ? <span className="text-muted-foreground">{" · names staff"}</span> : null}
              </Label>
            </li>
          ))}
        </ul>
      </fieldset>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">Patients</span>
        <RadioGroup
          value={d.patientScope}
          onValueChange={(v) => avm.setScope(v as "all" | "missions")}
          className="flex flex-wrap gap-4"
          disabled={busy}
        >
          <div className="flex items-center gap-2">
            <RadioGroupItem value="missions" id="dx-api-scope-missions" />
            <Label htmlFor="dx-api-scope-missions" className="text-sm font-normal">
              Chosen missions
            </Label>
          </div>
          <div className="flex items-center gap-2">
            <RadioGroupItem value="all" id="dx-api-scope-all" />
            <Label htmlFor="dx-api-scope-all" className="text-sm font-normal">
              All patients
            </Label>
          </div>
        </RadioGroup>
        {d.patientScope === "missions" ? (
          avm.missions.length === 0 ? (
            <p className="text-sm text-muted-foreground">No missions yet. Add one first, or choose all patients.</p>
          ) : (
            <ul className="flex max-h-48 flex-col gap-1.5 overflow-auto rounded-md border border-border p-2 sm:max-w-md">
              {avm.missions.map((m) => (
                <li key={m.id} className="flex items-center gap-2">
                  <Checkbox
                    id={`dx-api-m-${m.id}`}
                    checked={d.missionIds.includes(m.id)}
                    onCheckedChange={(v) => avm.toggleMission(m.id, v === true)}
                    disabled={busy}
                  />
                  <Label htmlFor={`dx-api-m-${m.id}`} className="text-sm font-normal">
                    {m.name}
                  </Label>
                </li>
              ))}
            </ul>
          )
        ) : (
          <p className="text-xs text-muted-foreground">{`${ALL_PATIENTS_WARNING} Patients with no mission too.`}</p>
        )}
      </div>

      <div className="flex items-center gap-2">
        <Switch id="dx-api-bulk" checked={d.bulkAllowed} onCheckedChange={(v) => avm.update({ bulkAllowed: v })} disabled={busy} />
        <Label htmlFor="dx-api-bulk" className="text-sm font-normal">
          Bulk export (everything in scope as files)
        </Label>
      </div>

      {avm.formError && (
        <div className="flex flex-col gap-1 rounded-md border border-destructive/50 bg-destructive/10 p-2 text-sm text-destructive" role="alert">
          <span>{avm.formError.message}</span>
          {avm.formError.details.map((x) => (
            <span key={x} className="text-xs">
              {x}
            </span>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Button intent="primary" type="submit" disabled={busy}>
          {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
          {editing ? "Save" : "Register"}
        </Button>
        <Button type="button" intent="outline" onClick={avm.closeForm} disabled={busy}>
          Cancel
        </Button>
      </div>

      <ConfirmAllDialog avm={avm} />
    </form>
  );
}

function ConfirmAllDialog({ avm }: { avm: ApiClientsViewModel }) {
  const name = avm.draft.name.trim() || "this system";
  return (
    <Dialog open={avm.confirmAllOpen} onOpenChange={avm.setConfirmAllOpen}>
      <DialogContent size="md">
        <DialogHeader className="flex flex-col gap-2">
          <DialogTitle>{`Let ${name} read all patients?`}</DialogTitle>
          <DialogDescription>
            {`${ALL_PATIENTS_WARNING} That includes patients with no mission and every mission added later. Choose missions instead if it only needs some.`}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2">
          <Button type="button" intent="outline" onClick={() => avm.setConfirmAllOpen(false)}>
            Cancel
          </Button>
          <Button intent="primary" type="button" onClick={avm.confirmAll} disabled={avm.saving}>
            {avm.saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
            Yes, all patients
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
