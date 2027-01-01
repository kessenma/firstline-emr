// Docs: https://docs.firstline.care/command-line/keys/
// apps/web/components/adminDashboard/sections/data-exchange/CliKeysPanel.tsx
// "Command-line keys" in Data exchange (OpenEMR plan, Phase 8 → Admin screen): keys that let the
// `firstline` command act as the admin who made them, from a terminal or a scheduled job. New
// key (name; Export ticked, Import and OpenEMR not; 30, 90 or 365 days), the one-time pairing
// code shown once with the command to type, the list (admin, what it may do, created, last used
// time, address and CLI version, expiry with "Expires in 3 days" in its last week, state) and
// Revoke with a confirm naming the key. Deliberately absent: showing a key, changing a key's
// permissions after pairing, keys for non-admins, a "never expires" choice.
"use client";

import React from "react";
import { Ban, Loader2, Plus } from "lucide-react";
import { CLI_SCOPES, KEY_EXPIRY_DAYS, type CliKeyView } from "@firstline/shared/cli";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { CopyButton } from "@/components/ui/CopyButton";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/utils/classNames";
import {
  CLI_DOCS_URL,
  KEY_NAME_MAX,
  SCOPE_LABELS,
  codeValidUntil,
  expiryText,
  keyBadge,
  lastUsedLine,
  scopesText,
} from "./cliKeysDisplay";
import { formatWhen, Panel, StatusBadge } from "./parts";
import type { DataExchangeViewModel } from "./DataExchangeViewModel";
import { useCliKeysViewModel, type CliKeysViewModel } from "./useCliKeysViewModel";
import { useDemo } from "@/components/demo/useDemo";
import { DemoBlockedSection } from "@/components/adminDashboard/shared/DemoBlockedSection";
import { demoBlockedPart } from "@/lib/demo/adminSections";

export function CliKeysPanel({ vm }: { vm: DataExchangeViewModel }) {
  // On a demo the policy blocks the keys (lib/demo/adminSections.ts): say so, load nothing.
  const demo = useDemo();
  const off = demo ? demoBlockedPart("data-exchange/cli-keys") : null;
  if (off) {
    return (
      <Panel title={CLI_KEYS_TITLE}>
        <DemoBlockedSection section={off} />
      </Panel>
    );
  }
  return <CliKeysPanelLive vm={vm} />;
}

function CliKeysPanelLive({ vm }: { vm: DataExchangeViewModel }) {
  const kvm = useCliKeysViewModel(vm);
  return <CliKeysPanelView kvm={kvm} now={new Date()} />;
}

const CLI_KEYS_TITLE = "Command-line keys";

export function CliKeysPanelView({ kvm, now }: { kvm: CliKeysViewModel; now: Date }) {
  return (
    <Panel
      title={CLI_KEYS_TITLE}
      description="Let the firstline command run exports, imports and OpenEMR work from a terminal or a scheduled job. Each key acts as the admin who made it; runs show in Past runs as from the command line."
      actions={
        !kvm.formOpen ? (
          <Button intent="primary" type="button" size="sm" onClick={kvm.openForm}>
            <Plus className="mr-1 h-4 w-4" aria-hidden />
            New key
          </Button>
        ) : null
      }
    >
      {kvm.formOpen && <NewKeyForm kvm={kvm} />}
      {kvm.created && <PairingCode kvm={kvm} />}
      {kvm.loading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : kvm.loadError ? (
        <p className="text-sm text-destructive">{kvm.loadError.message || "Couldn't load the keys."}</p>
      ) : kvm.keys.length === 0 ? (
        !kvm.formOpen && <p className="text-sm text-muted-foreground">No keys yet.</p>
      ) : (
        <ul className="flex flex-col gap-2" data-testid="cli-keys-list">
          {kvm.keys.map((k) => (
            <KeyRow key={k.id} k={k} kvm={kvm} now={now} />
          ))}
        </ul>
      )}
      <RevokeDialog kvm={kvm} />
    </Panel>
  );
}

