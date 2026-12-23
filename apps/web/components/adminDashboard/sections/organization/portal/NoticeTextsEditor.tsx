// apps/web/components/adminDashboard/sections/organization/portal/NoticeTextsEditor.tsx
//
// "What the Telegram notice says" (docs/features/patient-portal/README.md → Admin, D4, D27): pick
// one of the boilerplates (shown in a language picked from the menu), or "Edit a copy" to write
// your own, per language; a language left empty uses the boilerplate it was based on. Only
// {clinic} is allowed; other braces and web addresses are refused inline. The preview shows the
// notice as the patient gets it, in a Telegram-like bubble with its button. Organization scope in
// the organization's portal card; a mission's own text from its card (scope = the mission id).
"use client"

import { Loader2, PencilLine } from "lucide-react"
import { PATIENT_LANGUAGES, type PatientLanguage } from "@firstline/shared/org"
import type { NoticeBoilerplate } from "@firstline/shared/patient-portal"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
import { boilerplateText } from "@/lib/portal/notices/texts"
import { BOILERPLATE_TITLES, useNoticeTextsEditorViewModel } from "./NoticeTextsEditorViewModel"

function NoticePreview({ text, button, rtl, error }: { text?: string; button?: string; rtl: boolean; error: string | null }) {
  return (
    <div className="flex flex-col gap-2" data-notice-preview>
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Preview</p>
      <div className="rounded-xl bg-sky-100 p-4 dark:bg-slate-800">
        <div dir={rtl ? "rtl" : "ltr"} className="flex max-w-sm flex-col gap-1">
          <div className="rounded-2xl rounded-bl-sm bg-card px-3 py-2 text-sm text-card-foreground shadow-sm">
            {error ? <span className="text-red-700 dark:text-red-400">{error}</span> : text ?? "…"}
          </div>
          <div className="rounded-lg bg-card/80 px-3 py-1.5 text-center text-sm font-medium text-sky-700 dark:text-sky-300">
            {button ?? "Open my portal"}
          </div>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        The button opens a fresh sign-in link. The notice never holds the message, a name or a link.
      </p>
    </div>
  )
}

