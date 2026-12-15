// apps/web/lib/demo/intakeSamples.ts
//
// "Fill with sample data" on the patient form of a demo
// (docs/features/demo-telegram-plan.md, Phase 2B): a few made-up people per
// language, so one tap leaves the form ready to send.
//
// Everyone here is invented. The family names are the words for "sample",
// "example" and "trial"; the phone numbers are in the range kept for made-up
// numbers (555-01xx, under an area code nobody has). The form has no file or
// photo field, so text is all there is.
//
// Plain data: the form page and the tests both read it. The languages are
// the form's own eight. English is the source.

import type { PatientLanguage } from "@firstline/shared/org";

export type IntakeSampleLanguage = PatientLanguage;

/** The countries the samples live in, by the form's English names. */
export type IntakeSampleCountry = "Egypt" | "Lebanon" | "Afghanistan";

/** The form's three choices for the doctor, in the order it lists them. */
export const SAMPLE_DOCTOR_CHOICES = ["female", "male", "none"] as const;
export type SampleDoctorChoice = (typeof SAMPLE_DOCTOR_CHOICES)[number];

/** What a sample person is in every language. */
interface SamplePerson {
  /** "YYYY-MM-DD" */
  dob: string;
  country: IntakeSampleCountry;
  phone: { countryCode: string; phoneNumber: string };
  doctor: SampleDoctorChoice;
  /** False: a relative fills the form in for the patient. */
  isPatient: boolean;
  /** No allergies at all; the form has a button for that. */
  noAllergies: boolean;
}

/** What is written out per language. */
interface SampleWords {
  firstName: string;
  lastName: string;
  city: string;
  chiefComplaint: string;
  currentMeds: string;
  /** Empty when the person has none. */
  allergies: string;
  /** Empty when the patient fills the form in. */
  patientRelation: string;
}

export interface IntakeSample extends SamplePerson, SampleWords {}

// Three people: an adult with a bad knee, an adult with a stiff shoulder and
// no allergies, and a child whose father fills the form in.
const PEOPLE: readonly SamplePerson[] = [
  {
    dob: "1988-03-14",
    country: "Egypt",
    phone: { countryCode: "+1", phoneNumber: "5555550114" },
    doctor: "none",
    isPatient: true,
    noAllergies: false,
  },
  {
    dob: "1975-11-02",
    country: "Lebanon",
    phone: { countryCode: "+1", phoneNumber: "5555550127" },
    doctor: "female",
    isPatient: true,
    noAllergies: true,
  },
  {
    dob: "2015-06-21",
    country: "Afghanistan",
    phone: { countryCode: "+1", phoneNumber: "5555550163" },
    doctor: "male",
    isPatient: false,
    noAllergies: false,
  },
];

