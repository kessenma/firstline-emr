// apps/web/components/adminDashboard/sections/beta-features/BetaFeatureRow.tsx
//
// One beta feature in the admin list: its name with the small Beta badge beside it, what it is,
// who switched it last, and the switch. On a demo the switch is shown and locked: one visitor
// switching a feature would switch it for everyone, and a feature the demo has on for all
// (BETA_FEATURES_ON_IN_DEMO) says so.
//
// Kept apart from the view and its view model so it can be drawn with made-up values.
"use client"

import { Loader2 } from "lucide-react"
import { Switch } from "@/components/ui/switch"
import {
  ALWAYS_ON_IN_DEMO_NOTE,
  betaBadgeLabelFor,
  betaNoteFor,
  isAlwaysOnInDemo,
  type BetaFeatureState,
} from "@firstline/shared/beta-features"
import { BetaBadge } from "@/components/patient-chart/anesthesia/BetaBadge"
import { DEMO_SECTION_NOTE } from "@/lib/demo/adminSections"

const INTRO_WHAT = "These features are built but still being tried."
const INTRO_SWITCHING =
  "Each one is off until you switch it on, and a switch changes it for everyone in your organization, on the web and in the phone app. It can take a minute to reach other people's screens. Switching a feature off hides it and stops new entries; nothing already recorded is removed."

/**
 * The lines above the list. On a demo the switches are locked, so the sentences about
 * switching ("Each one is off until you switch it on", and the rest) are left out.
 */
export function betaFeaturesIntro(demo: boolean): string {
  return demo ? INTRO_WHAT : `${INTRO_WHAT} ${INTRO_SWITCHING}`
}

/** "Switched on by Amira Haddad on 19 Dec 2026, 14:05", or null while it was never switched. */
export function lastChangeLine(feature: BetaFeatureState): string | null {
  if (!feature.changedAt) return null
  const when = new Date(feature.changedAt)
  if (Number.isNaN(when.getTime())) return null
  const date = when.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })
  const time = when.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
  const who = feature.changedByName ? ` by ${feature.changedByName}` : ""
  return `Switched ${feature.enabled ? "on" : "off"}${who} on ${date}, ${time}`
}

/** The line under a feature on a demo: why its switch can't be moved. */
export function demoSwitchLine(feature: Pick<BetaFeatureState, "key" | "enabled">): string {
  return feature.enabled && isAlwaysOnInDemo(feature.key) ? ALWAYS_ON_IN_DEMO_NOTE : DEMO_SECTION_NOTE
}

export function BetaFeatureRow({
  feature,
  demo,
  waiting,
  onChange,
}: {
  feature: BetaFeatureState
  /** True on a demo server: the switch is shown and can't be moved. */
  demo: boolean
  waiting: boolean
  onChange: (enabled: boolean) => void
}) {
  const changed = lastChangeLine(feature)
  return (
    <div
      className="flex items-start justify-between gap-4 rounded-lg border border-border p-4"
      data-beta-feature={feature.key}
      data-beta-feature-locked={demo ? "yes" : undefined}
    >
      <div className="flex flex-col gap-1">
        {/* The same small badge the phone shows beside the feature's name. */}
        <span className="flex flex-wrap items-center gap-2" data-beta-feature-name>
          <span className="text-sm font-medium text-foreground">{feature.title}</span>
          <BetaBadge note={betaNoteFor(feature.key)} label={betaBadgeLabelFor(feature.key)} />
        </span>
        <span className="text-sm text-muted-foreground">{feature.description}</span>
        {demo ? (
          <span className="text-xs font-medium text-foreground" data-beta-feature-demo-line>
            {demoSwitchLine(feature)}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">{changed ?? "Never switched on."}</span>
        )}
      </div>
      <div className="flex items-center gap-2 pt-1">
        {waiting && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
        <span className="text-xs text-muted-foreground">{feature.enabled ? "On" : "Off"}</span>
        <Switch
          checked={feature.enabled}
          disabled={waiting || demo}
          aria-label={`${feature.title}: ${feature.enabled ? "on" : "off"}`}
          onCheckedChange={onChange}
        />
      </div>
    </div>
  )
}