function NewKeyForm({ kvm }: { kvm: CliKeysViewModel }) {
  const d = kvm.draft;
  return (
    <form
      className="flex flex-col gap-4 rounded-md border border-border p-3"
      data-testid="cli-key-form"
      onSubmit={(e) => {
        e.preventDefault();
        kvm.submit();
      }}
    >
      <h4 className="text-sm font-semibold">New command-line key</h4>
      <div className="flex flex-col gap-1 sm:max-w-md">
        <Label htmlFor="dx-cli-name">Name</Label>
        <Input
          id="dx-cli-name"
          value={d.name}
          onChange={(e) => kvm.update({ name: e.target.value })}
          placeholder="Backup host"
          autoComplete="off"
          maxLength={KEY_NAME_MAX}
        />
        <p className="text-xs text-muted-foreground">The machine it is for. Use one key per machine.</p>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">What it may do</legend>
        <ul className="flex flex-col gap-1.5">
          {CLI_SCOPES.map((s) => (
            <li key={s} className="flex items-start gap-2">
              <Checkbox
                id={`dx-cli-scope-${s}`}
                checked={d.scopes.includes(s)}
                onCheckedChange={(v) => kvm.toggleScope(s, v === true)}
                className="mt-0.5"
              />
              <Label htmlFor={`dx-cli-scope-${s}`} className="flex flex-col gap-0.5 text-sm font-normal">
                <span>{SCOPE_LABELS[s].label}</span>
                <span className="text-xs text-muted-foreground">{SCOPE_LABELS[s].hint}</span>
                {SCOPE_LABELS[s].caution && (
                  <span className="text-xs text-amber-700 dark:text-amber-400" data-testid={`dx-cli-scope-${s}-caution`}>
                    {SCOPE_LABELS[s].caution}
                  </span>
                )}
              </Label>
            </li>
          ))}
        </ul>
      </fieldset>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">Expires after</span>
        <RadioGroup value={String(d.days)} onValueChange={(v) => kvm.update({ days: Number(v) })} className="flex flex-wrap gap-4">
          {KEY_EXPIRY_DAYS.map((n) => (
            <div key={n} className="flex items-center gap-2">
              <RadioGroupItem value={String(n)} id={`dx-cli-days-${n}`} />
              <Label htmlFor={`dx-cli-days-${n}`} className="text-sm font-normal">
                {`${n} days`}
              </Label>
            </div>
          ))}
        </RadioGroup>
        <p className="text-xs text-muted-foreground">Admins get a notice 7 days, 3 days and 24 hours before it expires.</p>
      </div>

      {kvm.formError && (
        <p className="text-sm text-destructive" role="alert">
          {kvm.formError}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button intent="primary" type="submit" size="sm" disabled={kvm.saving}>
          {kvm.saving && <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden />}
          Make key
        </Button>
        <Button type="button" size="sm" intent="outline" onClick={kvm.closeForm} disabled={kvm.saving}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** The one-time code: shown once, in memory only. */
function PairingCode({ kvm }: { kvm: CliKeysViewModel }) {
  const c = kvm.created!;
  const k = kvm.createdKey ?? c.key;
  const pairedNow = k.state === "active";
  const until = codeValidUntil(c.key);
  return (
    <div
      className="flex flex-col gap-3 rounded-md border border-green-500/40 bg-green-50 p-3 dark:bg-green-950/30"
      data-testid="cli-key-code"
    >
      <p className="text-sm font-medium">{pairedNow ? `${k.name} is paired.` : `Pairing code for ${k.name}`}</p>
      {!pairedNow && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <code className="rounded bg-background/70 px-2 py-1 font-mono text-lg tracking-widest" data-testid="cli-key-code-value">
              {c.code}
            </code>
            <CopyButton textToCopy={c.code} label="The pairing code" size="icon" className="h-8 w-8 shrink-0" />
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">On that machine, run this and type the code when asked:</span>
            <div className="flex min-w-0 items-center gap-2">
              <code className="min-w-0 break-all rounded bg-background/70 px-1.5 py-0.5 text-xs">{c.command}</code>
              <CopyButton textToCopy={c.command} label="The login command" size="icon" className="h-7 w-7 shrink-0" />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            {`The code works once${until ? `, until ${until}` : ", for 10 minutes"}, and is shown only now. If it runs out, make a new key. `}
            <a href={CLI_DOCS_URL} target="_blank" rel="noreferrer" className="text-xs underline">
              How to get and use the command
            </a>
          </p>
        </>
      )}
      <div>
        <Button type="button" size="sm" intent="outline" onClick={kvm.dismissCreated}>
          Done
        </Button>
      </div>
    </div>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-sm break-words">{children}</span>
    </div>
  );
}

function KeyRow({ k, kvm, now }: { k: CliKeyView; kvm: CliKeysViewModel; now: Date }) {
  const dead = k.state === "revoked" || k.state === "expired" || k.state === "code_expired";
  return (
    <li className={cn("flex flex-col gap-3 rounded-md border border-border p-3", dead && "opacity-60")} data-testid={`cli-key-${k.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="font-medium break-words">{k.name}</span>
          <StatusBadge status={keyBadge(k, now)} />
        </div>
        {k.state !== "revoked" && (
          <Button type="button" size="sm" intent="outline" onClick={() => kvm.askRevoke(k.id)}>
            <Ban className="mr-1 h-4 w-4" aria-hidden />
            Revoke
          </Button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3 lg:grid-cols-5">
        <Fact label="Admin">{k.userName ?? "—"}</Fact>
        <Fact label="May">{scopesText(k.scopes)}</Fact>
        <Fact label="Created">{formatWhen(k.createdAt)}</Fact>
        <Fact label="Last used">{lastUsedLine(k, formatWhen)}</Fact>
        <Fact label={k.state === "revoked" ? "Revoked" : k.state === "expired" ? "Expired" : "Expires"}>{expiryText(k, now)}</Fact>
      </div>
      {k.fingerprint && k.state !== "revoked" && (
        <p className="text-xs text-muted-foreground break-all">{`Key ${k.fingerprint.slice(0, 15)}…`}</p>
      )}
    </li>
  );
}

function RevokeDialog({ kvm }: { kvm: CliKeysViewModel }) {
  const k = kvm.revokeTarget;
  return (
    <Dialog open={!!k} onOpenChange={(o) => !o && kvm.cancelRevoke()}>
      <DialogContent size="md">
        <DialogHeader className="flex flex-col gap-2">
          <DialogTitle>{k ? `Revoke ${k.name}?` : "Revoke?"}</DialogTitle>
          <DialogDescription>
            Commands using this key stop at once; a run it started stays in Past runs for the web to finish. A revoked key
            can&apos;t be turned back on; make a new key if that machine still needs one.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2">
          <Button type="button" intent="outline" onClick={kvm.cancelRevoke}>
            Cancel
          </Button>
          <Button type="button" intent="destructive" onClick={kvm.confirmRevoke} disabled={kvm.revoking}>
            Revoke
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
