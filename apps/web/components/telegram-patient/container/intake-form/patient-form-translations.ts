// apps/web/components/telegram-patient/container/intake-form/patient-form-translations.ts
import { Languages } from "@/data/languages.enum";
import {
  CountriesList,
  CountriesListArabic,
  CountriesListFarsi,
  CountriesListPashto,
} from "@/data/countries.enum";
import {
  LanguagesList,
  LanguagesListArabic,
  LanguagesListFarsi,
  LanguagesListPashto,
} from "@/data/languages.enum";
import { isPatientLanguageSwitchedOn } from "@firstline/shared/constants/patientDraftLanguages";

// Updated type for the language strings used in the component
export type LanguageString =
  | "English"
  | "Arabic"
  | "Farsi"
  | "Pashto"
  | "Turkish"
  | "Urdu"
  | "Spanish"
  | "French"
  | "German";

/** The eight languages the patient pages always offer, in menu order. */
const ESTABLISHED_LANGUAGE_STRINGS: readonly LanguageString[] = [
  "English",
  "Arabic",
  "Farsi",
  "Pashto",
  "Turkish",
  "Urdu",
  "Spanish",
  "French",
];

/** Draft languages (docs/features/languages), offered only while the server switches them on. */
const DRAFT_LANGUAGE_STRINGS: readonly LanguageString[] = ["German"];

/**
 * The languages a patient menu lists: the eight, then each draft language that is switched
 * on (PATIENT_DRAFT_LANGUAGES). With the setting unset this is the eight of before.
 */
export function offeredLanguageStrings(): LanguageString[] {
  // An admin may switch a machine-written language off (D23): it is then left out too.
  return [...ESTABLISHED_LANGUAGE_STRINGS, ...DRAFT_LANGUAGE_STRINGS].filter((l) => isPatientLanguageSwitchedOn(l));
}

// Helper function to convert Languages enum to LanguageString
export function languageEnumToString(lang: Languages | string): LanguageString {
  // A language switched off (D23) is read as English.
  if (!isPatientLanguageSwitchedOn(String(lang))) return "English";
  switch (lang) {
    case Languages.ENGLISH:
    case "English":
      return "English";
    case Languages.ARABIC:
    case "Arabic":
      return "Arabic";
    case Languages.FARSI:
    case "Farsi":
      return "Farsi";
    case Languages.PASHTO:
    case "Pashto":
      return "Pashto";
    case Languages.TURKISH:
    case "Turkish":
      return "Turkish";
    case Languages.URDU:
    case "Urdu":
      return "Urdu";
    case Languages.SPANISH:
    case "Spanish":
      return "Spanish";
    case Languages.FRENCH:
    case "French":
      return "French";
    case Languages.GERMAN:
    case "German":
      // A draft: read as English until the server switches it on.
      return isPatientLanguageSwitchedOn("German") ? "German" : "English";
    default:
      return "English";
  }
}

// Helper function to convert LanguageString to Languages enum
export function stringToLanguageEnum(lang: LanguageString): Languages {
  switch (lang) {
    case "English":
      return Languages.ENGLISH;
    case "Arabic":
      return Languages.ARABIC;
    case "Farsi":
      return Languages.FARSI;
    case "Pashto":
      return Languages.PASHTO;
    case "Turkish":
      return Languages.TURKISH;
    case "Urdu":
      return Languages.URDU;
    case "Spanish":
      return Languages.SPANISH;
    case "French":
      return Languages.FRENCH;
    case "German":
      return Languages.GERMAN;
    default:
      return Languages.ENGLISH;
  }
}

export function getLanguageOptions(currentLanguage: LanguageString) {
  switch (currentLanguage) {
    case "Arabic":
      return LanguagesListArabic;
    case "Farsi":
      return LanguagesListFarsi;
    case "Pashto":
      return LanguagesListPashto;
    default:
      return LanguagesList;
  }
}

