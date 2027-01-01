// apps/web/components/org/patientFooterTranslations.ts
import { toPatientLanguage, type PatientLanguage } from "@firstline/shared/org"

const TEXT: Record<PatientLanguage, { privacy: string; poweredBy: string }> = {
  English: { privacy: "Privacy notice", poweredBy: "Powered by" },
  Arabic: { privacy: "إشعار الخصوصية", poweredBy: "مدعوم من" },
  Farsi: { privacy: "اطلاعیه حریم خصوصی", poweredBy: "قدرت گرفته از" },
  Pashto: { privacy: "د محرمیت خبرتیا", poweredBy: "په مرسته د" },
  Turkish: { privacy: "Gizlilik bildirimi", poweredBy: "Altyapı:" },
  Urdu: { privacy: "رازداری کا نوٹس", poweredBy: "تعاون:" },
  Spanish: { privacy: "Aviso de privacidad", poweredBy: "Con tecnología de" },
  French: { privacy: "Avis de confidentialité", poweredBy: "Propulsé par" },
  German: { privacy: "Datenschutzhinweis", poweredBy: "Betrieben mit" },
}

export function patientFooterText(language: unknown) {
  return TEXT[toPatientLanguage(language)]
}
