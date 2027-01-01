// apps/web/components/org/legalTranslations.ts
//
// Short strings around legal documents on patient pages, in every intake language.
import { toPatientLanguage, type PatientLanguage } from "@firstline/shared/org"

const NOT_AVAILABLE: Record<PatientLanguage, string> = {
  English: "This document isn't available in your language yet. It is shown in English.",
  Arabic: "هذا المستند غير متوفر بلغتك بعد. يُعرض باللغة الإنجليزية.",
  Farsi: "این سند هنوز به زبان شما در دسترس نیست. به زبان انگلیسی نمایش داده می‌شود.",
  Pashto: "دا سند لا تر اوسه ستاسو په ژبه نشته. په انګلیسي ښودل کېږي.",
  Turkish: "Bu belge henüz sizin dilinizde mevcut değil. İngilizce olarak gösteriliyor.",
  Urdu: "یہ دستاویز ابھی آپ کی زبان میں دستیاب نہیں ہے۔ اسے انگریزی میں دکھایا گیا ہے۔",
  Spanish: "Este documento aún no está disponible en su idioma. Se muestra en inglés.",
  French: "Ce document n'est pas encore disponible dans votre langue. Il est affiché en anglais.",
  German: "Dieses Dokument gibt es noch nicht in Ihrer Sprache. Es wird auf Englisch angezeigt.",
}

const PRIVACY_LINK: Record<PatientLanguage, string> = {
  English: "Read the privacy notice",
  Arabic: "اقرأ إشعار الخصوصية",
  Farsi: "اطلاعیه حریم خصوصی را بخوانید",
  Pashto: "د محرمیت خبرتیا ولولئ",
  Turkish: "Gizlilik bildirimini okuyun",
  Urdu: "رازداری کا نوٹس پڑھیں",
  Spanish: "Lea el aviso de privacidad",
  French: "Lire l'avis de confidentialité",
  German: "Datenschutzhinweis lesen",
}

export function notAvailableText(language: unknown): string {
  return NOT_AVAILABLE[toPatientLanguage(language)]
}

export function privacyLinkText(language: unknown): string {
  return PRIVACY_LINK[toPatientLanguage(language)]
}
