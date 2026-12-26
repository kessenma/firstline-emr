// apps/web/components/adminDashboard/sections/organization/AppearanceView.tsx
//
// Admin › Organization › Appearance: logo, organization colours with a preview of Firstline's
// buttons, fields and links in light and dark, and "Use these colors on patient pages"
// (design-system plan D9, Phase 5b). Staff pages keep Firstline's colours in this phase.
"use client"

import { useRef } from "react"
import { AlertTriangle, Loader2, RotateCcw, Trash2, Upload } from "lucide-react"
import {
  brandVariables,
  type OrgTheme,
  type OrgThemeAdjustment,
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
import { AppearancePreview } from "./AppearancePreview"
import { useAppearanceViewModel } from "./AppearanceViewModel"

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
  const fileInput = useRef<HTMLInputElement>(null)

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
  }
  const picked = !!(vm.normalized.primary || vm.normalized.secondary)

  return (
    <div className={`flex flex-col gap-6 ${isDialog ? "" : "max-w-5xl"}`}>
      <Card>
        <CardHeader>
          <CardTitle>Colors</CardTitle>
          <CardDescription>
            Pick a primary and a secondary color. Firstline works out the shades for light and dark mode and keeps
            text readable. Status colors (errors, warnings, allergies) never change. Today only patient pages use your
            colors; staff pages keep Firstline&apos;s.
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
          <div>
            <Button
              type="button"
              intent="outline"
              size="sm"
              onClick={vm.reset}
              disabled={!vm.form.primaryColor && !vm.form.secondaryColor}
              leftIcon={<RotateCcw />}
            >
              Use Firstline&apos;s colors
            </Button>
          </div>

          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium">Preview</p>
            <p className="text-xs text-muted-foreground">
              Firstline&apos;s buttons, fields and links with your colors. Only this preview changes.
            </p>
            <AppearancePreview theme={vm.theme} />
          </div>

          <ContrastNotes theme={vm.theme} picked={picked} />
          <StatusWarnings warnings={vm.theme.warnings} />

          <div className="flex flex-col gap-3 border-t border-border pt-6">
            <p className="text-sm font-medium">Patient pages</p>
            <PatientPagePreview
              primary={vm.normalized.primary}
              secondary={vm.normalized.secondary}
              name={previewProfile.displayName}
              profile={previewProfile}
            />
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

      <Card>
        <CardHeader>
          <CardTitle>Logo</CardTitle>
          <CardDescription>
            Best: a 1024 × 1024 PNG with a transparent background. PNG, JPEG or WebP, up to 5 MB, at least 256 × 256.
            Shown on the login page, patient pages, the iPhone app and chart exports.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-wrap items-end gap-4">
            <div className="flex flex-col items-center gap-1">
              <div className="flex h-28 w-28 items-center justify-center rounded-lg border bg-white">
                <OrgLogo size={96} profile={previewProfile} markClassName="text-black" />
              </div>
              <span className="text-xs text-muted-foreground">Light</span>
            </div>
            <div className="flex flex-col items-center gap-1">
              <div className="flex h-28 w-28 items-center justify-center rounded-lg border bg-neutral-900">
                <OrgLogo size={96} profile={previewProfile} markClassName="text-white" />
              </div>
              <span className="text-xs text-muted-foreground">Dark</span>
            </div>
            <div className="flex flex-col items-center gap-1">
              <div className="flex h-10 w-10 items-center justify-center rounded border bg-white">
                <OrgLogo size={16} profile={previewProfile} markClassName="text-black" />
              </div>
              <span className="text-xs text-muted-foreground">Browser tab</span>
            </div>
          </div>
          {vm.paddedNotice && (
            <p className="flex items-center gap-2 text-sm text-amber-700 dark:text-amber-400">
              <AlertTriangle className="h-4 w-4" />
              Your image wasn’t square, so it was padded with transparent space. Upload a square image for a closer fit.
            </p>
          )}
          <input
            ref={fileInput}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) vm.uploadLogo(file)
              e.target.value = ""
            }}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              intent="primary"
              onClick={() => fileInput.current?.click()}
              loading={vm.uploadingLogo}
              leftIcon={<Upload />}
            >
              {vm.profile?.logoUrls ? "Upload a new logo" : "Upload logo"}
            </Button>
            {vm.profile?.logoUrls && (
              <Button type="button" intent="outline" onClick={vm.removeLogo} loading={vm.removingLogo} leftIcon={<Trash2 />}>
                Remove
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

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

/** Firstline's own page colors (styles/globals.css), used when no color is picked. */
const PATIENT_PREVIEW_BASE = {
  light: {
    "--background": "27 100% 98%",
    "--foreground": "0 0% 3.9%",
    "--muted": "0 0% 96.1%",
    "--primary": "0 0% 9%",
    "--primary-foreground": "0 0% 98%",
    "--accent": "172 45% 41%",
    "--accent-foreground": "0 0% 98%",
  },
  dark: {
    "--background": "0 0% 3.9%",
    "--foreground": "0 0% 98%",
    "--muted": "0 0% 14.9%",
    "--primary": "0 0% 98%",
    "--primary-foreground": "0 0% 9%",
    "--accent": "172 45% 41%",
    "--accent-foreground": "0 0% 98%",
  },
} as const

/**
 * A small mock of the intake form header with the colours patient pages get today
 * (brandVariables(), unchanged in this phase), light and dark.
 */
function PatientPagePreview({
  primary,
  secondary,
  name,
  profile,
}: {
  primary: string | null
  secondary: string | null
  name: string
  profile: { logoUrls: any; displayName: string }
}) {
  const vars = brandVariables(primary, secondary)
  // Tailwind resolves --color-* at :root, so a box can't restyle itself through
  // --primary alone: set the resolved colors here, with each mode's own page
  // colors so the light preview is light inside the dark dashboard.
  const panelStyle = (mode: "light" | "dark"): React.CSSProperties => {
    const base = PATIENT_PREVIEW_BASE[mode]
    const v = { ...base, ...vars[mode] } as Record<string, string>
    return {
      ...v,
      "--color-primary": `hsl(${v["--primary"]})`,
      "--color-primary-foreground": `hsl(${v["--primary-foreground"]})`,
      "--color-accent": `hsl(${v["--accent"]})`,
      "--color-accent-foreground": `hsl(${v["--accent-foreground"]})`,
      "--color-background": `hsl(${base["--background"]})`,
      "--color-foreground": `hsl(${base["--foreground"]})`,
      "--color-muted": `hsl(${base["--muted"]})`,
    } as React.CSSProperties
  }
  const panel = (mode: "light" | "dark") => (
    <div className="overflow-hidden rounded-lg border" style={panelStyle(mode)}>
      <div className="relative overflow-hidden rounded-lg bg-background p-4 text-foreground">
        <div
          className="pointer-events-none absolute -left-10 -top-10 h-32 w-32 rounded-full opacity-40 blur-2xl"
          style={{ background: "hsl(var(--accent))" }}
        />
        <div className="relative flex flex-col items-center gap-2">
          <OrgLogo size={40} profile={profile} />
          <p className="text-sm font-semibold text-primary">{name}</p>
          <div className="h-1.5 w-full rounded-full bg-muted">
            <div className="h-1.5 w-2/3 rounded-full bg-accent" />
          </div>
          <span className="mt-1 rounded-full bg-primary px-4 py-1.5 text-xs text-primary-foreground">Submit</span>
          <span className="text-xs text-primary underline">Privacy notice</span>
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
