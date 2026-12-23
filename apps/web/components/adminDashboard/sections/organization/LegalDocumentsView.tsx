// apps/web/components/adminDashboard/sections/organization/LegalDocumentsView.tsx
"use client"

import { clinicalDateOr } from "@firstline/shared/i18n";
import { useState } from "react"
import { AlertTriangle, ArrowDown, ArrowLeft, ArrowUp, Eye, Loader2, Plus, Trash2 } from "lucide-react"
import {
  BASE_LANGUAGE,
  LEGAL_DOCUMENT_KINDS,
  LEGAL_DOCUMENT_LABELS,
  PLACEHOLDERS,
  RTL_LANGUAGES,
  LANGUAGE_TAGS,
  type ConsentCheckbox,
  type LegalDocumentKind,
  type PatientLanguage,
} from "@firstline/shared/org"
import type { LegalDocument } from "@firstline/shared/legal-content"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { LegalDocumentContent } from "@/components/legal/LegalDocumentView"
import {
  useLegalDocumentEditor,
  useLegalDocumentsList,
  type LegalDocumentSummary,
} from "./LegalDocumentsViewModel"

const WHERE_SHOWN: Record<LegalDocumentKind, string> = {
  staff_terms: "Staff signup (web and app) and the link on the login page.",
  staff_privacy: "Staff signup (web and app) and the link on the login page.",
  patient_agreement: "The intake form, before the patient submits. Patients tick its checkboxes.",
  patient_privacy: "A link on the intake form and the prescription page.",
}

export function LegalDocumentsView({ isDialog }: { isDialog?: boolean }) {
  const [open, setOpen] = useState<{ kind: LegalDocumentKind; language: PatientLanguage } | null>(null)
  if (open) {
    return <LegalDocumentEditor kind={open.kind} language={open.language} onBack={() => setOpen(null)} />
  }
  return <LegalDocumentsList onOpen={(kind, language) => setOpen({ kind, language })} isDialog={isDialog} />
}

