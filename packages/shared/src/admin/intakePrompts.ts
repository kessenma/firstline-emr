// packages/shared/src/admin/intakePrompts.ts
//
// The stock messages of Patient intake ("Use the default message"): the intake message the
// patient bot sends when a new patient starts a chat, and the confirmation, in each language
// the picker offers. One list for the web admin
// (apps/web/components/adminDashboard/sections/patient-intake) and the phone admin
// (apps/mobile/src/utils/patientIntakeMessages.ts), so both editors recognise the same stock
// messages when they open the stored settings.
//
// The bot sends the ONE stored intake message to every patient (the editor's choice is saved
// as text); the language only picks which stock message goes into the editor.

import { Languages, type SupportedLanguage } from '../constants/languages';

export const defaultTelegramPrompts: {
  intakeMessage: Record<SupportedLanguage, string>;
  confirmationMessage: Record<SupportedLanguage, string>;
} = {
  intakeMessage: {
    English: 'Welcome! Please complete your registration.',
    Arabic: 'يرجى إكمال التسجيل الخاص بك.',
    Farsi: 'لطفاً فرم ثبت‌نام را تکمیل کنید.',
    Pashto: 'مهرباني وکړئ خپل ثبت نام بشپړ کړئ.',
    Turkish: 'Lütfen kaydınızı tamamlayın.',
    Urdu: 'براہ کرم اپنا اندراج مکمل کریں۔',
    Spanish: 'Por favor, complete su registro.',
    French: 'Veuillez compléter votre inscription.',
    German: 'Willkommen! Bitte schließen Sie Ihre Anmeldung ab.',
  },
  confirmationMessage: {
    English: "Thank you for joining! We'll guide you through the next steps.",
    Arabic: 'شكرًا لانضمامك! سنرشدك في الخطوات التالية.',
    Farsi: 'از پیوستن شما سپاسگزاریم! مراحل بعدی را راهنمایی خواهیم کرد.',
    Pashto: 'مننه چې ګډون مو وکړ! موږ به تاسو ته راتلونکي ګامونه وښیو.',
    Turkish: 'Katıldığınız için teşekkürler! Sizi sonraki adımlarda yönlendireceğiz.',
    Urdu: 'شمولیت کے لئے شکریہ! ہم آپ کو اگلے مراحل میں رہنمائی کریں گے۔',
    Spanish: '¡Gracias por unirte! Te guiaremos en los siguientes pasos.',
    // The space before "!" is a no-break space (French typography), kept from the web's list.
    French: 'Merci de vous être joint à nous\u00a0! Nous vous guiderons dans les prochaines étapes.',
    German: 'Vielen Dank für Ihre Anmeldung! Wir begleiten Sie durch die nächsten Schritte.',
  },
};

/** The languages the picker offers, in the list's order (English first). */
export const INTAKE_PROMPT_LANGUAGES: readonly SupportedLanguage[] = Object.values(Languages);
