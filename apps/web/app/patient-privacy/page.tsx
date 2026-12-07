// apps/web/app/patient-privacy/page.tsx
//
// The organization's privacy notice for patients, in the language asked for
// (?lang=Arabic), else English. Linked from the patient footer.

import { LANGUAGE_TAGS, RTL_LANGUAGES, toPatientLanguage } from "@firstline/shared/org"
import { getPublishedLegalDocument } from "@/lib/org/legal"
import { LegalDocumentContent } from "@/components/legal/LegalDocumentView"
import { OrgLogo } from "@/components/org/OrgLogo"
import { notAvailableText } from "@/components/org/legalTranslations"

export const dynamic = "force-dynamic"

export default async function PatientPrivacyPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>
}) {
  const { lang } = await searchParams
  const doc = await getPublishedLegalDocument("patient_privacy", toPatientLanguage(lang))
  const dir = RTL_LANGUAGES.includes(doc.language) ? "rtl" : "ltr"
  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <div className="mb-6 flex justify-center">
        <OrgLogo size={64} />
      </div>
      {doc.language !== doc.requestedLanguage && (
        <p
          className="mb-4 rounded-lg border p-3 text-sm text-muted-foreground"
          dir={RTL_LANGUAGES.includes(doc.requestedLanguage) ? "rtl" : "ltr"}
          lang={LANGUAGE_TAGS[doc.requestedLanguage]}
        >
          {notAvailableText(doc.requestedLanguage)}
        </p>
      )}
      <LegalDocumentContent document={doc.content} dir={dir} lang={LANGUAGE_TAGS[doc.language]} showTitle />
      {doc.content.lastUpdated && (
        <p className="mt-6 text-center text-xs text-muted-foreground" dir="ltr">
          {doc.content.lastUpdated}
        </p>
      )}
    </div>
  )
}
