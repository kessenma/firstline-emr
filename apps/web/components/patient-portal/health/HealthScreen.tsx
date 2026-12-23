// apps/web/components/patient-portal/health/HealthScreen.tsx
//
// /portal/health, My health: the patient's active allergies (including "no known allergies"),
// current medicines and health problems, as the care team keeps them (Phase 7). Items the
// patient added show "Added by you". Inactive and removed items, surgeries, family history and
// every note stay out (lib/portal/documentsRules.ts).
//
// Phase 9: the patient adds an allergy or a medicine and changes one (name, reaction, dose),
// stops a medicine, or asks the care team to remove an allergy (ItemDialog). Every change is
// written as the patient and shows "From patient" in the staff chart. Problems and "no known
// allergies" stay read only.
"use client"

import type React from "react"
import { useState } from "react"
import { AlertTriangle, CheckCircle2, HeartPulse, Pencil, Pill, Plus } from "lucide-react"
import type { PatientLanguage } from "@firstline/shared/org"
import {
  PORTAL_ROUTES,
  fillText,
  portalText,
  type PortalHealthAnswer,
  type PortalListItem,
  type PortalTextKey,
} from "@firstline/shared/patient-portal"
import type { EditableKind } from "@/lib/portal/edits"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { FailedState, LoadingState, SectionHeading } from "../documents/parts"
import { usePortalJson } from "../documents/usePortalJson"
import { ItemDialog, type ItemDialogMode, type ItemDone } from "./ItemDialog"

type T = (key: PortalTextKey<"health">, values?: Record<string, string | number>) => string

/**
 * Whether the patient may change this item: an allergy or a medicine, but not the "no known
 * allergies" row (the server words that row in the patient's language, as `noKnownAllergies`).
 */
function changeable(item: PortalListItem, t: T): boolean {
  if (item.kind === "medication") return true
  return item.kind === "allergy" && item.text !== t("noKnownAllergies")
}

function ItemRow({ item, t, onChange }: { item: PortalListItem; t: T; onChange?: () => void }) {
  const detail = item.kind === "allergy" && item.reaction ? t("reactionLine", { reaction: item.reaction }) : item.doseText
  return (
    <li className="flex items-start gap-3 px-4 py-3" data-portal-item={item.id}>
      <div className="min-w-0 grow">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-base font-medium">
            <bdi>{item.text}</bdi>
          </p>
          {item.fromPatient && (
            <span className="inline-flex items-center rounded-full bg-sky-500/15 px-2.5 py-0.5 text-xs font-semibold text-sky-800 dark:text-sky-300">
              {t("addedByYou")}
            </span>
          )}
        </div>
        {detail && (
          <p className="text-sm text-muted-foreground">
            <bdi>{detail}</bdi>
          </p>
        )}
      </div>
      {onChange && (
        <button
          type="button"
          onClick={onChange}
          className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-10 shrink-0 gap-1.5")}
          data-portal-item-change={item.id}
        >
          <Pencil className="h-4 w-4" aria-hidden />
          {t("change")}
        </button>
      )}
    </li>
  )
}

function HealthList({
  id,
  icon: Icon,
  iconClass,
  heading,
  empty,
  items,
  t,
  onChange,
  footer,
}: {
  id: string
  icon: React.ElementType
  iconClass: string
  heading: string
  empty: string
  items: PortalListItem[]
  t: T
  onChange?: (item: PortalListItem) => void
  footer?: React.ReactNode
}) {
  return (
    <section aria-labelledby={id}>
      <SectionHeading id={id}>
        <span className="inline-flex items-center gap-2">
          <Icon className={cn("h-4 w-4", iconClass)} aria-hidden />
          {heading}
        </span>
      </SectionHeading>
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        {items.length === 0 ? (
          <p className="px-4 py-3 text-muted-foreground">{empty}</p>
        ) : (
          <ul className="divide-y divide-border">
            {items.map((item) => (
              <ItemRow
                key={item.id}
                item={item}
                t={t}
                onChange={onChange && changeable(item, t) ? () => onChange(item) : undefined}
              />
            ))}
          </ul>
        )}
      </div>
      {footer}
    </section>
  )
}

function AddButton({ label, onClick, kind }: { label: string; onClick: () => void; kind: EditableKind }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(buttonVariants({ variant: "outline" }), "mt-2 h-11 w-full gap-1.5 text-base")}
      data-portal-add={kind}
    >
      <Plus className="h-5 w-5" aria-hidden />
      {label}
    </button>
  )
}

export function HealthScreen({ language }: { language: PatientLanguage }) {
  const t: T = (key, values = {}) => fillText(portalText("health", key, language), values)
  const { state, retry } = usePortalJson<PortalHealthAnswer>(PORTAL_ROUTES.api.health, language)
  const [dialog, setDialog] = useState<ItemDialogMode | null>(null)
  const [done, setDone] = useState<ItemDone | null>(null)

  const open = (mode: ItemDialogMode) => {
    setDone(null)
    setDialog(mode)
  }
  const finished = (result: ItemDone) => {
    setDialog(null)
    setDone(result)
    retry()
  }

  return (
    <div className="flex grow flex-col gap-6 px-4 py-6" data-portal-screen="health">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-muted-foreground">{t("intro")}</p>
      </div>
      {done && (
        <p
          role="status"
          className="flex items-start gap-2 rounded-xl border border-emerald-600/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-900 dark:text-emerald-200"
          data-portal-edit-done={done}
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>{done === "sent" ? t("removalSent") : t("savedNote")}</span>
        </p>
      )}
      {state.status === "loading" && <LoadingState language={language} />}
      {(state.status === "failed" || state.status === "not_found") && <FailedState language={language} onRetry={retry} />}
      {state.status === "ok" && (
        <>
          <HealthList
            id="pp-allergies"
            icon={AlertTriangle}
            iconClass="text-amber-600 dark:text-amber-400"
            heading={t("allergiesHeading")}
            empty={t("allergiesEmpty")}
            items={state.data.allergies}
            t={t}
            onChange={(item) => open({ kind: "edit", item })}
            footer={<AddButton kind="allergy" label={t("addAllergy")} onClick={() => open({ kind: "add", itemKind: "allergy" })} />}
          />
          <HealthList
            id="pp-medicines"
            icon={Pill}
            iconClass="text-emerald-600 dark:text-emerald-400"
            heading={t("medicinesHeading")}
            empty={t("medicinesEmpty")}
            items={state.data.medications}
            t={t}
            onChange={(item) => open({ kind: "edit", item })}
            footer={<AddButton kind="medication" label={t("addMedicine")} onClick={() => open({ kind: "add", itemKind: "medication" })} />}
          />
          <HealthList
            id="pp-problems"
            icon={HeartPulse}
            iconClass="text-violet-600 dark:text-violet-400"
            heading={t("problemsHeading")}
            empty={t("problemsEmpty")}
            items={state.data.problems}
            t={t}
            footer={<p className="mt-2 text-sm text-muted-foreground">{t("problemsReadOnly")}</p>}
          />
        </>
      )}
      {dialog && <ItemDialog mode={dialog} language={language} onClose={() => setDialog(null)} onDone={finished} />}
    </div>
  )
}
