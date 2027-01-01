// apps/web/components/adminDashboard/sections/organization/LanguageSwitches.tsx
"use client"
// Two organization-wide language switches (docs/features/languages):
//   ArabicMonthNamesCard      which Arabic month names dates show (D22, Kyle's Q21)
//   PatientLanguagesCard      each machine-written patient language on or off (D23, Q3, Q4)
// Both save through the organization profile route; the admin reads them back from it.
import { useEffect, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Loader2 } from "lucide-react"
import {
  ARABIC_MONTH_NAME_SETS,
  clinicalDate,
  createI18n,
  stripIsolates,
  type ArabicMonthNames,
} from "@firstline/shared/i18n"
import {
  MACHINE_WRITTEN_PATIENT_LANGUAGES,
  type MachineWrittenPatientLanguage,
} from "@firstline/shared/constants/patientDraftLanguages"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Checkbox } from "@/components/ui/checkbox"
import { useToast } from "@/components/hooks/useToast"
import { useAdminApi } from "./useAdminApi"

interface LanguageSettingsResponse {
  profile: { arabicMonthNames?: ArabicMonthNames; patientLanguagesOff?: string[] }
  arabicOffered?: boolean
}

const QUERY_KEY = ["admin", "org-profile", "languages"]

const MONTH_SET_LABELS: Record<ArabicMonthNames, string> = {
  gulf: "Egypt and the Gulf",
  levant: "Levant and Iraq",
  both: "Both, Levant first",
}

/** "4 مارس 2026" in the given set: drawn by the date helper itself. */
function monthExample(set: ArabicMonthNames): string {
  return stripIsolates(clinicalDate("2026-03-04", "date", createI18n("ar", null, { arabicMonths: set })))
}

function useLanguageSettings() {
  const { call, ready } = useAdminApi()
  const queryClient = useQueryClient()
  const { setToast } = useToast()
  const query = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => call<LanguageSettingsResponse>("/api/admin/GET/org-profile"),
    enabled: ready,
  })
  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      call("/api/admin/POST/org-profile", { method: "POST", body: JSON.stringify(body) }),
    onSuccess: () => {
      setToast({ title: "Saved", description: "Language setting saved.", variant: "success" })
      void queryClient.invalidateQueries({ queryKey: ["admin", "org-profile"] })
    },
    onError: (error: unknown) =>
      setToast({
        title: "Not saved",
        description: error instanceof Error ? error.message : "Could not save the setting.",
        variant: "destructive",
      }),
  })
  return { data: query.data, save }
}

export function ArabicMonthNamesCard() {
  const { data, save } = useLanguageSettings()
  const saved: ArabicMonthNames = data?.profile.arabicMonthNames ?? "gulf"
  const [value, setValue] = useState<ArabicMonthNames>(saved)
  useEffect(() => setValue(saved), [saved])
  if (!data?.arabicOffered) return null
  return (
    <Card>
      <CardHeader>
        <CardTitle>Arabic month names</CardTitle>
        <CardDescription>
          Which month names dates show on Arabic screens, for everyone in the organization. Both
          sets are correct Arabic; which one people read depends on the region.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <RadioGroup
          value={value}
          onValueChange={(v) => {
            if ((ARABIC_MONTH_NAME_SETS as readonly string[]).includes(v)) setValue(v as ArabicMonthNames)
          }}
          aria-label="Arabic month names"
          className="flex flex-col gap-3"
        >
          {ARABIC_MONTH_NAME_SETS.map((set) => (
            <label key={set} className="flex cursor-pointer items-center gap-3 text-sm">
              <RadioGroupItem value={set} id={`arabic-months-${set}`} />
              <span className="flex flex-wrap items-baseline gap-2">
                {MONTH_SET_LABELS[set]}
                <bdi dir="rtl" lang="ar" className="text-muted-foreground">
                  {monthExample(set)}
                </bdi>
                {set === "gulf" && <span className="text-xs text-muted-foreground">Default</span>}
              </span>
            </label>
          ))}
        </RadioGroup>
        <Button
          intent="primary"
          size="md"
          type="button"
          onClick={() => save.mutate({ arabicMonthNames: value })}
          disabled={save.isPending || value === saved}
          className="self-start"
        >
          {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Save month names
        </Button>
      </CardContent>
    </Card>
  )
}

export function PatientLanguagesCard() {
  const { data, save } = useLanguageSettings()
  const savedOff = (data?.profile.patientLanguagesOff ?? []) as MachineWrittenPatientLanguage[]
  const savedKey = savedOff.join(",")
  const [off, setOff] = useState<MachineWrittenPatientLanguage[]>(savedOff)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setOff(savedOff), [savedKey])
  if (!data) return null
  const changed = off.join(",") !== savedKey
  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle>Patient languages written by a machine</CardTitle>
        <CardDescription>
          No person has checked these translations yet. Their patient pages say so in one line.
          A language switched off is shown to patients in English; what is stored for a patient
          does not change.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {MACHINE_WRITTEN_PATIENT_LANGUAGES.map((name) => {
            const on = !off.includes(name)
            return (
              <label key={name} className="flex cursor-pointer items-center gap-2 text-sm">
                <Checkbox
                  checked={on}
                  onCheckedChange={(next) =>
                    setOff((prev) =>
                      next ? prev.filter((n) => n !== name) : [...prev.filter((n) => n !== name), name],
                    )
                  }
                  aria-label={`${name} for patients`}
                />
                {name}
              </label>
            )
          })}
        </div>
        <p className="text-xs text-muted-foreground">
          Read by a person: English and Arabic. German also follows the server setting
          PATIENT_DRAFT_LANGUAGES when it is set.
        </p>
        <Button
          intent="primary"
          size="md"
          type="button"
          onClick={() => save.mutate({ patientLanguagesOff: off })}
          disabled={save.isPending || !changed}
          className="self-start"
        >
          {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Save patient languages
        </Button>
      </CardContent>
    </Card>
  )
}
