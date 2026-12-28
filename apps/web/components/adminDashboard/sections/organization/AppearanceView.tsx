// apps/web/components/adminDashboard/sections/organization/AppearanceView.tsx
//
// Admin › Organization › Appearance: organization colours with a preview of Firstline's
// buttons, fields and links in light and dark, "Use these colors on patient pages", a reset and
// three logos (design-system plan D9, Phases 5b and 9). Saved colours apply to staff pages and
// the iPhone app automatically (Q9); status colours never change.
"use client"

import { AlertTriangle, Loader2, RotateCcw } from "lucide-react"
import {
  type OrgTheme,
  type OrgThemeAdjustment,
  type OrgThemeMode,
  type OrgThemeWarning,
} from "@firstline/shared/org"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { OrgLogo } from "@/components/org/OrgLogo"
import { AppearanceLogos } from "./AppearanceLogos"
import { AppearancePreview } from "./AppearancePreview"
import { useAppearanceViewModel } from "./AppearanceViewModel"
import { previewScopeStyle } from "./previewScope"

const KEY_LABELS: Record<OrgThemeAdjustment["key"], string> = {
  primary: "Buttons",
  primaryText: "Links and text",
  ring: "Focus ring",
  brandAccent: "Highlights",
}

const STATUS_LABELS: Record<OrgThemeWarning["status"], string> = {
  error: "the red Firstline uses for errors",
  success: "the color Firstline uses for success",
}

function Swatch({ color }: { color: string }) {
  return <span className="inline-block h-4 w-4 shrink-0 rounded border border-border align-middle" style={{ background: color }} />
}

