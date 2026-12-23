// apps/web/components/adminDashboard/sections/missions/portal/PortalSettingFields.tsx
//
// Pieces both portal cards use (the mission card here, the organization's defaults card under
// sections/organization/portal/): the three modes and the two session lengths with their range.
"use client"

import type React from "react"
import { BellRing, MessageCircle, Users } from "lucide-react"
import type { PortalMode } from "@firstline/shared/patient-portal"
import { RadioCard } from "@/components/ui/radio-card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { MODE_OPTIONS, boundRangeText } from "@/lib/portal/settingsRules"

const MODE_ICONS: Record<PortalMode, React.ElementType> = {
  telegram: MessageCircle,
  portal: BellRing,
  chooser: Users,
}

export function PortalModePicker({
  value,
  onChange,
  label,
  disabled,
}: {
  value: PortalMode
  onChange: (mode: PortalMode) => void
  label: string
  disabled?: boolean
}) {
  return (
    <RadioCard.Root
      value={value}
      onValueChange={(v) => onChange(v as PortalMode)}
      aria-label={label}
      disabled={disabled}
      className="grid gap-3 md:grid-cols-3"
    >
      {MODE_OPTIONS.map((o) => {
        const Icon = MODE_ICONS[o.value]
        return (
          <RadioCard.Item key={o.value} value={o.value} className="flex flex-col items-start justify-start p-4 pe-9">
            <Icon className="mb-2 h-5 w-5" aria-hidden />
            <span className="block text-sm font-semibold">{o.title}</span>
            <span className="mt-1 block text-xs opacity-80">{o.text}</span>
          </RadioCard.Item>
        )
      })}
    </RadioCard.Root>
  )
}

export function SessionLengthFields({
  idPrefix,
  idleMinutes,
  maxHours,
  onChange,
  errors,
  disabled,
}: {
  idPrefix: string
  idleMinutes: string
  maxHours: string
  onChange: (patch: { idleMinutes?: string; maxHours?: string }) => void
  errors?: Record<string, string>
  disabled?: boolean
}) {
  const field = (
    key: "idleMinutes" | "maxHours",
    label: string,
    hint: string,
    value: string,
    unit: string,
  ) => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={`${idPrefix}-${key}`}>{label}</Label>
      <div className="flex items-center gap-2">
        <div className="w-24">
          <Input
            id={`${idPrefix}-${key}`}
            type="number"
            inputMode="numeric"
            value={value}
            disabled={disabled}
            onChange={(e) => onChange({ [key]: e.target.value })}
            aria-invalid={Boolean(errors?.[key])}
          />
        </div>
        <span className="text-sm text-muted-foreground">{unit}</span>
      </div>
      {errors?.[key] ? (
        <p className="text-xs text-red-700 dark:text-red-400">{errors[key]}</p>
      ) : (
        <p className="text-xs text-muted-foreground">{hint}</p>
      )}
    </div>
  )
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {field(
        "idleMinutes",
        "Signed out after no use",
        `Allowed: ${boundRangeText("idleMin")}.`,
        idleMinutes,
        "minutes",
      )}
      {field(
        "maxHours",
        "Signed out after at most",
        `Allowed: ${boundRangeText("maxHours")}. Counts even while the portal is in use.`,
        maxHours,
        "hours",
      )}
    </div>
  )
}