// Get country options based on current language
export function getCountryOptions(currentLanguage: string | LanguageString) {
  // Convert any string to a valid LanguageString
  const safeLanguage = languageEnumToString(currentLanguage);
  const filterCountries = (list: string[]) =>
    list.filter((country) => country !== "Yemen" && country !== "Syria");

  switch (safeLanguage) {
    case "Arabic":
      return filterCountries(CountriesListArabic);
    case "Farsi":
      return filterCountries(CountriesListFarsi);
    case "Pashto":
      return filterCountries(CountriesListPashto);
    default:
      return filterCountries(CountriesList);
  }
}

// Type for the translations object
type TranslationsType = {
  language: Record<LanguageString, string>;
  firstName: Record<LanguageString, string>;
  lastName: Record<LanguageString, string>;
  dob: Record<LanguageString, string>;
  phone: Record<LanguageString, string>;
  country: Record<LanguageString, string>;
  city: Record<LanguageString, string>;
  chiefComplaint: Record<LanguageString, string>;
  genderPreference: {
    label: Record<LanguageString, string>;
    /** The words the form shows for the three choices. */
    options: Record<LanguageString, string[]>;
    /** The word saved for each choice (patients.gender_preference), in the same order. */
    savedAs: Record<LanguageString, string[]>;
  };
  currentMedications: {
    label: Record<LanguageString, string>;
    options: Record<LanguageString, string[]>;
    itemPlaceholder: Record<LanguageString, string>;
    addAnother: Record<LanguageString, string>;
  };
  allergies: {
    label: Record<LanguageString, string>;
    options: Record<LanguageString, string[]>;
    itemPlaceholder: Record<LanguageString, string>;
    addAnother: Record<LanguageString, string>;
  };
  removeEntry: Record<LanguageString, string>;
  heightWeight: {
    label: Record<LanguageString, string>;
    height: Record<LanguageString, string>;
    weight: Record<LanguageString, string>;
    units: Record<LanguageString, string>;
    invalid: Record<LanguageString, string>;
  };
  isPatient: Record<LanguageString, string>;
  patientRelation: Record<LanguageString, string>;
  submitting: Record<LanguageString, string[]>;
  loading: Record<LanguageString, string>;
  submittedMessage: Record<LanguageString, string>;
  header: Record<LanguageString, string>;
  languageButtons: Record<LanguageString, string>;
};

