// apps/web/components/patient-portal/health/ItemDialog.tsx
//
// My health → add or change one allergy or medicine (Phase 9). One dialog for both:
//   - add: the name, and the reaction (allergy) or the dose (medicine), both optional
//   - change: the same fields, plus "I stopped taking this" (a medicine: it leaves the list) or
//     "I'm not allergic to this any more" (an allergy: a message to the care team, the allergy
//     stays; R2-Q1), each behind a short confirmation in plain words.
// The browser checks the fields with the server's own rules (lib/portal/edits.ts) first; the
// server's refusal, in the patient's language, shows under the field it is about.
"use client"

import { useId, useState } from "react"
import { Loader2 } from "lucide-react"
import type { PatientLanguage } from "@firstline/shared/org"
import { PORTAL_ROUTES, type PortalListItem } from "@firstline/shared/patient-portal"
import { parseItemUpdate, parseNewItem, problemTexts, type EditableKind } from "@/lib/portal/edits"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { PortalDialog } from "../PortalDialog"
import { usePortal } from "../PortalAppShell"
import { sendEdit } from "./sendEdit"

export const HEALTH_ITEMS_URL = `${PORTAL_ROUTES.api.health}/items`

export type ItemDialogMode = { kind: "add"; itemKind: EditableKind } | { kind: "edit"; item: PortalListItem }

export type ItemDone = "saved" | "sent"

function FieldError({ id, text }: { id: string; text?: string }) {
  if (!text) return null
  return (
    <p id={id} className="text-sm text-red-700 dark:text-red-400">
      {text}
    </p>
  )
}

