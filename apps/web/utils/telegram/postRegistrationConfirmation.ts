// apps/web/utils/telegram/postRegistrationConfirmation.ts
//
// Sent on Telegram after a patient submits the intake form. {org} is the
// organization's name (lib/org); keep it standing alone in every language.

import { withOrg } from "@firstline/shared/org";
import { isDraftPatientLanguageOff } from "@firstline/shared/constants/patientDraftLanguages";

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
    german: `
Ihre Anmeldung bei {org} ist eingegangen. Ein Mitglied unseres medizinischen Teams meldet sich so bald wie möglich bei Ihnen.
`,
};

/** The registration confirmation in the patient's language, with the organization's name. */
export function getRegistrationMessage(language: string, orgName: string): string {
    // A draft language that is not switched on is written in English.
    const name = isDraftPatientLanguageOff(language) ? "english" : language.toLowerCase();
    const key = name as keyof typeof registrationMessages;
    return withOrg(registrationMessages[key] ?? registrationMessages.english, orgName);
}

/** What an admin saved in Patient intake (the newest patient_intakes row), if anything. */
export interface SavedIntakeWords {
    mode: string | null;
    confirmationMessage: string | null;
}

/**
 * The message sent after a patient submits the intake form: the admin's own confirmation
 * when Patient intake is on "custom" and it has words (the editor's rule,
 * intakeEditorState.ts), otherwise the built-in one in the patient's language.
 */
export function registrationConfirmationText(
    saved: SavedIntakeWords | null | undefined,
    language: string,
    orgName: string,
): string {
    const own = saved?.mode === "custom" ? saved.confirmationMessage?.trim() : "";
    return own ? withOrg(own, orgName) : getRegistrationMessage(language, orgName);
}
