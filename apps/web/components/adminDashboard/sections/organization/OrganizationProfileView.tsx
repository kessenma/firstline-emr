// apps/web/components/adminDashboard/sections/organization/OrganizationProfileView.tsx
"use client"

import { clinicalDateOr } from "@firstline/shared/i18n";
import type { MouseEvent } from "react"
import { Loader2 } from "lucide-react"
import { isPhoneCodeList, PHONE_CODE_LIST_SIZES } from "@firstline/shared/org"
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
import { sections } from "../../sectionRegistry"
import { useAdminSectionNav } from "../../context/AdminSectionNavContext"
import { useOrganizationProfileViewModel, type DetailsForm } from "./OrganizationProfileViewModel"
import { ArabicMonthNamesCard } from "./LanguageSwitches"
import { MonthNamesCard } from "./MonthNamesCard"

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
  const nav = useAdminSectionNav()

  // Inside the dashboard, switch sections in place; otherwise the link loads /admin?section=.
  const openAppearance = (e: MouseEvent<HTMLAnchorElement>) => {
    const appearance = sections.find((s) => s.id === "appearance")
    if (appearance && nav) {
      e.preventDefault()
      nav.selectSection(appearance)
    }
  }

  if (vm.loading) {
    return (
      <div className="flex items-center gap-2 p-6 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading…
      </div>
    )
  }
  if (vm.loadError) return <p className="p-6 text-destructive">{vm.loadError}</p>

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

      <div className="flex flex-col gap-3 rounded-lg border border-border p-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-foreground">The logo and your organization&apos;s colors are in Appearance.</p>
        <Button type="button" intent="outline" size="sm" asChild>
          <a href="/admin?section=appearance" onClick={openAppearance}>
            Open Appearance
          </a>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Patient pages</CardTitle>
          <CardDescription>The intake form, prescription page and video call page.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <label className="flex items-center justify-between gap-4">
            <span>
              <span className="block text-sm font-medium">Show “Powered by Firstline”</span>
              <span className="block text-xs text-muted-foreground">A small link in the footer of patient pages.</span>
            </span>
            <Switch
              checked={vm.patientPages.showPoweredBy}
              onCheckedChange={(v) => vm.setPatientPages({ showPoweredBy: v })}
            />
          </label>
          <Button
            type="button"
            intent="primary"
            onClick={vm.savePatientPages}
            loading={vm.savingPatientPages}
            disabled={!vm.patientPagesChanged}
            className="self-start"
          >
            Save patient page setting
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

      <MonthNamesCard />

      {/* Shown only where staff can read Arabic screens (docs/features/languages D22). */}
      <ArabicMonthNamesCard />
    </div>
  )
}

export default OrganizationProfileView