export function ItemDialog({
  mode,
  language,
  onClose,
  onDone,
}: {
  mode: ItemDialogMode
  language: PatientLanguage
  onClose: () => void
  onDone: (done: ItemDone) => void
}) {
  const { t } = usePortal()
  const ids = useId()
  const itemKind: EditableKind = mode.kind === "add" ? mode.itemKind : (mode.item.kind as EditableKind)
  const allergy = itemKind === "allergy"
  const [text, setText] = useState(mode.kind === "edit" ? mode.item.text : "")
  const [extra, setExtra] = useState(mode.kind === "edit" ? ((allergy ? mode.item.reaction : mode.item.doseText) ?? "") : "")
  const [view, setView] = useState<"form" | "confirm">("form")
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [failed, setFailed] = useState(false)
  const extraField = allergy ? "reaction" : "doseText"

  const title =
    view === "confirm"
      ? t("health", allergy ? "removeAllergy" : "stopMedicine")
      : mode.kind === "add"
        ? t("health", allergy ? "addAllergy" : "addMedicine")
        : t("health", allergy ? "editAllergy" : "editMedicine")

  async function submit(body: Record<string, unknown>, url: string, method: "POST" | "PATCH") {
    setBusy(true)
    setFailed(false)
    try {
      const answer = await sendEdit<{ item: PortalListItem }>(url, method, body, language)
      if (answer.status === "ok") onDone("saved")
      else if (answer.status === "accepted") onDone("sent")
      else if (answer.status === "refused" && Object.keys(answer.fields).length > 0) {
        setErrors(answer.fields)
        setView("form")
      } else setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  function save() {
    if (mode.kind === "add") {
      const body = { kind: itemKind, text, [extraField]: extra }
      const checked = parseNewItem(body)
      if (!checked.ok) return setErrors(problemTexts("health", checked.problems, language))
      setErrors({})
      return submit(body, HEALTH_ITEMS_URL, "POST")
    }
    const body: Record<string, string> = {}
    if (text.trim() !== mode.item.text) body.text = text
    if (extra.trim() !== ((allergy ? mode.item.reaction : mode.item.doseText) ?? "")) body[extraField] = extra
    // Nothing changed: nothing to send.
    if (Object.keys(body).length === 0) return onClose()
    const checked = parseItemUpdate(body)
    if (!checked.ok) return setErrors(problemTexts("health", checked.problems, language))
    setErrors({})
    return submit(body, `${HEALTH_ITEMS_URL}/${encodeURIComponent(mode.item.id)}`, "PATCH")
  }

  const endItem = () =>
    mode.kind === "edit" &&
    submit({ status: "inactive" }, `${HEALTH_ITEMS_URL}/${encodeURIComponent(mode.item.id)}`, "PATCH")

  const inputClass =
    "h-12 w-full rounded-md border border-input bg-background px-3 text-base shadow-xs focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"

  return (
    <PortalDialog
      open
      onOpenChange={(open) => !open && !busy && onClose()}
      language={language}
      title={title}
      description={
        view === "confirm" && mode.kind === "edit"
          ? // The item's name is isolated so an English name reads right inside a right-to-left text.
            t("health", allergy ? "removeAllergyConfirm" : "stopMedicineConfirm", { item: `\u2068${mode.item.text}\u2069` })
          : undefined
      }
    >
      {view === "form" ? (
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
          data-portal-item-form={mode.kind}
        >
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${ids}-text`} className="text-sm font-medium">
              {t("health", allergy ? "allergyNameLabel" : "medicineNameLabel")}
            </label>
            <input
              id={`${ids}-text`}
              value={text}
              onChange={(e) => setText(e.target.value)}
              className={inputClass}
              autoComplete="off"
              aria-invalid={!!errors.text}
              aria-describedby={errors.text ? `${ids}-text-error` : undefined}
              data-portal-field="text"
            />
            <FieldError id={`${ids}-text-error`} text={errors.text} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${ids}-extra`} className="text-sm font-medium">
              {t("health", allergy ? "reactionLabel" : "doseLabel")}
            </label>
            <input
              id={`${ids}-extra`}
              value={extra}
              onChange={(e) => setExtra(e.target.value)}
              className={inputClass}
              autoComplete="off"
              aria-invalid={!!errors[extraField]}
              aria-describedby={errors[extraField] ? `${ids}-extra-error` : undefined}
              data-portal-field={extraField}
            />
            <FieldError id={`${ids}-extra-error`} text={errors[extraField]} />
          </div>
          {(errors.body || errors.kind || errors.status) && (
            <p role="alert" className="text-sm text-red-700 dark:text-red-400">
              {errors.body ?? errors.kind ?? errors.status}
            </p>
          )}
          {failed && (
            <p role="alert" className="text-sm text-red-700 dark:text-red-400">
              {t("signIn", "errorGeneric")}
            </p>
          )}
          <button type="submit" disabled={busy} className={cn(buttonVariants({ size: "lg" }), "h-12 w-full text-base")} data-portal-item-save="">
            {busy && <Loader2 className="me-2 h-5 w-5 animate-spin" />}
            {t("health", "save")}
          </button>
          {mode.kind === "edit" && (
            <button
              type="button"
              onClick={() => setView("confirm")}
              disabled={busy}
              className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-auto min-h-12 w-full whitespace-normal py-2 text-base")}
              data-portal-item-end={allergy ? "remove-request" : "stop"}
            >
              {t("health", allergy ? "removeAllergy" : "stopMedicine")}
            </button>
          )}
          <button type="button" onClick={onClose} disabled={busy} className={cn(buttonVariants({ variant: "ghost" }), "h-11 w-full")}>
            {t("chat", "cancel")}
          </button>
        </form>
      ) : (
        <div className="flex flex-col gap-3">
          {failed && (
            <p role="alert" className="text-sm text-red-700 dark:text-red-400">
              {t("signIn", "errorGeneric")}
            </p>
          )}
          <button
            type="button"
            onClick={() => void endItem()}
            disabled={busy}
            className={cn(buttonVariants({ size: "lg" }), "h-auto min-h-12 w-full whitespace-normal py-2 text-base")}
            data-portal-item-confirm={allergy ? "remove-request" : "stop"}
          >
            {busy && <Loader2 className="me-2 h-5 w-5 animate-spin" />}
            {allergy ? t("health", "sendToCareTeam") : t("health", "stopMedicine")}
          </button>
          <button
            type="button"
            onClick={() => setView("form")}
            disabled={busy}
            className={cn(buttonVariants({ variant: "ghost" }), "h-11 w-full")}
          >
            {t("chat", "cancel")}
          </button>
        </div>
      )}
    </PortalDialog>
  )
}
