// apps/web/components/adminDashboard/sections/organization/OrganizationProfileView.tsx
"use client"

import { clinicalDateOr } from "@firstline/shared/i18n";
import { useRef } from "react"
import { AlertTriangle, Loader2, Trash2, Upload } from "lucide-react"
import {
  brandVariables,
  contrastRatio,
  isPhoneCodeList,
  LIGHT_BACKGROUND,
  PHONE_CODE_LIST_SIZES,
} from "@firstline/shared/org"
import {
  DEFAULT_MISSION_FILE_ACCESS,
  MISSION_FILE_ACCESS_LABELS,
  MISSION_FILE_ACCESS_VALUES,
  isMissionFileAccess,
} from "@firstline/shared/media"
import {
  DEFAULT_TWO_FACTOR_RESET_POLICY,
  TWO_FACTOR_RESET_POLICIES,
  TWO_FACTOR_RESET_POLICY_LABELS,
  isTwoFactorResetPolicy,
} from "@firstline/shared/2fa"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { OrgLogo } from "@/components/org/OrgLogo"
import { useOrganizationProfileViewModel, type DetailsForm } from "./OrganizationProfileViewModel"
import { ArabicMonthNamesCard } from "./LanguageSwitches"

/** 5969 → "5,969". */
const formatCount = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",")

const FIELDS: { key: keyof DetailsForm; label: string; hint?: string; type?: string; multiline?: boolean }[] = [
  { key: "name", label: "Organization name", hint: "What patients and staff see, e.g. on the intake form and in Telegram messages." },
  { key: "shortName", label: "Short name", hint: "Optional. Used where space is tight. Up to 40 characters." },
  { key: "legalName", label: "Legal name", hint: "Optional. Used in legal documents if it differs from the name." },
  { key: "address", label: "Address", hint: "Shown in legal documents only.", multiline: true },
  { key: "contactEmail", label: "Contact email", hint: "Shown in legal documents and the footer of patient pages.", type: "email" },
  { key: "contactPhone", label: "Contact phone", hint: "Shown in the footer of patient pages.", type: "tel" },
  { key: "website", label: "Website" },
]