export function AppearanceView({ isDialog }: { isDialog?: boolean }) {
  const vm = useAppearanceViewModel()

  if (vm.loading) {
    return (
      <div className="flex items-center gap-2 p-6 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading…
      </div>
    )
  }
  if (vm.loadError) return <p className="p-6 text-destructive">{vm.loadError}</p>

  const previewProfile = {
    logoUrls: vm.profile?.logoUrls ?? null,
    displayName: vm.profile?.displayName || "Firstline",
    logoVariants: vm.logoVariants ?? undefined,
  }
  const picked = !!(vm.normalized.primary || vm.normalized.secondary)

  return (
    <div className={`flex flex-col gap-6 ${isDialog ? "" : "max-w-5xl"}`}>
      <Card>
        <CardHeader>
          <CardTitle>Colors</CardTitle>
          <CardDescription>
            Pick a primary and a secondary color. Firstline works out the shades for light and dark mode and keeps
            text readable. Once saved, staff pages and the iPhone app use them for everyone (no switch), and patient
            pages too when you turn that on below. Status colors (errors, warnings, allergies) never change.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          <div className="grid gap-6 sm:grid-cols-2">
            <ColorField
              label="Primary"
              hint="Buttons, links and the focus ring."
              value={vm.form.primaryColor}
              onChange={(v) => vm.setForm({ primaryColor: v })}
              suggestions={vm.suggested}
              error={vm.errors.primaryColor}
            />
            <ColorField
              label="Secondary"
              hint="Highlights, progress and the patient page glow."
              value={vm.form.secondaryColor}
              onChange={(v) => vm.setForm({ secondaryColor: v })}
              suggestions={vm.suggested}
              error={vm.errors.secondaryColor}
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              intent="outline"
              size="sm"
              onClick={vm.reset}
              disabled={!vm.form.primaryColor && !vm.form.secondaryColor}
              leftIcon={<RotateCcw />}
            >
              Reset to Firstline defaults
            </Button>
            {vm.resetPending && (
              <span className="text-xs text-muted-foreground" data-testid="reset-pending">
                Save to go back to Firstline&apos;s greyscale on every page and phone.
              </span>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium">Preview</p>
            <p className="text-xs text-muted-foreground">
              Staff pages and the iPhone app look like this after you save. Nothing changes until then.
            </p>
            <AppearancePreview theme={vm.theme} />
          </div>

          <ContrastNotes theme={vm.theme} picked={picked} />
          <StatusWarnings warnings={vm.theme.warnings} />

          <div className="flex flex-col gap-3 border-t border-border pt-6">
            <p className="text-sm font-medium">Patient pages</p>
            <PatientPagePreview theme={vm.theme} name={previewProfile.displayName} profile={previewProfile} />
            <label className="flex items-center justify-between gap-4">
              <span>
                <span className="block text-sm font-medium">Use these colors on patient pages</span>
                <span className="block text-xs text-muted-foreground">
                  The intake form, new patient page, prescription page, video call page and privacy notice. Off:
                  they keep Firstline&apos;s colors.
                </span>
              </span>
              <Switch
                checked={vm.form.brandPatientPages}
                onCheckedChange={(v) => vm.setForm({ brandPatientPages: v })}
                aria-label="Use these colors on patient pages"
              />
            </label>
          </div>

          <div>
            <Button type="button" intent="primary" onClick={vm.save} loading={vm.saving} disabled={!vm.changed}>
              Save colors
            </Button>
          </div>
        </CardContent>
      </Card>

      <AppearanceLogos vm={vm} />

      <Dialog open={vm.confirming} onOpenChange={(open) => !open && vm.cancelConfirm()}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Save a color that looks like a status color?</DialogTitle>
            <DialogDescription>
              People may read it as a warning or a confirmation. Status colors themselves don&apos;t change.
            </DialogDescription>
          </DialogHeader>
          <ul className="flex flex-col gap-2 text-sm">
            {vm.theme.warnings.map((w) => (
              <li key={`${w.color}-${w.status}`} className="flex items-center gap-2">
                <Swatch color={w.value} />
                <Swatch color={w.statusColor} />
                <span>{`The ${w.color} color is close to ${STATUS_LABELS[w.status]}.`}</span>
              </li>
            ))}
          </ul>
          <DialogFooter className="gap-2">
            <Button type="button" intent="outline" onClick={vm.cancelConfirm}>
              Go back
            </Button>
            <Button type="button" intent="primary" onClick={vm.confirmSave} loading={vm.saving}>
              Save anyway
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/** What orgTheme() changed so text and controls stay readable, both modes (Q17). */
function ContrastNotes({ theme, picked }: { theme: OrgTheme; picked: boolean }) {
  if (!picked) {
    return <p className="text-sm text-muted-foreground">Showing Firstline&apos;s colors. Pick a color to see it above.</p>
  }
  if (theme.adjusted.length === 0) {
    return (
      <p className="text-sm text-muted-foreground" data-testid="contrast-notes">
        Your colors read well in light and dark mode. Nothing was changed.
      </p>
    )
  }
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border p-3 text-sm" data-testid="contrast-notes">
      <p>So that everything stays readable, the preview uses a different shade here:</p>
      <ul className="flex flex-col gap-1.5">
        {theme.adjusted.map((a) => (
          <li key={`${a.mode}-${a.key}`} className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="w-24 shrink-0 text-muted-foreground">{a.mode === "light" ? "Light mode" : "Dark mode"}</span>
            <span className="w-28 shrink-0">{KEY_LABELS[a.key]}</span>
            <Swatch color={a.from} />
            <span className="font-mono text-xs">{a.from}</span>
            <span aria-hidden="true">→</span>
            <Swatch color={a.to} />
            <span className="font-mono text-xs">{a.to}</span>
            <span className="text-xs text-muted-foreground">
              {`${a.ratio.toFixed(1)}:1, yours ${a.fromRatio.toFixed(1)}:1 (${a.floor}:1 needed)`}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Colours close to a status colour (Q18): a warning here, and a confirm on save. */
function StatusWarnings({ warnings }: { warnings: OrgThemeWarning[] }) {
  if (warnings.length === 0) return null
  return (
    <div className="flex flex-col gap-2" data-testid="status-warnings">
      {warnings.map((w) => (
        <div
          key={`${w.color}-${w.status}`}
          className="flex items-center gap-2 rounded-lg border border-amber-500/50 bg-amber-500/10 p-3 text-sm"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden="true" />
          <Swatch color={w.value} />
          <Swatch color={w.statusColor} />
          <span>
            {`The ${w.color} color is close to ${STATUS_LABELS[w.status]}. People may take it for a warning or a confirmation. You can still save it.`}
          </span>
        </div>
      ))}
    </div>
  )
}

function ColorField({
  label,
  hint,
  value,
  onChange,
  suggestions,
  error,
}: {
  label: string
  hint: string
  value: string
  onChange: (v: string) => void
  suggestions: string[]
  error?: string
}) {
  const id = `org-color-${label.toLowerCase()}`
  const valid = /^#[0-9a-f]{6}$/i.test(value)
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={`${label} color picker`}
          value={valid ? value : "#000000"}
          onChange={(e) => onChange(e.target.value)}
          className="h-9 w-12 cursor-pointer rounded border bg-transparent p-0.5"
        />
        <Input
          id={id}
          value={value}
          placeholder="Firstline default"
          onChange={(e) => onChange(e.target.value)}
          className="w-36 font-mono"
        />
        {value && (
          <Button type="button" intent="ghost" size="sm" onClick={() => onChange("")}>
            Clear
          </Button>
        )}
      </div>
      {error ? <p className="text-xs text-destructive">{error}</p> : <p className="text-xs text-muted-foreground">{hint}</p>}
      {suggestions.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">From your logo:</span>
          {suggestions.map((c) => (
            <button
              key={c}
              type="button"
              title={c}
              aria-label={`Use ${c}`}
              onClick={() => onChange(c)}
              className="h-6 w-6 rounded-full border shadow-sm"
              style={{ background: c }}
            />
          ))}
        </div>
      )}
    </div>
  )
}

/**
 * A small mock of the intake form header with the colours patient pages get when their switch
 * is on: the same orgTheme() values as staff pages (Phase 9), light and dark.
 */
function PatientPagePreview({
  theme,
  name,
  profile,
}: {
  theme: OrgTheme
  name: string
  profile: { logoUrls: any; displayName: string; logoVariants?: any }
}) {
  const panel = (mode: OrgThemeMode) => (
    <div
      className={`${mode === "dark" ? "dark " : ""}overflow-hidden rounded-lg border`}
      style={previewScopeStyle(mode, theme)}
      data-patient-preview-mode={mode}
    >
      <div className="relative overflow-hidden rounded-lg bg-background p-4 text-foreground">
        <div
          className="pointer-events-none absolute -left-10 -top-10 h-32 w-32 rounded-full opacity-40 blur-2xl"
          style={{ background: "var(--color-brand-accent)" }}
        />
        <div className="relative flex flex-col items-center gap-2">
          <OrgLogo size={40} profile={profile} />
          <p className="text-sm font-semibold">{name}</p>
          <div className="h-1.5 w-full rounded-full bg-muted">
            <div className="h-1.5 w-2/3 rounded-full bg-[color:var(--color-brand-accent)]" />
          </div>
          <span className="mt-1 rounded-full bg-primary px-4 py-1.5 text-xs text-primary-foreground">Submit</span>
          <span className="text-xs text-[color:var(--color-primary-text)] underline">Privacy notice</span>
        </div>
      </div>
    </div>
  )
  return (
    <div className="grid gap-3 sm:grid-cols-2" data-testid="patient-page-preview">
      {panel("light")}
      {panel("dark")}
    </div>
  )
}

export default AppearanceView
