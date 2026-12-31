// apps/web/components/adminDashboard/sections/modules/ModulesView.tsx
//
// Admin → Modules (docs/features/org-modules/README.md, Phase 1, D2, D18): what kind of
// organization this is (the preset, with what each one changes beside it), then one row per
// module with its switch and who switched it last. Built from the Beta features section's parts
// and layout (Card, rows, Switch), greyscale.
//
// Switching a module off hides its screens, menus, notices and reminders for everyone; nothing
// recorded is removed, and switching it back on brings everything back. On a demo the switches
// are shown and locked and the preset choice is shown without its buttons.
"use client"

import { Loader2 } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { useDemo } from "@/components/demo/useDemo"
import { sections } from "../../sectionRegistry"
import { useAdminSectionNav } from "../../context/AdminSectionNavContext"
import { ModuleRow } from "./ModuleRow"
import { SpecialtyFieldsCard } from "./SpecialtyFieldsCard"
import { PresetCard } from "./PresetCard"
import { useModulesViewModel } from "./ModulesViewModel"

const INTRO_WHAT = "Parts of Firstline your organization switches on or off as a whole."
const INTRO_SWITCHING =
  "A switch changes it for everyone, on the web and in the phone app; it can take a minute to reach other people's screens. Switching a module off hides its screens, menus, notices and reminders. Nothing already recorded is removed, and switching it back on brings everything back."

/** The line above the switches. On a demo the sentences about switching are left out. */
export function modulesIntro(demo: boolean): string {
  return demo ? INTRO_WHAT : `${INTRO_WHAT} ${INTRO_SWITCHING}`
}

export function ModulesView({ isDialog }: { isDialog?: boolean }) {
  const vm = useModulesViewModel()
  const demo = useDemo() !== null
  const nav = useAdminSectionNav()

  if (vm.loading) {
    return (
      <div className="flex items-center gap-2 p-6 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading…
      </div>
    )
  }
  if (vm.loadError || !vm.data) {
    return <p className="p-6 text-red-700 dark:text-red-400">{vm.loadError ?? "Could not load the modules."}</p>
  }

  const openBeta = () => {
    const beta = sections.find((s) => s.id === "beta-features")
    if (beta && nav) nav.selectSection(beta)
  }

  return (
    <div className={`flex flex-col gap-6 ${isDialog ? "" : "max-w-5xl"}`} data-modules-section>
      <PresetCard data={vm.data} demo={demo} applying={vm.applyingPreset} onApply={vm.applyPreset} />
      <Card>
        <CardHeader>
          <CardTitle>Modules</CardTitle>
          <CardDescription data-modules-intro>{modulesIntro(demo)}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {vm.data.modules.map((m) => (
            <ModuleRow
              key={m.key}
              module={m}
              demo={demo}
              waiting={vm.changingKey === m.key}
              onChange={(next) => vm.setEnabled(m.key, next)}
              onOpenBeta={nav ? openBeta : undefined}
            />
          ))}
        </CardContent>
      </Card>
      <SpecialtyFieldsCard
        fields={vm.data.specialtyFields}
        demo={demo}
        changing={vm.changingField}
        onChange={vm.setFieldInUse}
      />
    </div>
  )
}

export default ModulesView