function LegalDocumentsList({
  onOpen,
  isDialog,
}: {
  onOpen: (kind: LegalDocumentKind, language: PatientLanguage) => void
  isDialog?: boolean
}) {
  const { loading, error, documents } = useLegalDocumentsList()
  if (loading) return <Spinner />
  if (error) return <p className="p-6 text-destructive">{error}</p>

  return (
    <div className={`flex flex-col gap-6 ${isDialog ? "" : "max-w-4xl"}`}>
      <Disclaimer />
      {LEGAL_DOCUMENT_KINDS.map((kind) => {
        const rows = documents.filter((d) => d.kind === kind)
        const englishPublished = rows.some((r) => r.language === "English" && r.currentVersion)
        return (
          <Card key={kind}>
            <CardHeader>
              <CardTitle>{LEGAL_DOCUMENT_LABELS[kind]}</CardTitle>
              <CardDescription>{WHERE_SHOWN[kind]}</CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="divide-y">
                {rows.map((row) => (
                  <li key={row.language} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="w-20 text-sm font-medium">{row.language}</span>
                      <StatusBadges row={row} englishPublished={englishPublished} />
                    </div>
                    <Button size="sm" variant="outline" onClick={() => onOpen(kind, row.language)}>
                      {row.status === "not_started" ? "Start" : "Edit"}
                    </Button>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )
      })}
    </div>
  )
}

function StatusBadges({ row, englishPublished }: { row: LegalDocumentSummary; englishPublished: boolean }) {
  // What readers get while this language has nothing published: the published
  // English version once there is one, else the built-in text in this language.
  const fallback =
    row.language !== "English" && englishPublished ? "patients see English" : "built-in text in use"
  return (
    <>
      {row.status === "not_started" && <Badge variant="outline">Not started ({fallback})</Badge>}
      {row.status === "draft" && <Badge variant="secondary">Draft ({fallback})</Badge>}
      {row.status === "published" && (
        <Badge variant="success">
          Published v{row.currentVersion}
          {row.effectiveAt ? ` · ${clinicalDateOr(new Date(row.effectiveAt).toLocaleDateString(), new Date(row.effectiveAt))}` : ""}
        </Badge>
      )}
      {row.draftChanged && <Badge variant="outline">Draft edited since publishing</Badge>}
      {row.olderThanBase && <Badge variant="outline">Older than English</Badge>}
      {!row.translationChecked && <Badge variant="outline" className="border-amber-500 text-amber-700 dark:text-amber-400">Translation not checked</Badge>}
      {row.detailsChanged && <Badge variant="outline">Uses old organization details</Badge>}
    </>
  )
}

function Disclaimer() {
  return (
    <div className="flex gap-3 rounded-lg border border-amber-500/50 bg-amber-500/10 p-4 text-sm">
      <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600" />
      <p>
        The boilerplate is a starting point, not legal advice. Have each document reviewed for your organization and
        the countries you work in before you publish it.
      </p>
    </div>
  )
}

function Spinner() {
  return (
    <div className="flex items-center gap-2 p-6 text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin" /> Loading…
    </div>
  )
}

function LegalDocumentEditor({
  kind,
  language,
  onBack,
}: {
  kind: LegalDocumentKind
  language: PatientLanguage
  onBack: () => void
}) {
  const vm = useLegalDocumentEditor(kind, language)
  const [publishOpen, setPublishOpen] = useState(false)
  const [confirmBoilerplate, setConfirmBoilerplate] = useState(false)
  const [viewing, setViewing] = useState<{ version: number; content: LegalDocument; checkboxes: ConsentCheckbox[] } | null>(null)
  const rtl = RTL_LANGUAGES.includes(language)
  const dir = rtl ? "rtl" : "ltr"

  if (vm.loading) return <Spinner />
  if (vm.error || !vm.detail) return <p className="p-6 text-destructive">{vm.error ?? "Not found"}</p>
  const d = vm.detail
  const isTranslation = language !== BASE_LANGUAGE

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft className="mr-2 h-4 w-4" /> All documents
        </Button>
        <h3 className="text-lg font-semibold">
          {LEGAL_DOCUMENT_LABELS[kind]} · {language}
        </h3>
      </div>

      <Disclaimer />

      {isTranslation && !d.basePublished && (
        <p className="rounded-lg border p-3 text-sm">
          Publish the English version first. Translations are published after it.
        </p>
      )}

      {vm.markdown.trim() === "" ? (
        <Card>
          <CardContent className="flex flex-col gap-3 pt-6">
            <p className="text-sm">
              This document is empty. Until you publish one, readers see the built-in boilerplate with your
              organization’s details filled in.
            </p>
            <Button onClick={vm.startFromBoilerplate} disabled={vm.loadingBoilerplate}>
              {vm.loadingBoilerplate && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Start from boilerplate
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="legal-markdown">Text</Label>
            {vm.markdown.trim() !== "" && (
              <Button variant="ghost" size="sm" onClick={() => setConfirmBoilerplate(true)}>
                Replace with boilerplate
              </Button>
            )}
          </div>
          <Textarea
            id="legal-markdown"
            dir={dir}
            lang={LANGUAGE_TAGS[language]}
            className="min-h-[420px] font-mono text-sm"
            value={vm.markdown}
            onChange={(e) => vm.setMarkdown(e.target.value)}
          />
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer">Formatting and placeholders</summary>
            <ul className="mt-2 list-disc flex flex-col gap-1 pl-5">
              <li><code># Title</code> on the first line, <code>## Heading</code> for each section.</li>
              <li>Leave a blank line between paragraphs.</li>
              <li><code>- item</code> for a list, <code>- **Label:** text</code> for a labeled list.</li>
              <li>Anything else (links, tables) shows as plain text.</li>
              <li>
                Placeholders, filled in from Organization Profile when you publish:{" "}
                {PLACEHOLDERS.map((p) => <code key={p} className="mr-1">{`{{${p}}}`}</code>)}
              </li>
            </ul>
          </details>
          {kind === "patient_agreement" && (
            <CheckboxEditor value={vm.checkboxes} onChange={vm.setCheckboxes} dir={dir} />
          )}
        </div>

        <div className="flex flex-col gap-2">
          <Label>Preview</Label>
          <div className="max-h-[640px] overflow-y-auto rounded-lg border bg-background p-4">
            <LegalDocumentContent document={vm.preview.content} dir={dir} lang={LANGUAGE_TAGS[language]} showTitle />
            {kind === "patient_agreement" && vm.preview.checkboxes.length > 0 && (
              <div className="mt-6 flex flex-col gap-3" dir={dir}>
                {vm.preview.checkboxes.map((c) => (
                  <label key={c.key} className="flex items-start gap-3 text-sm">
                    <Checkbox disabled />
                    <span>
                      {c.text}
                      {!c.required && <span className="text-muted-foreground"> (optional)</span>}
                    </span>
                  </label>
                ))}
              </div>
            )}
          </div>
          {vm.preview.missing.length > 0 && (
            <p className="text-xs text-amber-700 dark:text-amber-400">
              Some placeholders have no value yet. Fill them in under Organization Profile before publishing.
            </p>
          )}
          {vm.preview.unknown.length > 0 && (
            <p className="text-xs text-destructive">
              Unknown placeholder{vm.preview.unknown.length === 1 ? "" : "s"}:{" "}
              {vm.preview.unknown.map((u) => `{{${u}}}`).join(", ")}
            </p>
          )}
        </div>
      </div>

      {isTranslation && (
        <label className="flex items-start gap-3 rounded-lg border p-3 text-sm">
          <Checkbox
            checked={d.translationChecked}
            onCheckedChange={(v) => vm.setTranslationChecked(v === true)}
          />
          <span>
            A native speaker checked this translation.
            {d.translationChecked && d.translationCheckedAt && (
              <span className="block text-xs text-muted-foreground">
                Marked {clinicalDateOr(new Date(d.translationCheckedAt).toLocaleDateString(), new Date(d.translationCheckedAt))}
                {d.translationCheckedBy ? ` by ${d.translationCheckedBy}` : ""}.
              </span>
            )}
            {!d.translationChecked && (
              <span className="block text-xs text-muted-foreground">
                The boilerplate translations were generated and haven’t been checked. Patients agree to this text.
              </span>
            )}
          </span>
        </label>
      )}

      {vm.problems.length > 0 && (
        <ul className="list-disc flex flex-col gap-1 rounded-lg border border-destructive/50 bg-destructive/10 p-3 pl-8 text-sm">
          {vm.problems.map((p) => <li key={p}>{p}</li>)}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" onClick={() => vm.save(false)} disabled={vm.saving || !vm.dirty}>
          {vm.saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Save draft
        </Button>
        <Button
          onClick={() => setPublishOpen(true)}
          disabled={vm.publishing || vm.markdown.trim() === "" || (isTranslation && !d.basePublished)}
        >
          Publish…
        </Button>
        <span className="text-xs text-muted-foreground">
          {vm.dirty ? "Unsaved changes." : d.updatedAt ? `Draft saved ${clinicalDateOr(new Date(d.updatedAt).toLocaleString(), new Date(d.updatedAt), "dateTime")}${d.updatedBy ? ` by ${d.updatedBy}` : ""}.` : ""}
        </span>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Published versions</CardTitle>
          <CardDescription>Published versions can’t be changed. Publishing again makes a new version.</CardDescription>
        </CardHeader>
        <CardContent>
          {d.versions.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing published yet.</p>
          ) : (
            <ul className="divide-y text-sm">
              {d.versions.map((v) => (
                <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    <strong>v{v.version}</strong>
                    {v.id === d.currentVersionId && <Badge variant="success" className="ml-2">In use</Badge>}
                    <span className="ml-2 text-muted-foreground">
                      effective {clinicalDateOr(new Date(v.effectiveAt).toLocaleDateString(), new Date(v.effectiveAt))}, published{" "}
                      {clinicalDateOr(new Date(v.publishedAt).toLocaleString(), new Date(v.publishedAt), "dateTime")}
                      {v.publishedBy ? ` by ${v.publishedBy}` : ""}
                      {" · "}
                      {v.agreements} {kind.startsWith("patient") ? "patient" : "staff"} agreement{v.agreements === 1 ? "" : "s"}
                      {v.requiresReacceptance ? " · staff asked to agree again" : ""}
                      {isTranslation && !v.translationChecked ? " · translation not checked" : ""}
                    </span>
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => setViewing(await vm.viewVersion(v.id))}
                  >
                    <Eye className="mr-1 h-4 w-4" /> View
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <PublishDialog
        open={publishOpen}
        onOpenChange={setPublishOpen}
        kind={kind}
        unchecked={isTranslation && !d.translationChecked}
        language={language}
        firstPublish={d.versions.length === 0}
        busy={vm.publishing}
        onPublish={async (opts) => {
          try {
            await vm.publish(opts)
            setPublishOpen(false)
          } catch {
            setPublishOpen(false)
          }
        }}
      />

      <Dialog open={confirmBoilerplate} onOpenChange={setConfirmBoilerplate}>
        <DialogContent size="md">
          <DialogHeader>
            <DialogTitle>Replace the draft?</DialogTitle>
            <DialogDescription>
              The draft is replaced with the boilerplate. Published versions don’t change.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmBoilerplate(false)}>Cancel</Button>
            <Button
              onClick={() => {
                vm.startFromBoilerplate()
                setConfirmBoilerplate(false)
              }}
            >
              Replace
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!vm.conflict} onOpenChange={(o) => !o && vm.dismissConflict()}>
        <DialogContent size="md">
          <DialogHeader>
            <DialogTitle>Someone else edited this draft</DialogTitle>
            <DialogDescription>
              {vm.conflict?.updatedBy ?? "Another admin"} saved it at{" "}
              {vm.conflict ? clinicalDateOr(new Date(vm.conflict.updatedAt).toLocaleString(), new Date(vm.conflict.updatedAt), "dateTime") : ""}. Saving now replaces their changes.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={vm.dismissConflict}>Cancel</Button>
            <Button variant="destructive" onClick={() => vm.save(true)}>Replace their changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!viewing} onOpenChange={(o) => !o && setViewing(null)}>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>Version {viewing?.version}</DialogTitle>
          </DialogHeader>
          {viewing && (
            <div className="max-h-[70vh] overflow-y-auto">
              <LegalDocumentContent document={viewing.content} dir={dir} showTitle />
              {viewing.checkboxes.length > 0 && (
                <ul className="mt-4 list-disc flex flex-col gap-1 pl-5 text-sm" dir={dir}>
                  {viewing.checkboxes.map((c) => <li key={c.key}>☐ {c.text}</li>)}
                </ul>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

function CheckboxEditor({
  value,
  onChange,
  dir,
}: {
  value: ConsentCheckbox[]
  onChange: (v: ConsentCheckbox[]) => void
  dir: "ltr" | "rtl"
}) {
  const update = (i: number, patch: Partial<ConsentCheckbox>) =>
    onChange(value.map((c, j) => (j === i ? { ...c, ...patch } : c)))
  const move = (i: number, by: number) => {
    const next = [...value]
    const [item] = next.splice(i, 1)
    next.splice(i + by, 0, item)
    onChange(next)
  }
  const addKey = () => {
    let n = value.length + 1
    while (value.some((c) => c.key === `item_${n}`)) n++
    return `item_${n}`
  }
  return (
    <div className="flex flex-col gap-2 rounded-lg border p-3">
      <p className="text-sm font-medium">Checkboxes patients tick</p>
      <p className="text-xs text-muted-foreground">
        At least one must be required. Keep the same boxes in every language: the key links them.
      </p>
      {value.map((c, i) => (
        <div key={i} className="flex flex-col gap-1 rounded border p-2">
          <Textarea dir={dir} rows={2} value={c.text} onChange={(e) => update(i, { text: e.target.value })} />
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="flex items-center gap-1">
              <Checkbox checked={c.required} onCheckedChange={(v) => update(i, { required: v === true })} />
              Required
            </label>
            <span className="text-muted-foreground">key: {c.key}</span>
            <span className="flex-1" />
            <Button size="icon" variant="ghost" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up">
              <ArrowUp className="h-4 w-4" />
            </Button>
            <Button size="icon" variant="ghost" disabled={i === value.length - 1} onClick={() => move(i, 1)} aria-label="Move down">
              <ArrowDown className="h-4 w-4" />
            </Button>
            <Button size="icon" variant="ghost" onClick={() => onChange(value.filter((_, j) => j !== i))} aria-label="Remove">
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </div>
      ))}
      <Button
        size="sm"
        variant="outline"
        onClick={() => onChange([...value, { key: addKey(), text: "", required: true }])}
        disabled={value.length >= 12}
      >
        <Plus className="mr-1 h-4 w-4" /> Add checkbox
      </Button>
    </div>
  )
}

function PublishDialog({
  open,
  onOpenChange,
  kind,
  language,
  unchecked,
  firstPublish,
  busy,
  onPublish,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  kind: LegalDocumentKind
  language: PatientLanguage
  unchecked: boolean
  firstPublish: boolean
  busy: boolean
  onPublish: (opts: { effectiveDate: string; requiresReacceptance: boolean; confirmUnchecked: boolean }) => void
}) {
  const [effectiveDate, setEffectiveDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [reaccept, setReaccept] = useState(false)
  const staff = kind === "staff_terms" || kind === "staff_privacy"
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>Publish {LEGAL_DOCUMENT_LABELS[kind].toLowerCase()} ({language})</DialogTitle>
          <DialogDescription>
            The organization’s details are filled in now. Readers see this version from the moment you publish.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <Label htmlFor="effective-date">Effective date (shown on the document)</Label>
            <Input id="effective-date" type="date" value={effectiveDate} onChange={(e) => setEffectiveDate(e.target.value)} />
          </div>
          {staff && (
            <fieldset className="flex flex-col gap-2">
              <legend className="text-sm font-medium">Existing staff</legend>
              <label className="flex items-start gap-2 text-sm">
                <input type="radio" name="reaccept" checked={!reaccept} onChange={() => setReaccept(false)} className="mt-1" />
                <span>Small change: nobody is asked again.</span>
              </label>
              <label className="flex items-start gap-2 text-sm">
                <input type="radio" name="reaccept" checked={reaccept} onChange={() => setReaccept(true)} className="mt-1" />
                <span>
                  Staff must agree again: everyone sees this version once at their next sign-in, on the web and in the app.
                  {firstPublish && " Choose this if existing staff never agreed to your organization’s own terms."}
                </span>
              </label>
            </fieldset>
          )}
          {unchecked && (
            <div className="flex gap-2 rounded-lg border border-amber-500/50 bg-amber-500/10 p-3 text-sm">
              <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600" />
              <p>
                This translation was generated, not checked by a native speaker. Patients agree to this text. Ask
                someone who reads {language} to check it.
              </p>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button
            disabled={busy}
            onClick={() => onPublish({ effectiveDate, requiresReacceptance: reaccept, confirmUnchecked: unchecked })}
          >
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {unchecked ? "Publish anyway" : "Publish"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default LegalDocumentsView
