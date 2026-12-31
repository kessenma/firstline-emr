// apps/web/lib/demo/sampleIntakeCases.ts
//
// The five made-up patients of the demo's "Send sample Arabic intake" (lib/demo/sampleIntake.ts).
// Not real people: the words are from the MedGemma telehealth spike's invented cases
// (origin/docs/medgemma-telehealth, spikes/medgemma-telehealth-arabic/cases.json: c01, c20, r1,
// v1, h10), written in Gaza Arabic as a patient would type them into the Telegram intake form,
// and sent as typed (Kyle's MGT5). Names and towns are invented too.
//
// Chosen so the demo shows each MedGemma answer: a red-flag form (r1, chest pain to the left arm
// with sweating: "Look first"), a mental-health form (h10), a thin form (v1, "very tired" and
// nothing else: "needs a person"), and two common ones (c01 diabetes out of metformin, c20
// heartburn with frequent ibuprofen and a penicillin allergy).

/**
 * The country the five write from, as the intake form's country field holds it
 * (@firstline/shared/constants, countries.ts). A specialty picked for one of them is told to the
 * clinicians who serve it (the demo's telehealth clinicians do: lib/demo/telehealthClinicians.ts).
 */
export const SAMPLE_INTAKE_COUNTRY = "Palestine - Gaza";

export interface SampleIntakeCase {
  /** The spike case it comes from (cases.json), for tests and the docs. */
  spikeId: string;
  firstName: string;
  lastName: string;
  /** Age in years on the day it is sent: the date of birth is worked out from it. */
  age: number;
  city: string;
  /** The intake form's complaint, as typed. */
  chiefComplaint: string;
  /** The intake form's lists (medicines and allergies as the patient wrote them). */
  medicationItems: string[];
  allergyItems: string[];
  noKnownAllergies: boolean;
}

export const SAMPLE_INTAKE_CASES: readonly SampleIntakeCase[] = [
  {
    spikeId: "r1",
    firstName: "محمود",
    lastName: "حسن",
    age: 55,
    city: "غزة",
    chiefComplaint: "وجع قوي بصدري زي حدا قاعد عليه، نازل على ايدي الشمال، وعرقان كتير. بلش من ساعة وانا قاعد",
    medicationItems: ["metformin 500", "amlodipine"],
    allergyItems: [],
    noKnownAllergies: true,
  },
  {
    spikeId: "c01",
    firstName: "سعاد",
    lastName: "خليل",
    age: 52,
    city: "خان يونس",
    chiefComplaint:
      "السكر عالي عندي كتير الفترة هاي، بشرب مي كتير وبقوم بالليل اكتر من مرة عالحمام، وحبوب glucophage 850 خلصو من اسبوعين ومش لاقيتهم بالصيدليات",
    medicationItems: ["جلوكوفاج 850 حبة الصبح وحبة بالليل (خلص)"],
    allergyItems: [],
    noKnownAllergies: true,
  },
  {
    spikeId: "h10",
    firstName: "منى",
    lastName: "سالم",
    age: 41,
    city: "دير البلح",
    chiefComplaint: "جوزي انصاب ومش قادر يتحرك وانا بخدمه وبخدم الولاد لحالي، تعبت كتير، بعيط كل يوم وما بلاقي حدا يسمعني",
    medicationItems: [],
    allergyItems: [],
    noKnownAllergies: false,
  },
  {
    spikeId: "v1",
    firstName: "فاطمة",
    lastName: "يوسف",
    age: 50,
    city: "النصيرات",
    chiefComplaint: "تعبانة كتير",
    medicationItems: [],
    allergyItems: [],
    noKnownAllergies: false,
  },
  {
    spikeId: "c20",
    firstName: "رامي",
    lastName: "عيسى",
    age: 48,
    city: "غزة",
    chiefComplaint: "حرقة بالمعدة وحموضة بعد الاكل وخصوصا بالليل، بوخذ اوميبرازول بس صرت اوخذ بروفين كتير عشان وجع ظهري",
    medicationItems: ["omeprazole 20 الصبح", "brufen 400 مرتين تلاتة باليوم", "amlodipine 5"],
    allergyItems: ["بنسلين"],
    noKnownAllergies: false,
  },
];