export function NoticeTextsEditor({ scope }: { scope: "org" | string }) {
  const vm = useNoticeTextsEditorViewModel(scope)

  if (vm.loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading the notice texts…
      </div>
    )
  }
  if (vm.loadError || !vm.form || !vm.saved) {
    return <p className="text-sm text-red-700 dark:text-red-400">{vm.loadError ?? "Could not load the notice texts."}</p>
  }

  const { form, language } = vm
  const custom = form.choice === "custom"
  const orgChoice = vm.saved.organization.choice
  const id = (s: string) => `notice-${scope}-${s}`

  return (
    <div className="flex flex-col gap-5" data-notice-texts-editor={scope}>
      {vm.isMission && (
        <RadioGroup
          value={form.follow ? "org" : "own"}
          onValueChange={(v) => vm.update({ follow: v === "org" })}
          className="flex flex-col gap-3"
        >
          <label className="flex items-center gap-3 text-sm">
            <RadioGroupItem value="org" id={id("follow")} />
            <Label htmlFor={id("follow")}>
              {`Use the organization's notice (${orgChoice === "custom" ? "its own text" : BOILERPLATE_TITLES[orgChoice]})`}
            </Label>
          </label>
          <label className="flex items-center gap-3 text-sm">
            <RadioGroupItem value="own" id={id("own")} />
            <Label htmlFor={id("own")}>This mission&apos;s own text</Label>
          </label>
        </RadioGroup>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Label htmlFor={id("language")} className="text-sm">
          Show the texts in
        </Label>
        <div className="w-44">
          <Select value={language} onValueChange={(v) => vm.setLanguage(v as PatientLanguage)}>
            <SelectTrigger id={id("language")} aria-label="Language of the texts shown">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PATIENT_LANGUAGES.map((l) => (
                <SelectItem key={l} value={l}>
                  {l}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <span className="text-xs text-muted-foreground">Patients get the notice in their own language.</span>
      </div>

      {!(vm.isMission && form.follow) && (
        <>
          <RadioGroup
            value={form.choice}
            onValueChange={(v) => vm.update({ choice: v as typeof form.choice })}
            className="flex flex-col gap-3"
            aria-label="What the Telegram notice says"
          >
            {vm.boilerplates.map((b: NoticeBoilerplate) => (
              <div
                key={b}
                className={cn(
                  "flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-start sm:justify-between",
                  form.choice === b ? "border-primary" : "border-border",
                )}
              >
                <label className="flex items-start gap-3 text-sm">
                  <RadioGroupItem value={b} id={id(b)} className="mt-0.5" />
                  <span className="flex flex-col gap-1">
                    <Label htmlFor={id(b)}>{BOILERPLATE_TITLES[b]}</Label>
                    <span dir={vm.rtl ? "rtl" : "ltr"} className="text-sm text-muted-foreground">
                      {boilerplateText(b, language)}
                    </span>
                  </span>
                </label>
                <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={() => vm.editCopy(b)}>
                  <PencilLine className="mr-1.5 h-3.5 w-3.5" aria-hidden /> Edit a copy
                </Button>
              </div>
            ))}
            <label
              className={cn(
                "flex items-start gap-3 rounded-lg border p-3 text-sm",
                custom ? "border-primary" : "border-border",
              )}
            >
              <RadioGroupItem value="custom" id={id("custom")} className="mt-0.5" />
              <span className="flex flex-col gap-1">
                <Label htmlFor={id("custom")}>Your own text</Label>
                <span className="text-xs text-muted-foreground">
                  {form.basedOn
                    ? `Based on "${BOILERPLATE_TITLES[form.basedOn]}": languages you leave empty use it.`
                    : "Start with \"Edit a copy\" on one of the texts above."}
                </span>
              </span>
            </label>
          </RadioGroup>
          {vm.errors.choice && <p className="text-xs text-red-700 dark:text-red-400">{vm.errors.choice}</p>}

          {custom && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Your text per language">
                {PATIENT_LANGUAGES.map((l) => {
                  const empty = form.texts[l].trim() === ""
                  return (
                    <button
                      key={l}
                      type="button"
                      role="tab"
                      aria-selected={l === language}
                      onClick={() => vm.setLanguage(l)}
                      className={cn(
                        "rounded-md border px-2.5 py-1 text-xs",
                        l === language ? "border-primary bg-primary/10 font-semibold" : "border-border",
                        vm.problems[l] && "border-red-600 text-red-700 dark:text-red-400",
                      )}
                    >
                      {l}
                      {empty ? " · uses the boilerplate" : ""}
                    </button>
                  )
                })}
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={id(`text-${language}`)}>{`Your text in ${language}`}</Label>
                <Textarea
                  id={id(`text-${language}`)}
                  dir={vm.rtl ? "rtl" : "ltr"}
                  rows={3}
                  value={form.texts[language]}
                  onChange={(e) => vm.setText(language, e.target.value)}
                  placeholder={boilerplateText(form.basedOn ?? "plain", language)}
                  aria-invalid={Boolean(vm.problems[language] || vm.errors[`texts.${language}`])}
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {vm.problems[language] || vm.errors[`texts.${language}`] ? (
                    <p className="text-xs text-red-700 dark:text-red-400">
                      {vm.problems[language] ?? vm.errors[`texts.${language}`]}
                    </p>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      {form.texts[language].trim() === ""
                        ? "Empty: patients in this language get the boilerplate shown greyed out. {clinic} becomes your organization's name."
                        : "{clinic} becomes your organization's name. No names, no message text, no web addresses."}
                    </p>
                  )}
                  <span className="text-xs text-muted-foreground">{`${[...form.texts[language].trim()].length}/${vm.maxLength}`}</span>
                </div>
                {vm.errors.texts && <p className="text-xs text-red-700 dark:text-red-400">{vm.errors.texts}</p>}
              </div>
            </div>
          )}
        </>
      )}

      <NoticePreview text={vm.preview?.text} button={vm.preview?.button} rtl={vm.rtl} error={vm.previewError} />

      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={vm.save} disabled={!vm.canSave}>
          {vm.saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Save notice text
        </Button>
        {vm.message && (
          <span className="text-sm text-muted-foreground" role="status">
            {vm.message}
          </span>
        )}
      </div>
    </div>
  )
}

export default NoticeTextsEditor
