// apps/web/components/patient-portal/LanguageSwitch.tsx
//
// The language menu in the portal header (D15; README → Switching language): the 8 languages in
// their own script; picking another one asks, in that language, "Use X from now on?" with
// [Yes, from now on] (writes the patient's record, recorded as the patient's change) and
// [Just for now] (this sign-in only). Picking the record's own language again just goes back to
// it for this sign-in, with no question: there is nothing to change in the record.
"use client"

import { useState } from "react"
import { Check, Globe, Loader2 } from "lucide-react"
import { PATIENT_LANGUAGES, type PatientLanguage } from "@firstline/shared/org"
import {
  PORTAL_ROUTES,
  fillText,
  portalText,
  type PortalLanguageRequest,
  type PortalSessionInfo,
  type PortalTextKey,
} from "@firstline/shared/patient-portal"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { PortalDialog } from "./PortalDialog"
import { usePortal } from "./PortalAppShell"
import { languageOwnName, portalJson } from "./portalClient"

export function LanguageMenu({ variant = "header" }: { variant?: "header" | "row" }) {
  const { info, setInfo, language, t } = usePortal()
  const [menuOpen, setMenuOpen] = useState(false)
  const [asking, setAsking] = useState<PatientLanguage | null>(null)
  const [busy, setBusy] = useState<null | PortalLanguageRequest["scope"]>(null)
  const [failed, setFailed] = useState(false)

  async function apply(next: PatientLanguage, scope: PortalLanguageRequest["scope"]) {
    setBusy(scope)
    setFailed(false)
    try {
      const body: PortalLanguageRequest = { language: next, scope }
      const updated = await portalJson<PortalSessionInfo>(PORTAL_ROUTES.api.language, next, body)
      if (updated) setInfo(updated)
      setAsking(null)
      setMenuOpen(false)
    } catch {
      setFailed(true)
    } finally {
      setBusy(null)
    }
  }

  function pick(next: PatientLanguage) {
    setFailed(false)
    if (next === language) {
      setMenuOpen(false)
      return
    }
    if (next === info.patient.language) {
      void apply(next, "session")
      return
    }
    setMenuOpen(false)
    setAsking(next)
  }

  const asked = asking ?? language
  const ask = (key: PortalTextKey<"chat">) =>
    fillText(portalText("chat", key, asked), { language: languageOwnName(asked) })

  return (
    <>
      {variant === "header" ? (
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          className="flex h-11 shrink-0 items-center gap-1.5 rounded-full border border-border px-3 text-sm font-medium hover:bg-muted"
          aria-label={t("chat", "languageMenu")}
          data-portal-language-menu=""
        >
          <Globe className="h-4 w-4" aria-hidden />
          <span>{languageOwnName(language)}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          className={cn(buttonVariants({ variant: "outline" }), "h-11 shrink-0 text-base")}
          data-portal-language-change=""
        >
          {t("me", "change")}
        </button>
      )}

      <PortalDialog open={menuOpen} onOpenChange={setMenuOpen} language={language} title={t("chat", "languageMenu")}>
        <ul className="grid gap-2" data-portal-language-list="">
          {PATIENT_LANGUAGES.map((l) => (
            <li key={l}>
              <button
                type="button"
                onClick={() => pick(l)}
                disabled={busy !== null}
                className={cn(
                  "flex h-12 w-full items-center justify-between gap-3 rounded-xl border px-4 text-start text-lg",
                  l === language ? "border-primary bg-primary/5 font-semibold" : "border-border hover:bg-muted",
                )}
                data-language={l}
              >
                <bdi>{languageOwnName(l)}</bdi>
                {l === language && <Check className="h-5 w-5 text-primary" aria-hidden />}
              </button>
            </li>
          ))}
        </ul>
        {failed && (
          <p role="alert" className="text-sm text-destructive">
            {t("chat", "languageFailed")}
          </p>
        )}
      </PortalDialog>

      <PortalDialog
        open={asking !== null}
        onOpenChange={(open) => !open && setAsking(null)}
        language={asked}
        title={ask("languageQuestion")}
        description={ask("languageFromNowOnHint")}
      >
        <div className="flex flex-col gap-3" data-portal-language-question="">
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => asking && void apply(asking, "profile")}
            className={cn(buttonVariants({ size: "lg" }), "h-14 w-full text-lg")}
            data-portal-language-profile=""
          >
            {busy === "profile" && <Loader2 className="me-2 h-5 w-5 animate-spin" />}
            {ask("languageFromNowOn")}
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => asking && void apply(asking, "session")}
            className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-14 w-full text-lg")}
            data-portal-language-session=""
          >
            {busy === "session" && <Loader2 className="me-2 h-5 w-5 animate-spin" />}
            {ask("languageJustForNow")}
          </button>
          <p className="text-center text-sm text-muted-foreground">{ask("languageJustForNowHint")}</p>
          {failed && (
            <p role="alert" className="text-sm text-destructive">
              {ask("languageFailed")}
            </p>
          )}
          <button
            type="button"
            onClick={() => setAsking(null)}
            className={cn(buttonVariants({ variant: "ghost" }), "h-11 w-full")}
          >
            {ask("cancel")}
          </button>
        </div>
      </PortalDialog>
    </>
  )
}
