// apps/web/components/org/PatientFooter.tsx
"use client"

// Footer on patient pages: the organization's email and phone (never the
// address, which is in the documents), the privacy notice, and "Powered by
// Firstline" unless the admin hid it.

import { Mail, Phone } from "lucide-react"
import { BRAND_NAME } from "@firstline/shared/constants"
import { useLanguageStore } from "@/stores/useLanguageStore"
import { cn } from "@/lib/utils"
import { useOrg } from "./OrgProvider"
import { patientFooterText } from "./patientFooterTranslations"
import { patientDirection, URDU_LINE_ROOM } from "@/components/telegram-patient/patientDirection"

export function PatientFooter({ className }: { className?: string }) {
  const org = useOrg()
  const { language } = useLanguageStore()
  const t = patientFooterText(language)
  // The footer reads in the kept language, in that language's direction.
  const { dir, lang } = patientDirection(language)
  return (
    <footer className={cn("w-full px-4 py-6 text-center text-sm text-muted-foreground", URDU_LINE_ROOM, className)} dir={dir} lang={lang}>
      <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
        {org.name && <span className="font-medium"><bdi>{org.name}</bdi></span>}
        {org.contactEmail && (
          <a href={`mailto:${org.contactEmail}`} className="inline-flex items-center gap-1 text-sm hover:underline" dir="ltr">
            <Mail className="h-4 w-4" /> {org.contactEmail}
          </a>
        )}
        {org.contactPhone && (
          <a href={`tel:${org.contactPhone.replace(/[^+\d]/g, "")}`} className="inline-flex items-center gap-1 text-sm hover:underline" dir="ltr">
            <Phone className="h-4 w-4" /> {org.contactPhone}
          </a>
        )}
        <a href={`/patient-privacy?lang=${encodeURIComponent(language)}`} className="text-sm text-primary hover:underline">
          {t.privacy}
        </a>
      </div>
      {org.showPoweredBy && (
        <p className="mt-3 text-xs">
          <a href="https://firstline.care" target="_blank" rel="noopener noreferrer" className="text-xs hover:underline">
            {t.poweredBy} {BRAND_NAME}
          </a>
        </p>
      )}
    </footer>
  )
}

export default PatientFooter
