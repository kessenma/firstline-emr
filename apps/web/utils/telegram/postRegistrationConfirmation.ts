// apps/web/utils/telegram/postRegistrationConfirmation.ts
//
// Sent on Telegram after a patient submits the intake form. {org} is the
// organization's name (lib/org); keep it standing alone in every language.

import { toPatientLanguage, withOrg } from "@firstline/shared/org";
import { introButtons, introText } from "@/lib/portal/notices/texts";

const registrationMessages = {
    english: `
You have successfully submitted your patient registration to {org}. A member of our medical team will contact you as soon as possible.
`,
    arabic: `
لقد قمت بتقديم تسجيلك كمريض بنجاح إلى {org}، وسيقوم أحد أعضاء فريقنا الطبي بالتواصل معك في أقرب وقت ممكن.
`,
    farsi: `
شما با موفقیت ثبت نام بیمار خود را به {org} ارسال کردید، یکی از اعضای تیم پزشکی ما در اسرع وقت با شما تماس خواهد گرفت.
`,
    pashto: `
تاسو په بریالیتوب سره د خپل ناروغ راجستریشن {org} ته سپارلی، زموږ د طبي ټیم غړی به څومره ژر چې امکان ولري تاسو سره اړیکه ونیسي.
`,
    turkish: `
Hasta kaydınızı {org} kuruluşuna başarıyla gönderdiniz. Tıbbi ekibimizden bir üye en kısa sürede sizinle iletişime geçecektir.
`,
    urdu: `
آپ نے کامیابی سے اپنی مریض کی رجسٹریشن {org} کو جمع کرا دی ہے۔ ہماری طبی ٹیم کا ایک رکن جلد از جلد آپ سے رابطہ کرے گا۔
`,
    spanish: `
Ha enviado correctamente su registro de paciente a {org}. Un miembro de nuestro equipo médico se pondrá en contacto con usted lo antes posible.
`,
    french: `
Vous avez soumis avec succès votre inscription en tant que patient à {org}. Un membre de notre équipe médicale vous contactera dans les plus brefs délais.
`,
};

/** The registration confirmation in the patient's language, with the organization's name. */
export function getRegistrationMessage(language: string, orgName: string): string {
    const key = language.toLowerCase() as keyof typeof registrationMessages;
    return withOrg(registrationMessages[key] ?? registrationMessages.english, orgName);
}

/**
 * The confirmation as it is sent. For a patient whose mission uses the patient portal it ends
 * with the privacy statement (docs/features/patient-portal/README.md → Privacy wording rules)
 * and buttons: [Open my portal] on a portal mission, the choice on a "Patient chooses" mission.
 * `portal` null: today's message, unchanged, without buttons.
 */
export function registrationConfirmation(
    language: string,
    orgName: string,
    portal: "portal" | "chooser" | null,
): { text: string; replyMarkup?: { inline_keyboard: { text: string; callback_data: string }[][] } } {
    const message = getRegistrationMessage(language, orgName);
    if (!portal) return { text: message };
    const patientLanguage = toPatientLanguage(language);
    return {
        text: `${message.trimEnd()}\n\n${introText(portal, patientLanguage, orgName)}`,
        replyMarkup: {
            inline_keyboard: introButtons(portal, patientLanguage).map((row) =>
                row.map((b) => ({ text: b.text, callback_data: b.data })),
            ),
        },
    };
}
