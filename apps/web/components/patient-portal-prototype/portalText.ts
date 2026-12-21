// apps/web/components/patient-portal-prototype/portalText.ts
//
// Words of the patient portal prototype, per language, like the intake form's
// translation files (one entry per string, a helper that falls back to English).
// Only the messages screen and the tab bar have Arabic so far: they prove that
// right-to-left works. Other languages fall back to English.
//
// TODO(native speaker): the Arabic strings below were written without a native
// speaker. They must be reviewed before anything here is shown to patients.

import type { Lang } from "./mockData"
import { CLINIC } from "./mockData"

type Entry = { English: string; Arabic?: string }

const TEXT = {
  // Tabs
  tabHome: { English: "Home", Arabic: "الرئيسية" },
  tabMessages: { English: "Messages", Arabic: "الرسائل" },
  tabDocuments: { English: "Documents", Arabic: "المستندات" },
  tabMe: { English: "Me", Arabic: "حسابي" },

  // Conversation
  careTeam: { English: "Your care team", Arabic: "فريق الرعاية" },
  privacyNote: {
    English: `Messages here stay on ${CLINIC}'s server. Telegram only tells you something is new.`,
    Arabic: `الرسائل هنا تبقى على خادم ${CLINIC}. تيليجرام يخبرك فقط بوجود شيء جديد.`,
  },
  writeMessage: { English: "Write a message", Arabic: "اكتب رسالة" },
  sendPhoto: { English: "Send a photo", Arabic: "إرسال صورة" },
  holdToTalk: { English: "Hold to talk", Arabic: "اضغط مطولاً للتسجيل" },
  recording: { English: "Recording… let go to send", Arabic: "جارٍ التسجيل… ارفع إصبعك للإرسال" },
  send: { English: "Send", Arabic: "إرسال" },
  you: { English: "You", Arabic: "أنت" },
  translatedFrom: { English: "Translated from", Arabic: "مترجمة من" },
  showOriginal: { English: "Show original", Arabic: "عرض الأصل" },
  showTranslation: { English: "Show translation", Arabic: "عرض الترجمة" },
  voiceNote: { English: "Voice note", Arabic: "رسالة صوتية" },
  play: { English: "Play", Arabic: "تشغيل" },
  videoCall: { English: "Video call", Arabic: "مكالمة فيديو" },
  callWhen: { English: "Tomorrow at 10:00", Arabic: "غداً الساعة 10:00" },
  join: { English: "Join", Arabic: "انضمام" },
  joinOpens: { English: "You can join from 9:55", Arabic: "يمكنك الانضمام من الساعة 9:55" },
  prescriptionReady: { English: "Prescription ready", Arabic: "الوصفة جاهزة" },
  showCode: { English: "Show access code", Arabic: "عرض رمز الاستلام" },
  hideCode: { English: "Hide code", Arabic: "إخفاء الرمز" },
  codeHint: { English: "Show this code at the pharmacy.", Arabic: "اعرض هذا الرمز في الصيدلية." },
  lenaName: { English: "Dr. Lena Brandt", Arabic: "د. لينا براندت" },
  lenaRole: { English: "Surgeon", Arabic: "جرّاحة" },
  omarName: { English: "Nurse Omar Saleh", Arabic: "الممرض عمر صالح" },
  omarRole: { English: "Nurse", Arabic: "ممرض" },
} satisfies Record<string, Entry>

export type TextKey = keyof typeof TEXT

/** The string in `lang`, or English when there is none yet. */
export function portalText(key: TextKey, lang: Lang): string {
  const entry: Entry = TEXT[key]
  return (lang === "Arabic" && entry.Arabic) || entry.English
}

/** All strings of one language, for components that use many of them. */
export function portalStrings(lang: Lang): Record<TextKey, string> {
  const out = {} as Record<TextKey, string>
  for (const key of Object.keys(TEXT) as TextKey[]) out[key] = portalText(key, lang)
  return out
}
