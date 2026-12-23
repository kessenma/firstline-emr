// apps/web/components/adminDashboard/sections/organization/portal/PortalDefaultsCard.tsx
//
// Organization → "Patient portal" (docs/features/patient-portal/README.md → Admin): how patients
// without a mission talk with the clinic, and the session lengths missions use unless they set
// their own. Telegram until an admin changes it (D19). Below them, the notice texts editor
// (Phase 6) for the organization's Telegram notice, and the note sharing switch (Phase 14).
"use client"

import { ExternalLink, Loader2 } from "lucide-react"
import { portalDocsUrl } from "@firstline/shared/patient-portal"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { PortalModePicker, SessionLengthFields } from "../../missions/portal/PortalSettingFields"
import { NoticeTextsEditor } from "./NoticeTextsEditor"
import { NoteSharingSetting } from "./NoteSharingSetting"
import { usePortalDefaultsCardViewModel } from "./PortalDefaultsCardViewModel"

export function PortalDefaultsCard() {
  const vm = usePortalDefaultsCardViewModel()

  return (
    <Card data-portal-defaults-card>
      <CardHeader>
        <CardTitle>Patient portal</CardTitle>
        <CardDescription>
          Each mission chooses how it talks with its patients (Missions → Patient messages). These defaults are for
          patients without a mission, and for the session lengths of missions that don&apos;t set their own.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {vm.loading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading…
          </div>
        ) : vm.loadError || !vm.form ? (
          <p className="text-sm text-red-700 dark:text-red-400">{vm.loadError ?? "Could not load the portal settings."}</p>
        ) : (
          <>
            <div className="flex flex-col gap-3">
              <p className="text-sm font-semibold">Patients without a mission</p>
              <PortalModePicker
                value={vm.form.defaultMode}
                onChange={(defaultMode) => vm.update({ defaultMode })}
                label="How patients without a mission talk with the clinic"
              />
              {vm.errors.defaultMode && (
                <p className="text-xs text-red-700 dark:text-red-400">{vm.errors.defaultMode}</p>
              )}
            </div>
            <Separator />
            <div className="flex flex-col gap-3">
              <div>
                <p className="text-sm font-semibold">Default session length</p>
                <p className="text-xs text-muted-foreground">
                  How long a patient stays signed in to the portal. Sign-in is always a Telegram link or a yes in
                  Telegram; there are no passwords.
                </p>
              </div>
              <SessionLengthFields
                idPrefix="org-portal"
                idleMinutes={vm.form.idleMinutes}
                maxHours={vm.form.maxHours}
                onChange={(p) => vm.update(p)}
                errors={vm.errors}
              />
            </div>
            <a
              href={portalDocsUrl("adminPage")}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 self-start text-sm font-medium text-foreground underline underline-offset-2"
            >
              About the patient portal
              <ExternalLink className="h-3.5 w-3.5" aria-hidden />
            </a>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" onClick={vm.save} disabled={vm.saving || !vm.changed}>
                {vm.saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Save portal defaults
              </Button>
              {vm.message && (
                <span className="text-sm text-muted-foreground" role="status">
                  {vm.message}
                </span>
              )}
            </div>
            <Separator />
            <div className="flex flex-col gap-3">
              <div>
                <p className="text-sm font-semibold">What the Telegram notice says</p>
                <p className="text-xs text-muted-foreground">
                  Patients on the portal get one Telegram notice when the care team replies, never while the portal is
                  open, and never the message itself. Missions use this text unless they set their own.
                </p>
              </div>
              <NoticeTextsEditor scope="org" />
            </div>
            <Separator />
            <NoteSharingSetting />
          </>
        )}
      </CardContent>
    </Card>
  )
}

export default PortalDefaultsCard
