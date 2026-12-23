// apps/web/components/patient-portal/health/HealthScreen.tsx
//
// /portal/health, My health (Phase 7, read only): the patient's active allergies (including "no
// known allergies"), current medicines and health problems, as the care team keeps them. Items
// the patient added show "Added by you". Inactive and removed items, surgeries, family history
// and every note stay out (lib/portal/documentsRules.ts). Phase 9 adds changes.
"use client"

import type React from "react"
import { AlertTriangle, HeartPulse, Pill } from "lucide-react"
import type { PatientLanguage } from "@firstline/shared/org"
import {
  PORTAL_ROUTES,
  fillText,
  portalText,
  type PortalHealthAnswer,
  type PortalListItem,
  type PortalTextKey,
} from "@firstline/shared/patient-portal"
import { cn } from "@/lib/utils"
import { FailedState, LoadingState, SectionHeading } from "../documents/parts"
import { usePortalJson } from "../documents/usePortalJson"

type T = (key: PortalTextKey<"health">, values?: Record<string, string | number>) => string

function ItemRow({ item, t }: { item: PortalListItem; t: T }) {
  const detail = item.kind === "allergy" && item.reaction ? t("reactionLine", { reaction: item.reaction }) : item.doseText
  return (
    <li className="px-4 py-3" data-portal-item={item.id}>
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
}: {
  id: string
  icon: React.ElementType
  iconClass: string
  heading: string
  empty: string
  items: PortalListItem[]
  t: T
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
              <ItemRow key={item.id} item={item} t={t} />
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}

export function HealthScreen({ language }: { language: PatientLanguage }) {
  const t: T = (key, values = {}) => fillText(portalText("health", key, language), values)
  const { state, retry } = usePortalJson<PortalHealthAnswer>(PORTAL_ROUTES.api.health, language)

  return (
    <div className="flex grow flex-col gap-6 px-4 py-6" data-portal-screen="health">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-muted-foreground">{t("intro")}</p>
      </div>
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
          />
          <HealthList
            id="pp-medicines"
            icon={Pill}
            iconClass="text-emerald-600 dark:text-emerald-400"
            heading={t("medicinesHeading")}
            empty={t("medicinesEmpty")}
            items={state.data.medications}
            t={t}
          />
          <HealthList
            id="pp-problems"
            icon={HeartPulse}
            iconClass="text-violet-600 dark:text-violet-400"
            heading={t("problemsHeading")}
            empty={t("problemsEmpty")}
            items={state.data.problems}
            t={t}
          />
        </>
      )}
    </div>
  )
}
