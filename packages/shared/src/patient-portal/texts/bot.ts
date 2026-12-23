// packages/shared/src/patient-portal/texts/bot.ts
//
// Fixed bot texts for portal patients that aren't sign-in texts (those live in signIn.ts):
//
//   choosePortal / chooseTelegram   the two buttons of a "Patient chooses" invite (pp:ch:…)
//   modeChanged                     the one notice when a patient's replies go back to Telegram
//
// `{clinic}` is the organization's name. English reviewed; the seven other languages were
// written without a native speaker and are unreviewed until one has read them (REVIEWED).

import type { PatientLanguage } from "../../org/types";
import type { PortalTextEntry } from "./text";

export const TEXTS = {
  choosePortal: {
    English: "Use the portal",
    Arabic: "استخدام البوابة",
    Farsi: "استفاده از پورتال",
    Pashto: "پورټال وکاروئ",
    Turkish: "Portalı kullan",
    Urdu: "پورٹل استعمال کریں",
    Spanish: "Usar el portal",
    French: "Utiliser le portail",
  },
  chooseTelegram: {
    English: "Stay in Telegram",
    Arabic: "البقاء في تيليجرام",
    Farsi: "ماندن در تلگرام",
    Pashto: "په ټلګرام کې پاتې شئ",
    Turkish: "Telegram'da kal",
    Urdu: "ٹیلیگرام پر رہیں",
    Spanish: "Seguir en Telegram",
    French: "Rester sur Telegram",
  },
  modeChanged: {
    English:
      "{clinic} writes to you here in Telegram again. Messages sent in the portal are not sent here again; if you think you missed something, just ask.",
    Arabic:
      "تراسلك {clinic} هنا في تيليجرام مجددًا. الرسائل التي أُرسلت في البوابة لن تُرسل هنا مرة أخرى؛ إذا كنت تظن أنه فاتك شيء، فاسألنا فقط.",
    Farsi:
      "{clinic} دوباره اینجا در تلگرام برای شما می‌نویسد. پیام‌هایی که در پورتال فرستاده شده‌اند اینجا دوباره فرستاده نمی‌شوند؛ اگر فکر می‌کنید چیزی را از دست داده‌اید، کافی است بپرسید.",
    Pashto:
      "{clinic} بیا دلته په ټلګرام کې تاسو ته لیکي. هغه پیغامونه چې په پورټال کې لېږل شوي دلته بیا نه لېږل کېږي؛ که فکر کوئ چې کوم شی مو له لاسه ورکړی، یوازې پوښتنه وکړئ.",
    Turkish:
      "{clinic} size yeniden burada, Telegram'da yazıyor. Portalda gönderilen mesajlar buraya tekrar gönderilmez; bir şeyi kaçırdığınızı düşünüyorsanız bize sormanız yeterli.",
    Urdu:
      "{clinic} اب دوبارہ یہاں ٹیلیگرام پر آپ کو لکھتا ہے۔ پورٹل میں بھیجے گئے پیغامات یہاں دوبارہ نہیں بھیجے جاتے؛ اگر آپ کو لگتا ہے کہ کچھ رہ گیا ہے تو بس پوچھ لیں۔",
    Spanish:
      "{clinic} vuelve a escribirle aquí en Telegram. Los mensajes enviados en el portal no se vuelven a enviar aquí; si cree que se perdió algo, solo pregúntenos.",
    French:
      "{clinic} vous écrit de nouveau ici sur Telegram. Les messages envoyés sur le portail ne sont pas renvoyés ici ; si vous pensez avoir manqué quelque chose, demandez-nous simplement.",
  },
} satisfies Record<string, PortalTextEntry>;

export type BotKey = keyof typeof TEXTS;

export const UNTRANSLATED: readonly BotKey[] = [];

export const REVIEWED: readonly PatientLanguage[] = ["English"];
