// apps/web/utils/telegram/registrationLinkMessage.ts
//
// Sent on Telegram with the link to the intake form. {org} is the
// organization's name (lib/org); keep it standing alone in every language.

import { Languages } from "@/data/languages.enum";
import { withOrg } from "@firstline/shared/org";
import { isPatientLanguageSwitchedOn } from "@firstline/shared/constants/patientDraftLanguages";

const registrationLinkMessages: Record<Languages, string> = {
    [Languages.ENGLISH]: "Welcome to {org}, please use the link below to complete the patient registration form.",
    [Languages.ARABIC]: "مرحبًا بكم في {org}، يرجى استخدام الرابط أدناه لاستكمال نموذج تسجيل المريض.",
    [Languages.FARSI]: "به {org} خوش آمدید، لطفا از لینک زیر برای تکمیل فرم ثبت نام بیمار استفاده کنید.",
    [Languages.PASHTO]: "{org} ته ښه راغلاست، مهرباني وکړئ د ناروغ د راجستریشن فارم ډکولو لپاره لاندې لینک وکاروئ.",
    [Languages.TURKISH]: "{org} kuruluşuna hoş geldiniz, hasta kayıt formunu tamamlamak için aşağıdaki bağlantıyı kullanın.",
    [Languages.URDU]: "{org} میں خوش آمدید، براہ کرم مریض رجسٹریشن فارم مکمل کرنے کے لیے نیچے دیے گئے لنک کا استعمال کریں۔",
    [Languages.SPANISH]: "Bienvenido a {org}, utilice el enlace a continuación para completar el formulario de registro del paciente.",
    [Languages.FRENCH]: "Bienvenue chez {org}, veuillez utiliser le lien ci-dessous pour compléter le formulaire d'inscription du patient.",
    [Languages.GERMAN]: "Willkommen bei {org}. Bitte füllen Sie das Anmeldeformular über den Link unten aus.",
};

export function getRegistrationLinkMessage(language: Languages, orgName: string): string {
    // A draft language that is not switched on is written in English.
    if (!isPatientLanguageSwitchedOn(language)) language = Languages.ENGLISH;
    return withOrg(registrationLinkMessages[language] || registrationLinkMessages[Languages.ENGLISH], orgName);
}
