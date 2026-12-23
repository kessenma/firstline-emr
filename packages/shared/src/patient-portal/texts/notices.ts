// packages/shared/src/patient-portal/texts/notices.ts
//
// The bot notices for portal patients (D4, D27): the three boilerplates an admin chooses from
// and the button under them. `{clinic}` is the only placeholder (checkNoticeText).
//
// English reviewed; the seven other languages were written without a native speaker and are
// unreviewed until one has read them (REVIEWED).

import type { PatientLanguage } from "../../org/types";
import type { NoticeBoilerplate } from "../types";
import type { PortalTextEntry } from "./text";

export type NoticesKey = NoticeBoilerplate | "openButton";

export const TEXTS = {
  plain: {
    English: "You have a new message. Open the portal to read it.",
    Arabic: "لديك رسالة جديدة. افتح البوابة لقراءتها.",
    Farsi: "یک پیام جدید دارید. برای خواندن آن، پورتال را باز کنید.",
    Pashto: "تاسو یو نوی پیغام لرئ. د لوستلو لپاره پورټال پرانیزئ.",
    Turkish: "Yeni bir mesajınız var. Okumak için portalı açın.",
    Urdu: "آپ کے لیے ایک نیا پیغام ہے۔ اسے پڑھنے کے لیے پورٹل کھولیں۔",
    Spanish: "Tiene un mensaje nuevo. Abra el portal para leerlo.",
    French: "Vous avez un nouveau message. Ouvrez le portail pour le lire.",
  },
  clinic: {
    English: "New message from {clinic}. Open the portal to read it.",
    Arabic: "رسالة جديدة من {clinic}. افتح البوابة لقراءتها.",
    Farsi: "پیام جدید از {clinic}. برای خواندن آن، پورتال را باز کنید.",
    Pashto: "له {clinic} څخه نوی پیغام. د لوستلو لپاره پورټال پرانیزئ.",
    Turkish: "{clinic} tarafından yeni bir mesaj. Okumak için portalı açın.",
    Urdu: "{clinic} کی طرف سے نیا پیغام۔ اسے پڑھنے کے لیے پورٹل کھولیں۔",
    Spanish: "Nuevo mensaje de {clinic}. Abra el portal para leerlo.",
    French: "Nouveau message de {clinic}. Ouvrez le portail pour le lire.",
  },
  care_team: {
    English: "Your care team at {clinic} has replied. Open the portal to read it.",
    Arabic: "ردّ فريق الرعاية الخاص بك في {clinic}. افتح البوابة لقراءة الرد.",
    Farsi: "تیم مراقبت شما در {clinic} پاسخ داده است. برای خواندن آن، پورتال را باز کنید.",
    Pashto: "په {clinic} کې ستاسو د پاملرنې ټیم ځواب درکړی دی. د لوستلو لپاره پورټال پرانیزئ.",
    Turkish: "{clinic} bakım ekibiniz yanıt verdi. Okumak için portalı açın.",
    Urdu: "{clinic} میں آپ کی نگہداشت کی ٹیم نے جواب دیا ہے۔ اسے پڑھنے کے لیے پورٹل کھولیں۔",
    Spanish: "Su equipo de atención de {clinic} ha respondido. Abra el portal para leerlo.",
    French: "Votre équipe soignante de {clinic} a répondu. Ouvrez le portail pour le lire.",
  },
  openButton: {
    English: "Open my portal",
    Arabic: "افتح بوابتي",
    Farsi: "باز کردن پورتال من",
    Pashto: "زما پورټال پرانیزئ",
    Turkish: "Portalımı aç",
    Urdu: "میرا پورٹل کھولیں",
    Spanish: "Abrir mi portal",
    French: "Ouvrir mon portail",
  },
} satisfies Record<NoticesKey, PortalTextEntry>;

export const UNTRANSLATED: readonly NoticesKey[] = [];

export const REVIEWED: readonly PatientLanguage[] = ["English"];
