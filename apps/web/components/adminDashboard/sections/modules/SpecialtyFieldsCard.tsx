// apps/web/components/adminDashboard/sections/modules/SpecialtyFieldsCard.tsx
//
// "Specialty fields in use" under the modules (docs/features/org-modules/README.md, Phase 4, D7):
// which specialty fields the pickers offer (Orthopedics, Anesthesia, Mental health, Medicine),
// each with its names and a switch. A preset sets these too; this card changes one at a time.
// Switching a field off keeps the names people and patients already hold. The specialties
// plan's admin section (T2) takes this card's place later.
//
// Same rows and greyscale look as ModuleRow. On a demo the switches are shown and locked.
"use client"

import { Loader2 } from "lucide-react"
import { BETA_BADGE_LABEL } from "@firstline/shared/beta-features"
import { SPECIALTY_FIELDS_CARD, specialtyFieldNamesLine, type ModulesSpecialtyField } from "@firstline/shared/modules"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Switch } from "@/components/ui/switch"
import { DEMO_SECTION_NOTE } from "@/lib/demo/adminSections"

export function SpecialtyFieldsCard({
  fields,
  demo,
  changing,
  onChange,
}: {
  fields: ModulesSpecialtyField[]
  /** True on a demo server: the switches are shown and can't be moved. */
  demo: boolean
  /** The field being changed right now, so only its switch waits. */
  changing: string | null
  onChange: (field: string, inUse: boolean) => void
}) {
  return (
    <Card data-specialty-fields>
      <CardHeader>
        <CardTitle>{SPECIALTY_FIELDS_CARD.title}</CardTitle>
        <CardDescription>{SPECIALTY_FIELDS_CARD.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {fields.map((f) => {
          const waiting = changing === f.key
          return (
            <div
              key={f.key}
              className="flex items-start justify-between gap-4 rounded-lg border border-border p-4"
              data-specialty-field={f.key}
              data-specialty-field-in-use={f.inUse ? "yes" : "no"}
            >
              <div className="flex min-w-0 flex-col gap-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-foreground">{f.name}</span>
                  {f.beta && (
                    <span
                      data-beta-badge
                      className="inline-flex shrink-0 items-center rounded-full border border-foreground/40 bg-muted px-2 py-0.5 text-xs font-semibold text-foreground"
                    >
                      {BETA_BADGE_LABEL}
                    </span>
                  )}
                </span>
                <span className="text-sm text-muted-foreground" data-specialty-field-names>
                  {specialtyFieldNamesLine(f)}
                </span>
                {demo && <span className="text-xs font-medium text-foreground">{DEMO_SECTION_NOTE}</span>}
              </div>
              <div className="flex shrink-0 items-center gap-2 pt-1">
                {waiting && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="Changing" />}
                <span className="text-xs text-muted-foreground">{f.inUse ? "In use" : "Not in use"}</span>
                <Switch
                  checked={f.inUse}
                  disabled={waiting || demo}
                  aria-label={`${f.name}: ${f.inUse ? "in use" : "not in use"}`}
                  onCheckedChange={(next) => onChange(f.key, next)}
                />
              </div>
            </div>
          )
        })}
      </CardContent>
    </Card>
  )
}
