// apps/web/components/patient-portal/me/DetailsDialog.tsx
//
// Me → "Change my details" (Phase 9): phone (a country code of the staff form's list and the
// number), email, city, country (the staff form's list, in the patient's language) and work.
// Name and date of birth are not here: Me shows "Ask the care team to change this" next to
// them. Only fields that changed are sent (PATCH /api/portal/me); the browser checks them with
// the server's own rules first (lib/portal/edits.ts), and the server's refusal, in the
// patient's language, shows under the field it is about.
"use client"

import { useId, useState } from "react"
import { Loader2 } from "lucide-react"
import type { PatientLanguage } from "@firstline/shared/org"
import { PORTAL_ROUTES, type PortalMe } from "@firstline/shared/patient-portal"
import {
  PHONE_COUNTRY_CODES,
  countryChoices,
  parseDetailsUpdate,
  phoneFormStart,
  problemTexts,
} from "@/lib/portal/edits"
import { buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { PortalDialog } from "../PortalDialog"
import { usePortal } from "../PortalAppShell"
import { sendEdit } from "../health/sendEdit"

const FIELD = "h-12 w-full rounded-md border border-input bg-background px-3 text-base shadow-xs focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"

function FieldError({ id, text }: { id: string; text?: string }) {
  if (!text) return null
  return (
    <p id={id} className="text-sm text-red-700 dark:text-red-400">
      {text}
    </p>
  )
}

export function DetailsDialog({
  details,
  language,
  onClose,
  onSaved,
}: {
  details: PortalMe["details"]
  language: PatientLanguage
  onClose: () => void
  onSaved: (me: PortalMe) => void
}) {
  const { t } = usePortal()
  const ids = useId()
  const start = phoneFormStart(details.phone)
  const initial = {
    phone: details.phone ? `${start.code} ${start.number}` : "",
    email: details.email ?? "",
    city: details.city ?? "",
    country: details.country ?? "",
    occupation: details.occupation ?? "",
  }
  const [code, setCode] = useState(start.code)
  const [number, setNumber] = useState(start.number)
  const [email, setEmail] = useState(initial.email)
  const [city, setCity] = useState(initial.city)
  const [country, setCountry] = useState(initial.country)
  const [occupation, setOccupation] = useState(initial.occupation)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [failed, setFailed] = useState(false)
  const countries = countryChoices(language)
  // A stored country that isn't on the list stays choosable as it is.
  const countryOptions = country && !countries.some((c) => c.value === country) ? [{ value: country, label: country }, ...countries] : countries

  async function save() {
    const phone = number.trim() ? `${code} ${number.trim()}` : ""
    const now = { phone, email, city, country, occupation }
    const body: Record<string, string> = {}
    for (const key of Object.keys(now) as (keyof typeof now)[]) {
      if (now[key].trim() !== initial[key].trim()) body[key] = now[key]
    }
    if (Object.keys(body).length === 0) return onClose()
    const checked = parseDetailsUpdate(body)
    if (!checked.ok) return setErrors(problemTexts("me", checked.problems, language))
    setErrors({})
    setBusy(true)
    setFailed(false)
    try {
      const answer = await sendEdit<PortalMe>(PORTAL_ROUTES.api.me, "PATCH", body, language)
      if (answer.status === "ok") onSaved(answer.data)
      else if (answer.status === "refused" && Object.keys(answer.fields).length > 0) setErrors(answer.fields)
      else setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  const label = (key: string, text: string) => (
    <label htmlFor={`${ids}-${key}`} className="text-sm font-medium">
      {text}
    </label>
  )
  const described = (key: string) => (errors[key] ? { "aria-invalid": true, "aria-describedby": `${ids}-${key}-error` } : {})

  return (
    <PortalDialog
      open
      onOpenChange={(open) => !open && !busy && onClose()}
      language={language}
      title={t("me", "editDetails")}
      description={t("me", "editDetailsIntro")}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
        data-portal-details-form=""
      >
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-sm font-medium">{t("me", "phone")}</legend>
          {/* Phone numbers read left to right in every language. */}
          <div className="flex gap-2" dir="ltr">
            <div className="w-28 shrink-0">
              <select
                aria-label={t("me", "phoneCode")}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className={FIELD}
                data-portal-field="phoneCode"
              >
                {PHONE_COUNTRY_CODES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="min-w-0 grow">
              <Input
                id={`${ids}-phone`}
                aria-label={t("me", "phoneNumber")}
                type="tel"
                inputMode="tel"
                value={number}
                onChange={(e) => setNumber(e.target.value)}
                className="h-12 text-base"
                autoComplete="tel-national"
                data-portal-field="phone"
                {...described("phone")}
              />
            </div>
          </div>
          <FieldError id={`${ids}-phone-error`} text={errors.phone} />
        </fieldset>
        <div className="flex flex-col gap-1.5">
          {label("email", t("me", "email"))}
          <Input
            id={`${ids}-email`}
            type="email"
            dir="ltr"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="h-12 text-base"
            autoComplete="email"
            data-portal-field="email"
            {...described("email")}
          />
          <FieldError id={`${ids}-email-error`} text={errors.email} />
        </div>
        <div className="flex flex-col gap-1.5">
          {label("city", t("me", "city"))}
          <Input
            id={`${ids}-city`}
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="h-12 text-base"
            autoComplete="address-level2"
            data-portal-field="city"
            {...described("city")}
          />
          <FieldError id={`${ids}-city-error`} text={errors.city} />
        </div>
        <div className="flex flex-col gap-1.5">
          {label("country", t("me", "country"))}
          <select
            id={`${ids}-country`}
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            className={FIELD}
            data-portal-field="country"
            {...described("country")}
          >
            <option value="">{t("me", "chooseCountry")}</option>
            {countryOptions.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
          <FieldError id={`${ids}-country-error`} text={errors.country} />
        </div>
        <div className="flex flex-col gap-1.5">
          {label("occupation", t("me", "occupation"))}
          <Input
            id={`${ids}-occupation`}
            value={occupation}
            onChange={(e) => setOccupation(e.target.value)}
            className="h-12 text-base"
            autoComplete="organization-title"
            data-portal-field="occupation"
            {...described("occupation")}
          />
          <FieldError id={`${ids}-occupation-error`} text={errors.occupation} />
        </div>
        {(failed || errors.body) && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">
            {errors.body ?? t("signIn", "errorGeneric")}
          </p>
        )}
        <button type="submit" disabled={busy} className={cn(buttonVariants({ size: "lg" }), "h-12 w-full text-base")} data-portal-details-save="">
          {busy && <Loader2 className="me-2 h-5 w-5 animate-spin" />}
          {t("me", "save")}
        </button>
        <button type="button" onClick={onClose} disabled={busy} className={cn(buttonVariants({ variant: "ghost" }), "h-11 w-full")}>
          {t("chat", "cancel")}
        </button>
      </form>
    </PortalDialog>
  )
}
