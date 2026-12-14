// apps/web/components/telegram-patient/container/intake-form/view/form-ui/HeightWeightField.tsx
"use client"
// Optional height and weight with one units switch for the sheet (Q74): metric (cm, kg) or
// US (ft/in, lb). Flipping the switch converts what was typed. Sent as typed, with its unit;
// the patient row keeps it as entered and staff see it in their own units.
import type { UseFormReturn } from "react-hook-form"
import {
    emptyMeasureEntry,
    readMeasureEntry,
    switchEntryUnit,
    entryUnitFor,
    type MeasureEntry,
    type UnitSystem,
} from "@firstline/shared/visits"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { UnitToggle } from "@/components/units/UnitToggle"
import { languageEnumToString, translations } from "../../patient-form-translations"

interface HeightWeightFieldProps {
    form: UseFormReturn<any>
    language: string
}

const UNIT_CHOICES: UnitSystem[] = ["metric", "us"]
const UNIT_LABELS: Record<UnitSystem, string> = { metric: "cm · kg", us: "ft/in · lb" }

export function HeightWeightField({ form, language }: HeightWeightFieldProps) {
    const lang = languageEnumToString(language)
    const t = translations.heightWeight
    const units: UnitSystem = form.watch("intakeUnits") || "metric"
    const height: MeasureEntry = form.watch("heightEntry") || emptyMeasureEntry("height", units)
    const weight: MeasureEntry = form.watch("weightEntry") || emptyMeasureEntry("weight", units)

    const set = (name: "heightEntry" | "weightEntry", entry: MeasureEntry) =>
        form.setValue(name, entry, { shouldValidate: true, shouldDirty: true })

    const switchUnits = (next: UnitSystem) => {
        form.setValue("intakeUnits", next, { shouldDirty: true })
        set("heightEntry", switchEntryUnit(height, entryUnitFor("height", next)))
        set("weightEntry", switchEntryUnit(weight, entryUnitFor("weight", next)))
    }

    const heightBad = !readMeasureEntry(height, "").ok
    const weightBad = !readMeasureEntry(weight, "").ok
    const inputClass = "rounded-md border-border focus:ring-0 focus:border-primary shadow-xl"

    return (
        <div role="group" aria-labelledby="intake-height-weight" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <span id="intake-height-weight" className="text-primary text-sm font-medium">{t.label[lang]}</span>
                <UnitToggle
                    units={UNIT_CHOICES}
                    value={units}
                    label={t.units[lang]}
                    labelFor={(u) => UNIT_LABELS[u as UnitSystem]}
                    onChange={(u) => switchUnits(u as UnitSystem)}
                />
            </div>
            <div className="flex flex-wrap gap-4">
                <div className="flex flex-col gap-1">
                    <Label htmlFor="intake-height" className="text-sm">{t.height[lang]}</Label>
                    {height.unit === "ft_in" ? (
                        <div className="flex items-center gap-2" dir="ltr">
                            <div className="w-16">
                                <Input
                                    id="intake-height"
                                    inputMode="decimal"
                                    aria-label={`${t.height[lang]} (ft)`}
                                    className={inputClass}
                                    value={height.feet ?? ""}
                                    onChange={(e) => set("heightEntry", { ...height, feet: e.target.value })}
                                />
                            </div>
                            <span className="text-sm text-muted-foreground">ft</span>
                            <div className="w-16">
                                <Input
                                    inputMode="decimal"
                                    aria-label={`${t.height[lang]} (in)`}
                                    className={inputClass}
                                    value={height.inches ?? ""}
                                    onChange={(e) => set("heightEntry", { ...height, inches: e.target.value })}
                                />
                            </div>
                            <span className="text-sm text-muted-foreground">in</span>
                        </div>
                    ) : (
                        <div className="flex items-center gap-2" dir="ltr">
                            <div className="w-24">
                                <Input
                                    id="intake-height"
                                    inputMode="decimal"
                                    aria-label={`${t.height[lang]} (cm)`}
                                    className={inputClass}
                                    value={height.value}
                                    onChange={(e) => set("heightEntry", { ...height, value: e.target.value })}
                                />
                            </div>
                            <span className="text-sm text-muted-foreground">cm</span>
                        </div>
                    )}
                    {heightBad && <p role="alert" className="text-xs text-destructive">{t.invalid[lang]}</p>}
                </div>
                <div className="flex flex-col gap-1">
                    <Label htmlFor="intake-weight" className="text-sm">{t.weight[lang]}</Label>
                    <div className="flex items-center gap-2" dir="ltr">
                        <div className="w-24">
                            <Input
                                id="intake-weight"
                                inputMode="decimal"
                                aria-label={`${t.weight[lang]} (${units === "us" ? "lb" : "kg"})`}
                                className={inputClass}
                                value={weight.value}
                                onChange={(e) => set("weightEntry", { ...weight, value: e.target.value })}
                            />
                        </div>
                        <span className="text-sm text-muted-foreground">{units === "us" ? "lb" : "kg"}</span>
                    </div>
                    {weightBad && <p role="alert" className="text-xs text-destructive">{t.invalid[lang]}</p>}
                </div>
            </div>
        </div>
    )
}
