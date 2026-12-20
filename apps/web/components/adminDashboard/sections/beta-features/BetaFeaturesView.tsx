// apps/web/components/adminDashboard/sections/beta-features/BetaFeaturesView.tsx
//
// Beta features (anesthesia plan, D21): features that are built but still being tried, each
// with one switch for the whole organization. Everything is off until an admin switches it on.
//
// On a demo the switches are shown and locked: one visitor switching a feature would switch it
// for everyone. A feature the demo has on for all (BETA_FEATURES_ON_IN_DEMO) says so.
"use client"

import { Loader2 } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card"
import { ANESTHESIA_RECORD_FEATURE } from "@firstline/shared/beta-features"
import { useDemo } from "@/components/demo/useDemo"
import { BetaFeatureRow } from "./BetaFeatureRow"
import { useBetaFeaturesViewModel } from "./BetaFeaturesViewModel"
import { AnesthesiaSettingsView } from "./anesthesia/AnesthesiaSettingsView"

export function BetaFeaturesView({ isDialog }: { isDialog?: boolean }) {
  const vm = useBetaFeaturesViewModel()
  const demo = useDemo() !== null

  if (vm.loading) {
    return (
      <div className="flex items-center gap-2 p-6 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading…
      </div>
    )
  }
  if (vm.loadError) return <p className="p-6 text-red-700 dark:text-red-400">{vm.loadError}</p>

  return (
    <div className={`flex flex-col gap-6 ${isDialog ? "" : "max-w-4xl"}`}>
      <Card>
        <CardHeader>
          <CardDescription>
            These features are built but still being tried. Each one is off until you switch it on, and a switch
            changes it for everyone in your organization, on the web and in the phone app. It can take a minute to
            reach other people{"'"}s screens. Switching a feature off hides it and stops new entries; nothing already
            recorded is removed.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {vm.features.length === 0 && (
            <p className="text-sm text-muted-foreground">There are no beta features in this version.</p>
          )}
          {vm.features.map((feature) => (
            <BetaFeatureRow
              key={feature.key}
              feature={feature}
              demo={demo}
              waiting={vm.changingKey === feature.key}
              onChange={(next) => vm.setEnabled(feature.key, next)}
            />
          ))}
        </CardContent>
      </Card>
      {/* What an admin sets for the anesthesia record, only while it is switched on. */}
      {vm.features.some((f) => f.key === ANESTHESIA_RECORD_FEATURE && f.enabled) && <AnesthesiaSettingsView />}
    </div>
  )
}

export default BetaFeaturesView