export function OrganizationProfileView({ isDialog }: { isDialog?: boolean }) {
  const vm = useOrganizationProfileViewModel()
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
    displayName: vm.details.name.trim() || vm.profile?.displayName || "Firstline",
  }

  return (
    <div className={`flex flex-col gap-6 ${isDialog ? "" : "max-w-4xl"}`}>
      {vm.documentsWithOldDetails > 0 && (
        <div className="flex flex-col gap-3 rounded-lg border border-amber-500/50 bg-amber-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-foreground">
            {vm.documentsWithOldDetails} published legal document
            {vm.documentsWithOldDetails === 1 ? " uses" : "s use"} details you have since changed. They keep the old
            details until you publish them again.
          </p>
          <Button size="sm" onClick={vm.republish} disabled={vm.republishing}>
            {vm.republishing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Publish them again
          </Button>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Organization details</CardTitle>
          <CardDescription>
            Leave the name empty to show “Firstline”.
            {vm.profile?.updatedAt && (
              <>
                {" "}Last saved {clinicalDateOr(new Date(vm.profile.updatedAt).toLocaleString(), new Date(vm.profile.updatedAt), "dateTime")}
                {vm.profile.updatedByName ? ` by ${vm.profile.updatedByName}` : ""}.
              </>
            )}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="grid gap-4 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault()
              vm.saveDetails()
            }}
          >
            {FIELDS.map((f) => (
              <div key={f.key} className={f.multiline || f.key === "name" ? "sm:col-span-2 flex flex-col gap-1" : "flex flex-col gap-1"}>
                <Label htmlFor={`org-${f.key}`}>{f.label}</Label>
                {f.multiline ? (
                  <Textarea
                    id={`org-${f.key}`}
                    rows={3}
                    value={vm.details[f.key]}
                    onChange={(e) => vm.setDetail(f.key, e.target.value)}
                  />
                ) : (
                  <Input
                    id={`org-${f.key}`}
                    type={f.type ?? "text"}
                    value={vm.details[f.key]}
                    onChange={(e) => vm.setDetail(f.key, e.target.value)}
                  />
                )}
                {vm.errors[f.key] ? (
                  <p className="text-xs text-destructive">{vm.errors[f.key]}</p>
                ) : (
                  f.hint && <p className="text-xs text-muted-foreground">{f.hint}</p>
                )}
              </div>
            ))}
            <div className="sm:col-span-2">
              <Button type="submit" disabled={vm.savingDetails}>
                {vm.savingDetails && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Save details
              </Button>
            </div>
          </form>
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
            <Button onClick={() => fileInput.current?.click()} disabled={vm.uploadingLogo}>
              {vm.uploadingLogo ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
              {vm.profile?.logoUrls ? "Upload a new logo" : "Upload logo"}
            </Button>
            {vm.profile?.logoUrls && (
              <Button variant="outline" onClick={vm.removeLogo} disabled={vm.removingLogo}>
                <Trash2 className="mr-2 h-4 w-4" /> Remove
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Patient pages</CardTitle>
          <CardDescription>
            Colors for the intake form, prescription page and video call page. Staff pages keep Firstline’s colors.
            Text on your colors is set to black or white automatically.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          <div className="grid gap-6 sm:grid-cols-2">
            <ColorField
              label="Primary"
              hint="Buttons, links and headings."
              value={vm.colors.primaryColor}
              onChange={(v) => vm.setColors({ primaryColor: v })}
              suggestions={vm.suggested}
              error={vm.errors.primaryColor}
            />
            <ColorField
              label="Secondary"
              hint="Highlights, the background glow and progress."
              value={vm.colors.secondaryColor}
              onChange={(v) => vm.setColors({ secondaryColor: v })}
              suggestions={vm.suggested}
              error={vm.errors.secondaryColor}
            />
          </div>

          {vm.warnings.map((w) => (
            <div key={w.color} className="flex flex-col gap-2 rounded-lg border border-amber-500/50 bg-amber-500/10 p-3 text-sm sm:flex-row sm:items-center sm:justify-between">
              <span>
                The {w.color} color is hard to see on a light background (contrast {w.ratio}:1, 3:1 is recommended).
              </span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => vm.setColors(w.color === "primary" ? { primaryColor: w.suggestion } : { secondaryColor: w.suggestion })}
              >
                <span className="mr-2 inline-block h-4 w-4 rounded border" style={{ background: w.suggestion }} />
                Use {w.suggestion}
              </Button>
            </div>
          ))}

          <BrandPreview
            primary={vm.normalizedColors.primary}
            secondary={vm.normalizedColors.secondary}
            name={previewProfile.displayName}
            profile={previewProfile}
          />

          <div className="flex flex-col gap-3">
            <label className="flex items-center justify-between gap-4">
              <span>
                <span className="block text-sm font-medium">Use these colors on patient pages</span>
                <span className="block text-xs text-muted-foreground">Off: patient pages keep Firstline’s colors.</span>
              </span>
              <Switch
                checked={vm.colors.brandPatientPages}
                onCheckedChange={(v) => vm.setColors({ brandPatientPages: v })}
              />
            </label>
            <label className="flex items-center justify-between gap-4">
              <span>
                <span className="block text-sm font-medium">Show “Powered by Firstline”</span>
                <span className="block text-xs text-muted-foreground">A small link in the footer of patient pages.</span>
              </span>
              <Switch checked={vm.colors.showPoweredBy} onCheckedChange={(v) => vm.setColors({ showPoweredBy: v })} />
            </label>
          </div>

          <Button onClick={vm.saveColors} disabled={vm.savingColors}>
            {vm.savingColors && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Save patient page settings
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Phones</CardTitle>
          <CardDescription>
            Which ICD-10 code list the iPhone and Android app search when they have no connection. Online, phones
            search the full list on this server either way. Both lists are already in the app; nothing extra is
            downloaded.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <RadioGroup
            value={vm.phoneCodeList}
            onValueChange={(v) => {
              if (isPhoneCodeList(v) && v !== vm.phoneCodeList) vm.setPhoneCodeList(v)
            }}
            disabled={vm.savingPhoneCodeList}
            aria-label="Offline code list on phones"
            className="gap-3"
          >
            <label className="flex items-start gap-3">
              <RadioGroupItem value="common" id="phone-codes-common" className="mt-0.5" />
              <span>
                <span className="block text-sm font-medium">
                  Common codes ({formatCount(PHONE_CODE_LIST_SIZES.common)}, default)
                </span>
                <span className="block text-xs text-muted-foreground">
                  Diagnoses seen often in clinics and emergency rooms, plus conditions common in humanitarian work.
                </span>
              </span>
            </label>
            <label className="flex items-start gap-3">
              <RadioGroupItem value="extended" id="phone-codes-extended" className="mt-0.5" />
              <span>
                <span className="block text-sm font-medium">
                  Larger list ({formatCount(PHONE_CODE_LIST_SIZES.extended)})
                </span>
                <span className="block text-xs text-muted-foreground">
                  Adds less frequent diagnoses. Searches stay fast; results can be longer.
                </span>
              </span>
            </label>
          </RadioGroup>
          {vm.errors.phoneCodeList && <p className="mt-2 text-xs text-destructive">{vm.errors.phoneCodeList}</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Mission files</CardTitle>
          <CardDescription>
            Who can open a mission&apos;s files (attachments and hospital photos). Members and admins always can;
            others can ask to join the mission.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <RadioGroup
            value={vm.missionFileAccess}
            onValueChange={(v) => {
              if (isMissionFileAccess(v)) vm.setMissionFileAccess(v)
            }}
            aria-label="Who can open a mission's files"
            className="flex flex-col gap-3"
          >
            {MISSION_FILE_ACCESS_VALUES.map((value) => (
              <label key={value} className="flex cursor-pointer items-center gap-3 text-sm">
                <RadioGroupItem value={value} id={`mission-files-${value}`} />
                <span className="flex flex-wrap items-baseline gap-2">
                  {MISSION_FILE_ACCESS_LABELS[value]}
                  {value === DEFAULT_MISSION_FILE_ACCESS && (
                    <span className="text-xs text-muted-foreground">Default</span>
                  )}
                </span>
              </label>
            ))}
          </RadioGroup>
          <Button
            type="button"
            onClick={vm.saveMissionFiles}
            disabled={vm.savingMissionFiles || !vm.missionFileAccessChanged}
            className="self-start"
          >
            {vm.savingMissionFiles && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Save mission file setting
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Two-factor resets</CardTitle>
          <CardDescription>
            Who can reset someone&apos;s two-factor sign-in when they lose their phone (Password &amp; 2FA
            Reset). Password resets aren&apos;t affected. When resets are off, backup codes still work and the
            server operator can still reset an account.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <RadioGroup
            value={vm.twoFactorResetPolicy}
            onValueChange={(v) => {
              if (isTwoFactorResetPolicy(v)) vm.setTwoFactorResetPolicy(v)
            }}
            aria-label="Who can reset two-factor sign-in"
            className="flex flex-col gap-3"
          >
            {TWO_FACTOR_RESET_POLICIES.map((value) => (
              <label key={value} className="flex cursor-pointer items-center gap-3 text-sm">
                <RadioGroupItem value={value} id={`two-factor-resets-${value}`} />
                <span className="flex flex-wrap items-baseline gap-2">
                  {TWO_FACTOR_RESET_POLICY_LABELS[value]}
                  {value === DEFAULT_TWO_FACTOR_RESET_POLICY && (
                    <span className="text-xs text-muted-foreground">Default</span>
                  )}
                </span>
              </label>
            ))}
          </RadioGroup>
          <Button
            type="button"
            onClick={vm.saveTwoFactorResets}
            disabled={vm.savingTwoFactorResets || !vm.twoFactorResetPolicyChanged}
            className="self-start"
          >
            {vm.savingTwoFactorResets && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Save two-factor reset setting
          </Button>
        </CardContent>
      </Card>

      {/* Shown only where staff can read Arabic screens (docs/features/languages D22). */}
      <ArabicMonthNamesCard />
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
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange("")}>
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
const PREVIEW_BASE = {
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

/** A small mock of the intake form header, light and dark, with the picked colors. */
function BrandPreview({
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
    const base = PREVIEW_BASE[mode]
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
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium">Preview</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {panel("light")}
        {panel("dark")}
      </div>
      {primary && (
        <p className="text-xs text-muted-foreground">
          Primary on the page background: {contrastRatio(primary, LIGHT_BACKGROUND).toFixed(1)}:1
        </p>
      )}
    </div>
  )
}

export default OrganizationProfileView
