// apps/web/components/adminDashboard/sections/privacy-settings/PrivacySettingsView.tsx
//
// Admin "Privacy Settings": how much a phone push about a patient says, whether phones keep
// patient screens out of screenshots, and whether a care-team lead may delete a patient.
// Each control saves on change. On a demo the controls are shown and locked: a change would
// apply to every visitor.
"use client"

import { Loader2 } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Switch } from "@/components/ui/switch"
import {
  BLOCK_SCREENSHOTS_TEXT,
  DEFAULT_PUSH_DETAIL_LEVEL,
  LEADS_DELETE_TEXT,
  PUSH_DETAIL_LEVELS,
  PUSH_DETAIL_TEXT,
  isPushDetailLevel,
} from "@firstline/shared/org"
import { pushNoticeContent } from "@firstline/shared/staff-bot"
import { useDemo } from "@/components/demo/useDemo"
import { DEMO_SECTION_NOTE } from "@/lib/demo/adminSections"
import { usePrivacySettingsViewModel } from "./PrivacySettingsViewModel"

/** A made-up patient message, to show what a push says at the chosen level. */
const SAMPLE = { key: "patient_message", title: "Testa Patientson", body: "My wound is red since this morning" }

export function PrivacySettingsView({ isDialog }: { isDialog?: boolean }) {
  const vm = usePrivacySettingsViewModel()
  const demo = useDemo() !== null
  const locked = demo || vm.saving

  if (vm.loading) {
    return (
      <div className="flex items-center gap-2 p-6 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading…
      </div>
    )
  }
  if (vm.loadError) return <p className="p-6 text-red-700 dark:text-red-400">{vm.loadError}</p>

  const s = vm.settings
  const example = pushNoticeContent({ ...SAMPLE, level: s.pushDetailLevel })

  return (
    <div className={`flex flex-col gap-6 ${isDialog ? "" : "max-w-4xl"}`}>
      {demo && <p className="text-sm text-muted-foreground">{DEMO_SECTION_NOTE}: the settings are shown, not changed.</p>}

      <Card>
        <CardHeader>
          <CardTitle>Push notifications about patients</CardTitle>
          <CardDescription>
            How much a phone notification about a patient says. It can show on a locked screen. The staff
            Telegram bot has its own setting.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <RadioGroup
            value={s.pushDetailLevel}
            onValueChange={(v) => {
              if (isPushDetailLevel(v) && v !== s.pushDetailLevel) vm.save({ pushDetailLevel: v })
            }}
            disabled={locked}
            aria-label="How much a push about a patient says"
            className="flex flex-col gap-3"
          >
            {PUSH_DETAIL_LEVELS.map((level) => (
              <label key={level} className="flex cursor-pointer items-start gap-3">
                <RadioGroupItem value={level} id={`push-detail-${level}`} className="mt-0.5" />
                <span>
                  <span className="flex flex-wrap items-baseline gap-2 text-sm font-medium">
                    {PUSH_DETAIL_TEXT[level].label}
                    {level === DEFAULT_PUSH_DETAIL_LEVEL && (
                      <span className="text-xs font-normal text-muted-foreground">Default</span>
                    )}
                  </span>
                  <span className="block text-xs text-muted-foreground">{PUSH_DETAIL_TEXT[level].help}</span>
                </span>
              </label>
            ))}
          </RadioGroup>
          <div className="rounded-md bg-muted px-3 py-2 text-sm" data-push-example>
            <span className="text-muted-foreground">A patient message would show: </span>
            <span className="font-medium">{example.title}</span>
            <span className="text-muted-foreground"> · </span>
            <span>{example.body}</span>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Screenshots on phones</CardTitle>
          <CardDescription>{BLOCK_SCREENSHOTS_TEXT.help}</CardDescription>
        </CardHeader>
        <CardContent>
          <label className="flex items-center gap-3 text-sm">
            <Switch
              checked={s.blockScreenshots}
              onCheckedChange={(on) => vm.save({ blockScreenshots: on })}
              disabled={locked}
              aria-label={BLOCK_SCREENSHOTS_TEXT.label}
            />
            <span>
              {BLOCK_SCREENSHOTS_TEXT.label}
              <span className="ml-2 text-xs text-muted-foreground">On by default</span>
            </span>
          </label>
          <p className="mt-2 text-xs text-muted-foreground">
            Phones pick up a change when the app is opened or comes back to the front.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Deleting patients</CardTitle>
          <CardDescription>{LEADS_DELETE_TEXT.help}</CardDescription>
        </CardHeader>
        <CardContent>
          <label className="flex items-center gap-3 text-sm">
            <Switch
              checked={s.leadsDeletePatients}
              onCheckedChange={(on) => vm.save({ leadsDeletePatients: on })}
              disabled={locked}
              aria-label={LEADS_DELETE_TEXT.label}
            />
            <span>
              {LEADS_DELETE_TEXT.label}
              <span className="ml-2 text-xs text-muted-foreground">Off by default: admins only</span>
            </span>
          </label>
        </CardContent>
      </Card>
    </div>
  )
}

export default PrivacySettingsView