const WORDS: Readonly<Record<IntakeSampleLanguage, readonly SampleWords[]>> = {
  English: [
    {
      firstName: "Alex",
      lastName: "Sample",
      city: "Cairo",
      chiefComplaint:
        "Pain in my right knee for three months. It is worse on stairs and when I stand up.",
      currentMeds: "Ibuprofen 400 mg when the pain is bad",
      allergies: "Penicillin",
      patientRelation: "",
    },
    {
      firstName: "Maya",
      lastName: "Example",
      city: "Beirut",
      chiefComplaint:
        "My left shoulder has been stiff since a fall in June. I cannot lift my arm above my head.",
      currentMeds: "Paracetamol 500 mg, twice a day",
      allergies: "",
      patientRelation: "",
    },
    {
      firstName: "Sam",
      lastName: "Trial",
      city: "Kabul",
      chiefComplaint:
        "My son broke his wrist last year. It healed bent and it hurts when he writes.",
      currentMeds: "Vitamin D drops",
      allergies: "Latex",
      patientRelation: "Father",
    },
  ],
  Arabic: [
    {
      firstName: "سامي",
      lastName: "نموذج",
      city: "القاهرة",
      chiefComplaint: "ألم في ركبتي اليمنى منذ ثلاثة أشهر. يزداد عند صعود الدرج وعند الوقوف.",
      currentMeds: "إيبوبروفين 400 ملغ عند اشتداد الألم",
      allergies: "البنسلين",
      patientRelation: "",
    },
    {
      firstName: "ليلى",
      lastName: "مثال",
      city: "بيروت",
      chiefComplaint: "كتفي الأيسر متيبّس منذ سقوطي في حزيران. لا أستطيع رفع ذراعي فوق رأسي.",
      currentMeds: "باراسيتامول 500 ملغ مرتين يوميًا",
      allergies: "",
      patientRelation: "",
    },
    {
      firstName: "كريم",
      lastName: "تجربة",
      city: "كابول",
      chiefComplaint: "كُسر معصم ابني العام الماضي. التأم بشكل مائل ويؤلمه عند الكتابة.",
      currentMeds: "قطرات فيتامين د",
      allergies: "اللاتكس",
      patientRelation: "الأب",
    },
  ],
  Farsi: [
    {
      firstName: "آرش",
      lastName: "نمونه",
      city: "قاهره",
      chiefComplaint:
        "سه ماه است زانوی راستم درد می‌کند. هنگام بالا رفتن از پله و بلند شدن بدتر می‌شود.",
      currentMeds: "ایبوپروفن 400 میلی‌گرم هنگام درد شدید",
      allergies: "پنی‌سیلین",
      patientRelation: "",
    },
    {
      firstName: "مریم",
      lastName: "مثال",
      city: "بیروت",
      chiefComplaint:
        "از وقتی در خرداد زمین خوردم شانهٔ چپم خشک شده است. نمی‌توانم دستم را بالای سرم ببرم.",
      currentMeds: "استامینوفن 500 میلی‌گرم، دو بار در روز",
      allergies: "",
      patientRelation: "",
    },
    {
      firstName: "امید",
      lastName: "آزمایشی",
      city: "کابل",
      chiefComplaint: "مچ دست پسرم پارسال شکست. کج جوش خورده و هنگام نوشتن درد می‌گیرد.",
      currentMeds: "قطرهٔ ویتامین د",
      allergies: "لاتکس",
      patientRelation: "پدر",
    },
  ],
  Pashto: [
    {
      firstName: "احمد",
      lastName: "بېلګه",
      city: "قاهره",
      chiefComplaint:
        "درې میاشتې کېږي چې ښۍ زنګون مې درد کوي. په زینو ختلو او ودرېدو کې زیاتېږي.",
      currentMeds: "ایبوپروفین 400 ملي ګرامه، کله چې درد زیات وي",
      allergies: "پنسلین",
      patientRelation: "",
    },
    {
      firstName: "زرغونه",
      lastName: "نمونه",
      city: "بیروت",
      chiefComplaint:
        "له هغه وخته چې په جون کې ولوېدم، کیڼه اوږه مې کلکه ده. لاس له سر څخه پورته نه شم کولی.",
      currentMeds: "پاراسیتامول 500 ملي ګرامه، په ورځ کې دوه ځله",
      allergies: "",
      patientRelation: "",
    },
    {
      firstName: "یوسف",
      lastName: "ازمایښتي",
      city: "کابل",
      chiefComplaint: "د زوی مې تېر کال د لاس مړوند مات شو. کوږ روغ شوی او د لیکلو پر وخت درد کوي.",
      currentMeds: "د ویټامین ډي څاڅکي",
      allergies: "لاټکس",
      patientRelation: "پلار",
    },
  ],
  Turkish: [
    {
      firstName: "Deniz",
      lastName: "Örnek",
      city: "Kahire",
      chiefComplaint:
        "Üç aydır sağ dizimde ağrı var. Merdiven çıkarken ve ayağa kalkarken artıyor.",
      currentMeds: "İbuprofen 400 mg, ağrı arttığında",
      allergies: "Penisilin",
      patientRelation: "",
    },
    {
      firstName: "Elif",
      lastName: "Deneme",
      city: "Beyrut",
      chiefComplaint:
        "Haziranda düştüğümden beri sol omzum tutuk. Kolumu başımın üzerine kaldıramıyorum.",
      currentMeds: "Parasetamol 500 mg, günde iki kez",
      allergies: "",
      patientRelation: "",
    },
    {
      firstName: "Can",
      lastName: "Numune",
      city: "Kabil",
      chiefComplaint: "Oğlumun bileği geçen yıl kırıldı. Eğri kaynadı ve yazı yazarken ağrıyor.",
      currentMeds: "D vitamini damlası",
      allergies: "Lateks",
      patientRelation: "Babası",
    },
  ],
  Urdu: [
    {
      firstName: "علی",
      lastName: "نمونہ",
      city: "قاہرہ",
      chiefComplaint:
        "تین ماہ سے میرے دائیں گھٹنے میں درد ہے۔ سیڑھیاں چڑھتے اور کھڑے ہوتے وقت بڑھ جاتا ہے۔",
      currentMeds: "آئبوپروفین 400 ملی گرام، جب درد زیادہ ہو",
      allergies: "پینسلین",
      patientRelation: "",
    },
    {
      firstName: "عائشہ",
      lastName: "مثال",
      city: "بیروت",
      chiefComplaint:
        "جون میں گرنے کے بعد سے میرا بایاں کندھا اکڑا ہوا ہے۔ میں بازو سر سے اوپر نہیں اٹھا سکتی۔",
      currentMeds: "پیراسیٹامول 500 ملی گرام، دن میں دو بار",
      allergies: "",
      patientRelation: "",
    },
    {
      firstName: "حمزہ",
      lastName: "آزمائشی",
      city: "کابل",
      chiefComplaint: "میرے بیٹے کی کلائی پچھلے سال ٹوٹ گئی تھی۔ ٹیڑھی جڑی ہے اور لکھتے وقت درد کرتی ہے۔",
      currentMeds: "وٹامن ڈی کے قطرے",
      allergies: "لیٹیکس",
      patientRelation: "والد",
    },
  ],
  Spanish: [
    {
      firstName: "Lucía",
      lastName: "Ejemplo",
      city: "El Cairo",
      chiefComplaint:
        "Dolor en la rodilla derecha desde hace tres meses. Empeora al subir escaleras y al levantarme.",
      currentMeds: "Ibuprofeno 400 mg cuando el dolor es fuerte",
      allergies: "Penicilina",
      patientRelation: "",
    },
    {
      firstName: "Marta",
      lastName: "Muestra",
      city: "Beirut",
      chiefComplaint:
        "Tengo el hombro izquierdo rígido desde una caída en junio. No puedo levantar el brazo por encima de la cabeza.",
      currentMeds: "Paracetamol 500 mg, dos veces al día",
      allergies: "",
      patientRelation: "",
    },
    {
      firstName: "Diego",
      lastName: "Prueba",
      city: "Kabul",
      chiefComplaint: "Mi hijo se rompió la muñeca el año pasado. Soldó torcida y le duele al escribir.",
      currentMeds: "Gotas de vitamina D",
      allergies: "Látex",
      patientRelation: "Padre",
    },
  ],
  French: [
    {
      firstName: "Camille",
      lastName: "Exemple",
      city: "Le Caire",
      chiefComplaint:
        "Douleur au genou droit depuis trois mois. Elle augmente dans les escaliers et quand je me lève.",
      currentMeds: "Ibuprofène 400 mg quand la douleur est forte",
      allergies: "Pénicilline",
      patientRelation: "",
    },
    {
      firstName: "Louise",
      lastName: "Modèle",
      city: "Beyrouth",
      chiefComplaint:
        "Mon épaule gauche est raide depuis une chute en juin. Je ne peux pas lever le bras au-dessus de la tête.",
      currentMeds: "Paracétamol 500 mg, deux fois par jour",
      allergies: "",
      patientRelation: "",
    },
    {
      firstName: "Hugo",
      lastName: "Essai",
      city: "Kaboul",
      chiefComplaint:
        "Mon fils s'est cassé le poignet l'an dernier. Il s'est ressoudé de travers et lui fait mal quand il écrit.",
      currentMeds: "Gouttes de vitamine D",
      allergies: "Latex",
      patientRelation: "Père",
    },
  ],
};

/** The made-up people for a language, in a fixed order. */
export function intakeSamples(language: IntakeSampleLanguage): IntakeSample[] {
  return WORDS[language].map((words, i) => ({ ...PEOPLE[i], ...words }));
}

/**
 * The person for the nth tap on the button: taps walk through the people in
 * order and start again, so a second tap never repeats the first.
 */
export function intakeSampleForTap(language: IntakeSampleLanguage, tap: number): IntakeSample {
  const people = intakeSamples(language);
  const index = ((Math.trunc(tap) % people.length) + people.length) % people.length;
  return people[index];
}
