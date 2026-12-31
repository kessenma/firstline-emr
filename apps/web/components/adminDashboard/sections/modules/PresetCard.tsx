// apps/web/components/adminDashboard/sections/modules/PresetCard.tsx
//
// "What kind of organization is this?" (docs/features/org-modules/README.md, D3, D18): the three
// presets side by side, each with what it would set beside it (and what it is now, where that
// changes). Choosing one asks once more with the same list, then applies it. A preset only fills
// things in; the lines under the choices say what it never does.
//
// On a demo the choices are shown with their lists and no buttons, with the demo's note.
"use client"

import { useState } from "react"
import {
  MODULE_PRESETS,
  MODULE_PRESET_QUESTION,
  PRESET_NEVER_LINES,
  modulePreset,
  presetEffectLine,
  presetEffects,
  presetLine,
  type ModulePresetKey,
  type ModulesAdminResponse,
  type PresetEffect,
} from "@firstline/shared/modules"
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
import { DemoBlockedSection } from "@/components/adminDashboard/shared/DemoBlockedSection"
import { demoBlockedPart } from "@/lib/demo/adminSections"

function EffectList({ effects, preset }: { effects: PresetEffect[]; preset: ModulePresetKey }) {
  return (
    <ul className="flex flex-col gap-1 text-sm" data-preset-effects={preset}>
      {effects.map((e) => (
        <li
          key={e.what}
          className={e.from === null ? "text-muted-foreground" : "font-medium text-foreground"}
          data-preset-effect-changes={e.from === null ? "no" : "yes"}
        >
          {presetEffectLine(e)}
        </li>
      ))}
    </ul>
  )
}

export function PresetCard({
  data,
  demo,
  applying,
  onApply,
}: {
  data: ModulesAdminResponse
  demo: boolean
  applying: ModulePresetKey | null
  onApply: (preset: ModulePresetKey) => void
}) {
  const [asking, setAsking] = useState<ModulePresetKey | null>(null)
  const off = demo ? demoBlockedPart("modules/preset") : null
  const askingPreset = asking ? modulePreset(asking) : undefined

  return (
    <Card data-modules-preset={data.preset ?? "none"}>
      <CardHeader>
        <CardTitle>{MODULE_PRESET_QUESTION}</CardTitle>
        <CardDescription data-modules-preset-line>{presetLine(data.preset)}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {MODULE_PRESETS.map((p) => {
            const current = data.preset === p.key
            const effects = presetEffects(p.key, data)
            const changes = effects.some((e) => e.from !== null)
            return (
              <div
                key={p.key}
                data-preset={p.key}
                data-preset-current={current ? "yes" : "no"}
                className={`flex flex-col gap-3 rounded-lg border p-4 ${
                  current ? "border-foreground bg-muted" : "border-border bg-card"
                }`}
              >
                <div className="flex flex-col gap-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-foreground">{p.title}</span>
                    {current && (
                      <span className="rounded-full border border-foreground/40 px-2 py-0.5 text-xs font-semibold text-foreground">
                        In use
                      </span>
                    )}
                  </span>
                  <span className="text-sm text-muted-foreground">{p.description}</span>
                </div>
                <div className="flex flex-col gap-1">
                  <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {changes ? "What it changes" : "What it sets"}
                  </span>
                  <EffectList effects={effects} preset={p.key} />
                </div>
                {!off && (
                  <div className="mt-auto">
                    <Button
                      type="button"
                      intent="outline"
                      size="sm"
                      disabled={applying !== null}
                      loading={applying === p.key}
                      onClick={() => setAsking(p.key)}
                    >
                      {current ? `Apply ${p.title} again` : `Choose ${p.title}`}
                    </Button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-muted-foreground" data-preset-never>
          {PRESET_NEVER_LINES.map((line) => (
            <li key={line}>{line}</li>
          ))}
          <li>After a preset, any switch below can still be changed on its own.</li>
        </ul>
        {off && <DemoBlockedSection section={off} />}
      </CardContent>

      <Dialog open={asking !== null} onOpenChange={(open) => !open && setAsking(null)}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>{askingPreset ? `Apply ${askingPreset.title}?` : "Apply the preset?"}</DialogTitle>
            <DialogDescription>
              It changes what everyone in your organization sees, on the web and in the phone app.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3 py-2">
            {asking && <EffectList effects={presetEffects(asking, data)} preset={asking} />}
            <p className="text-sm text-muted-foreground">{PRESET_NEVER_LINES[0]}</p>
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" intent="secondary" onClick={() => setAsking(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              intent="primary"
              data-preset-confirm={asking ?? undefined}
              onClick={() => {
                if (asking) onApply(asking)
                setAsking(null)
              }}
            >
              {askingPreset ? `Apply ${askingPreset.title}` : "Apply"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}