export const translations: TranslationsType = {
  language: {
    English: "Language",
    Arabic: "اللغة",
    Farsi: "زبان",
    Pashto: "ژبه",
    Turkish: "Dil",
    Urdu: "زبان",
    Spanish: "Idioma",
    French: "Langue",
    German: "Sprache",
  },
  firstName: {
    English: "First Name",
    Arabic: "الاسم الأول",
    Farsi: "نام:",
    Pashto: "لومړی نوم:",
    Turkish: "Ad",
    Urdu: "پہلا نام",
    Spanish: "Nombre",
    French: "Prénom",
    German: "Vorname",
  },
  lastName: {
    English: "Last Name",
    Arabic: "اسم العائلة",
    Farsi: "نام خانوادگی:",
    Pashto: "تخلص:",
    Turkish: "Soyadı",
    Urdu: "آخری نام",
    Spanish: "Apellido",
    French: "Nom de famille",
    German: "Nachname",
  },
  // The field is a date entry. Arabic said "age" here until this wording, taken from the
  // prescription page's table (patient-rx-translations.ts), replaced it; Farsi and Pashto still
  // do, until someone confirms their correction (translations-to-confirm.md).
  dob: {
    English: "Date of Birth",
    Arabic: "تاريخ الميلاد",
    Farsi: "سن:",
    Pashto: "عمر:",
    Turkish: "Doğum Tarihi",
    Urdu: "تاریخ پیدائش",
    Spanish: "Fecha de nacimiento",
    French: "Date de naissance",
    German: "Geburtsdatum",
  },
  phone: {
    English: "Phone Number",
    Arabic: "رقم الهاتف",
    Farsi: "شماره تلفن:",
    Pashto: "د تلیفون شمیره:",
    Turkish: "Telefon Numarası",
    Urdu: "فون نمبر",
    Spanish: "Número de teléfono",
    French: "Numéro de téléphone",
    German: "Telefonnummer",
  },
  country: {
    English: "Country",
    Arabic: "بلد",
    Farsi: "کشور:",
    Pashto: "هیواد:",
    Turkish: "Ülke",
    Urdu: "ملک",
    Spanish: "País",
    French: "Pays",
    German: "Land",
  },
  city: {
    English: "City",
    Arabic: "مدينة",
    Farsi: "شهر:",
    Pashto: "ښار:",
    Turkish: "Şehir",
    Urdu: "شہر",
    Spanish: "Ciudad",
    French: "Ville",
    German: "Stadt",
  },
  chiefComplaint: {
    English: "What is your medical complaint? please provide details.",
    Arabic: "ما هي مشكلتك الطبية؟ يرجى تقديم التفاصيل.",
    Farsi: "مشکل پزشکی شما چیست؟ لطفاً جزئیات را ارائه دهید.",
    Pashto: "ستاسو طبي ستونزه څه ده؟ مهرباني وکړئ تفصيلات وړاندې کړئ.",
    Turkish: "Tıbbi şikayetiniz nedir? Lütfen ayrıntıları veriniz.",
    Urdu: "آپ کی طبی شکایت کیا ہے؟ براہ کرم تفصیلات فراہم کریں.",
    Spanish: "¿Cuál es su queja médica? Por favor, proporcione detalles.",
    French: "Quelle est votre plainte médicale ? Veuillez fournir des détails.",
    German: "Welche gesundheitlichen Beschwerden haben Sie? Bitte beschreiben Sie sie genau.",
  },
  genderPreference: {
    label: {
      English: "Clinician Gender Preference",
      Arabic: "تفضيل جنس الطبيب",
      Farsi: "ترجیح جنسیت پزشک",
      Pashto: "د ډاکټر جنسیت غوره توب",
      Turkish: "Doktor Cinsiyeti Tercihi",
      Urdu: "ڈاکٹر کے جنس کی ترجیح",
      Spanish: "Preferencia de género del médico",
      French: "Préférence de genre du médecin",
      German: "Bevorzugtes Geschlecht der behandelnden Person",
    },
    // The third Arabic choice read "no". Farsi and Pashto still read "none" until someone
    // confirms their correction (translations-to-confirm.md).
    options: {
      English: ["Female", "Male", "No Preference"],
      Arabic: ["أنثى", "ذكر", "بدون تفضيل"],
      Farsi: ["زن", "مرد", "هیچ"],
      Pashto: ["ښځه", "نارینه", "هیڅ"],
      Turkish: ["Kadın", "Erkek", "Tercih Yok"],
      Urdu: ["خاتون", "مرد", "کوئی ترجیح نہیں"],
      Spanish: ["Femenino", "Masculino", "Sin preferencia"],
      French: ["Féminin", "Masculin", "Pas de préférence"],
      German: ["Weiblich", "Männlich", "Keine Präferenz"],
    },
    // The form saves a choice as a word, and these are the words it has always saved. Rows
    // saved earlier hold them and staff screens show them, so correcting a word on screen
    // (options, above) must not change this list.
    savedAs: {
      English: ["Female", "Male", "No Preference"],
      Arabic: ["أنثى", "ذكر", "كلا"],
      Farsi: ["زن", "مرد", "هیچ"],
      Pashto: ["ښځه", "نارینه", "هیڅ"],
      Turkish: ["Kadın", "Erkek", "Tercih Yok"],
      Urdu: ["خاتون", "مرد", "کوئی ترجیح نہیں"],
      Spanish: ["Femenino", "Masculino", "Sin preferencia"],
      French: ["Féminin", "Masculin", "Pas de préférence"],
      German: ["Weiblich", "Männlich", "Keine Präferenz"],
    },
  },
  currentMedications: {
    label: {
      English: "Are you currently taking any medications?",
      Arabic: "هل تتناول أي أدوية حالياً؟",
      Farsi: "آیا در حال حاضر دارویی مصرف می‌کنید؟",
      Pashto: "ایا تاسو اوس مهال کومه درمل کاروئ؟",
      Turkish: "Şu anda herhangi bir ilaç kullanıyor musunuz?",
      Urdu: "کیا آپ فی الحال کوئی دوائی لے رہے ہیں؟",
      Spanish: "¿Está tomando algún medicamento actualmente?",
      French: "Prenez-vous actuellement des médicaments ?",
      German: "Nehmen Sie zurzeit Medikamente?",
    },
    options: {
      English: ["Yes", "No"],
      Arabic: ["نعم", "لا"],
      Farsi: ["بله", "خیر"],
      Pashto: ["هو", "نه"],
      Turkish: ["Evet", "Hayır"],
      Urdu: ["ہاں", "نہیں"],
      Spanish: ["Sí", "No"],
      French: ["Oui", "Non"],
      German: ["Ja", "Nein"],
    },
    // One entry per medicine (OpenEMR plan P1-C). Non-English strings need a check.
    itemPlaceholder: {
      English: "Medicine name",
      Arabic: "اسم الدواء",
      Farsi: "نام دارو",
      Pashto: "د درمل نوم",
      Turkish: "İlaç adı",
      Urdu: "دوائی کا نام",
      Spanish: "Nombre del medicamento",
      French: "Nom du médicament",
      German: "Name des Medikaments",
    },
    addAnother: {
      English: "Add another medicine",
      Arabic: "إضافة دواء آخر",
      Farsi: "افزودن داروی دیگر",
      Pashto: "بل درمل اضافه کړئ",
      Turkish: "Başka bir ilaç ekle",
      Urdu: "ایک اور دوائی شامل کریں",
      Spanish: "Añadir otro medicamento",
      French: "Ajouter un autre médicament",
      German: "Weiteres Medikament hinzufügen",
    },
  },
  allergies: {
    label: {
      English: "Do you have any allergies?",
      Arabic: "هل لديك أي حساسية؟",
      Farsi: "آیا آلرژی دارید؟",
      Pashto: "ایا تاسو کومه الرجي لرئ؟",
      Turkish: "Herhangi bir alerjiniz var mı?",
      Urdu: "کیا آپ کو کوئی الرجی ہے؟",
      Spanish: "¿Tiene alguna alergia?",
      French: "Avez-vous des allergies ?",
      German: "Haben Sie Allergien?",
    },
    options: {
      English: ["Yes", "No allergies"],
      Arabic: ["نعم", "لا حساسية"],
      Farsi: ["بله", "بدون آلرژی"],
      Pashto: ["هو", "الرجي نشته"],
      Turkish: ["Evet", "Alerjim yok"],
      Urdu: ["ہاں", "کوئی الرجی نہیں"],
      Spanish: ["Sí", "Sin alergias"],
      French: ["Oui", "Pas d'allergies"],
      German: ["Ja", "Keine Allergien"],
    },
    // One entry per allergy (OpenEMR plan P1-C). Non-English strings need a check.
    itemPlaceholder: {
      English: "What are you allergic to?",
      Arabic: "ما الذي لديك حساسية منه؟",
      Farsi: "به چه چیزی آلرژی دارید؟",
      Pashto: "تاسو له څه شي سره الرجي لرئ؟",
      Turkish: "Neye alerjiniz var?",
      Urdu: "آپ کو کس چیز سے الرجی ہے؟",
      Spanish: "¿A qué es alérgico?",
      French: "À quoi êtes-vous allergique ?",
      German: "Wogegen sind Sie allergisch?",
    },
    addAnother: {
      English: "Add another allergy",
      Arabic: "إضافة حساسية أخرى",
      Farsi: "افزودن آلرژی دیگر",
      Pashto: "بله الرجي اضافه کړئ",
      Turkish: "Başka bir alerji ekle",
      Urdu: "ایک اور الرجی شامل کریں",
      Spanish: "Añadir otra alergia",
      French: "Ajouter une autre allergie",
      German: "Weitere Allergie hinzufügen",
    },
  },
  // Button that removes one entry from a list (P1-C). Non-English strings need a check.
  // Height and weight with a units switch (Q74). Non-English strings need a check.
  heightWeight: {
    label: {
      English: "Height and weight (optional)",
      Arabic: "الطول والوزن (اختياري)",
      Farsi: "قد و وزن (اختیاری)",
      Pashto: "قد او وزن (اختیاري)",
      Turkish: "Boy ve kilo (isteğe bağlı)",
      Urdu: "قد اور وزن (اختیاری)",
      Spanish: "Estatura y peso (opcional)",
      French: "Taille et poids (facultatif)",
      German: "Größe und Gewicht (optional)",
    },
    height: {
      English: "Height",
      Arabic: "الطول",
      Farsi: "قد",
      Pashto: "قد",
      Turkish: "Boy",
      Urdu: "قد",
      Spanish: "Estatura",
      French: "Taille",
      German: "Größe",
    },
    weight: {
      English: "Weight",
      Arabic: "الوزن",
      Farsi: "وزن",
      Pashto: "وزن",
      Turkish: "Kilo",
      Urdu: "وزن",
      Spanish: "Peso",
      French: "Poids",
      German: "Gewicht",
    },
    units: {
      English: "Units",
      Arabic: "الوحدات",
      Farsi: "واحدها",
      Pashto: "واحدونه",
      Turkish: "Birimler",
      Urdu: "اکائیاں",
      Spanish: "Unidades",
      French: "Unités",
      German: "Einheiten",
    },
    invalid: {
      English: "Enter a number above zero",
      Arabic: "أدخل رقمًا أكبر من صفر",
      Farsi: "عددی بزرگ‌تر از صفر وارد کنید",
      Pashto: "له صفر څخه لوی عدد ولیکئ",
      Turkish: "Sıfırdan büyük bir sayı girin",
      Urdu: "صفر سے بڑا عدد درج کریں",
      Spanish: "Introduzca un número mayor que cero",
      French: "Saisissez un nombre supérieur à zéro",
      German: "Geben Sie eine Zahl über null ein",
    },
  },
  removeEntry: {
    English: "Remove",
    Arabic: "إزالة",
    Farsi: "حذف",
    Pashto: "لرې کول",
    Turkish: "Kaldır",
    Urdu: "ہٹائیں",
    Spanish: "Quitar",
    French: "Retirer",
    German: "Entfernen",
  },
  isPatient: {
    English: "I confirm I am filling this form out on my own.",
    Arabic: "أؤكد أنني أملأ هذا النموذج بنفسي.",
    Farsi: "من تأیید می‌کنم که این فرم را به‌تنهایی پر می‌کنم.",
    Pashto: "زه تاییدوم چې زه دا فورم په خپل سر ډکوم.",
    Turkish: "Bu formu kendim doldurduğumu onaylıyorum.",
    Urdu: "میں تصدیق کرتا ہوں کہ میں یہ فارم اپنی طرف سے بھر رہا ہوں.",
    Spanish: "Confirmo que estoy llenando este formulario por mi cuenta.",
    French: "Je confirme que je remplis ce formulaire de mon propre chef.",
    German: "Ich bestätige, dass ich dieses Formular für mich selbst ausfülle.",
  },
  patientRelation: {
    English: "What is your relation to the patient?",
    Arabic: "ما هي علاقتك بالمريض؟",
    Farsi: "نسبت شما با بیمار چیست؟",
    Pashto: "ستاسو د ناروغ سره څه اړیکه ده؟",
    Turkish: "Hastayla ilişkiniz nedir?",
    Urdu: "آپ کا مریض کے ساتھ کیا رشتہ ہے؟",
    Spanish: "¿Cuál es su relación con el paciente?",
    French: "Quelle est votre relation avec le patient ?",
    German: "In welcher Beziehung stehen Sie zur Patientin oder zum Patienten?",
  },
  submitting: {
    English: ["Submit New Patient", "Submitting..."],
    Arabic: ["إرسال مريض جديد", "تقديم"],
    Farsi: ["ارائه بیمار جدید", "ارائه"],
    Pashto: ["نوی ناروغ وسپاري", "سپارل"],
    Turkish: ["Yeni Hastayı Gönder", "Gönderiliyor..."],
    Urdu: ["نئے مریض کو جمع کرائیں", "جمع کیا جا رہا ہے..."],
    Spanish: ["Enviar Nuevo Paciente", "Enviando..."],
    French: ["Soumettre un nouveau patient", "Soumission en cours..."],
    German: ["Anmeldung absenden", "Wird gesendet..."],
  },
  loading: {
    English: "Loading patient data...",
    Arabic: "تحميل بيانات المريض...",
    Farsi: "در حال بارگیری اطلاعات بیمار...",
    Pashto: "د ناروغ معلومات لوډ کیږي...",
    Turkish: "Hasta verileri yükleniyor...",
    Urdu: "مریض کا ڈیٹا لوڈ ہو رہا ہے...",
    Spanish: "Cargando datos del paciente...",
    French: "Chargement des données du patient...",
    German: "Patientendaten werden geladen...",
  },
  // New addition from SubmittedPatientView.tsx
  submittedMessage: {
    English:
      "Thanks for submitting. Please wait for our team to review your info.",
    Arabic: "شكرا على التقديم. يرجى الانتظار حتى يراجع فريقنا معلوماتك.",
    Farsi:
      "با تشکر از ارسال. لطفاً منتظر بمانید تا تیم ما اطلاعات شما را بررسی کند.",
    Pashto:
      "د سپارلو لپاره مننه. مهرباني وکړئ صبر وکړئ چې زموږ ټیم ستاسو معلومات وګوري.",
    Turkish:
      "Gönderdiğiniz için teşekkürler. Lütfen ekibimizin bilgilerinizi incelemesini bekleyin.",
    Urdu: "جمع کرانے کا شکریہ. براہ کرم ہماری ٹیم کو آپ کی معلومات کا جائزہ لینے کا انتظار کریں.",
    Spanish:
      "Gracias por enviar. Por favor, espere a que nuestro equipo revise su información.",
    French:
      "Merci de l'avoir soumis. Veuillez attendre que notre équipe examine vos informations.",
    German: "Vielen Dank für Ihre Angaben. Bitte warten Sie, bis unser Team Ihre Daten geprüft hat.",
  },
  // New addition from TelegramPatientFormContainer.tsx
  header: {
    English: "Patient Information Form",
    Arabic: "نموذج معلومات المريض",
    Farsi: "فرم اطلاعات بیمار",
    Pashto: "د ناروغ د معلوماتو فورم",
    Turkish: "Hasta Bilgi Formu",
    Urdu: "مریض کی معلومات فارم",
    Spanish: "Formulario de Información del Paciente",
    French: "Formulaire d'information du patient",
    German: "Patientenformular",
  },
  languageButtons: {
    English: "English",
    Arabic: "العربية",
    Farsi: "فارسی",
    Pashto: "پښتو",
    Turkish: "Türkçe",
    Urdu: "اردو",
    Spanish: "Español",
    French: "Français",
    German: "Deutsch",
  },
};

// Helper function to safely get translation
export function getTranslation(
  section: keyof TranslationsType,
  language: string | LanguageString,
): string | string[] {
  const safeLanguage = languageEnumToString(language);
  const translationSection = translations[section] as Record<
    LanguageString,
    string | string[]
  >;
  return translationSection[safeLanguage] || translationSection.English;
}
