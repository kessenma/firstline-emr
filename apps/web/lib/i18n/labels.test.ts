// apps/web/lib/i18n/labels.test.ts
//
// The label functions (labels.ts): every word of the lists they serve is marked, a stored value
// is never changed, and with no catalog loaded (every test) the English comes back as written.
import { describe, expect, test } from "bun:test";
import { createI18n, setActiveI18n } from "@firstline/shared/i18n";
import { KIND_COPY, SEVERITY_LABELS, sourceLabel } from "@firstline/shared/clinical";
import { ACCOUNT_TYPE_WORDS, PATIENT_PRIORITY_VALUES, PATIENT_STATUS_VALUES } from "@firstline/shared/patient";
import { CARE_TEAM_SCOPES, VIEW_MODES } from "@firstline/shared/patient-dashboard";
import { VITAL_SIGNS } from "@firstline/shared/visits";
import { PATIENT_LANGUAGES } from "@firstline/shared/org";
import { CLASS_LABELS, STATUS_LABELS } from "@/components/patient-chart/visits/visitsHelpers";
import {
  ADDITIONAL_FIELD_KEYS,
  EXPORT_SECTION_LABELS,
  PATIENT_DETAIL_FIELD_KEYS,
  labelForExportField,
} from "@/components/patient-chart/export/exportOptions";
import { TRANSCRIPT_NOTICE, noteSections, noteTitle } from "@/lib/fhir/notes/renderText";
import { ADMIN_CATEGORY_LABELS } from "@firstline/shared/admin";
import { DEFAULT_ROLE_THEME, roleThemes } from "@firstline/shared/theme";
import {
  CHART_LIST_CONTEXT,
  LIST_CONTEXT,
  SEVERITY_CONTEXT,
  VISIT_CONTEXT,
  accountTypeLabel,
  isMarkedLabel,
  patientLanguageLabel,
  patientStatusLabel,
  priorityLabel,
  shown,
  shownKindCopy,
} from "./labels";

// German, marked here already, becomes a patient language with the German patient side (plan PR 9).
const ALL_PATIENT_LANGUAGES = [...PATIENT_LANGUAGES, "German"] as const;

const NOTE_TYPES = ["procedure", "subjective", "blank", "triage", "patient_call"];
const CODES = [{ code: "S82.201A", description: "Fracture of shaft of right tibia" }];
/** One note of each kind with every part filled, so that every heading is printed. */
const NOTE_SAMPLES = [
  {
    noteType: "procedure",
    content: {
      procedureName: "a", attendingPhysician: "b", diagnosis: "c", icd10Codes: CODES, cptCodes: CODES, notes: "d", plan: "e",
    },
  },
  {
    noteType: "subjective",
    content: { subjective: "a", objective: "b", assessment: "c", plan: "d", icd10Codes: CODES, cptCodes: CODES },
  },
  { noteType: "blank", content: { noteField: "a" } },
  { noteType: "triage", content: { triageDetails: "a" } },
  {
    noteType: "patient_call",
    content: {
      languageSupported: false, mode: "live", summary: "a", segments: [{ speaker: "doctor", startMs: 0, text: "b" }],
    },
  },
];

/** Never given a row by the tool: names that are the same in every language. */
const SAME_EVERYWHERE = new Set(["SpO2", "BMI"]);

describe("every word of the lists is marked", () => {
  const lists: Array<[string, readonly string[], string | undefined]> = [
    ["account types", Object.values(ACCOUNT_TYPE_WORDS), undefined],
    ["patient status", [...PATIENT_STATUS_VALUES], undefined],
    ["patient priority", [...PATIENT_PRIORITY_VALUES], undefined],
    ["which patients", VIEW_MODES.map((m) => m.label), LIST_CONTEXT],
    ["whose cases", CARE_TEAM_SCOPES.map((s) => s.label), LIST_CONTEXT],
    [
      "chart lists",
      Object.values(KIND_COPY).flatMap((copy) => Object.values(copy).filter((v): v is string => typeof v === "string")),
      CHART_LIST_CONTEXT,
    ],
    ["allergy severity", Object.values(SEVERITY_LABELS), SEVERITY_CONTEXT],
    ["where a row came from", ["legacy_text", "patient", "import"].map((s) => sourceLabel(s as never) as string), undefined],
    ["visit class", Object.values(CLASS_LABELS), VISIT_CONTEXT],
    ["visit status", Object.values(STATUS_LABELS), VISIT_CONTEXT],
    ["vital signs", Object.values(VITAL_SIGNS).map((v) => v.label).filter((l) => !SAME_EVERYWHERE.has(l)), undefined],
    ["patient languages", [...ALL_PATIENT_LANGUAGES], undefined],
    ["admin groups", Object.values(ADMIN_CATEGORY_LABELS), undefined],
    [
      "account types, short name and what they do",
      [...Object.values(roleThemes), DEFAULT_ROLE_THEME].flatMap((r) => [r.label, r.description]),
      undefined,
    ],
    ["export parts", Object.values(EXPORT_SECTION_LABELS), undefined],
    ["export fields", [...PATIENT_DETAIL_FIELD_KEYS, ...ADDITIONAL_FIELD_KEYS].map(labelForExportField), undefined],
    ["note titles", [...NOTE_TYPES, "another"].map(noteTitle).concat(TRANSCRIPT_NOTICE), undefined],
    ["note headings", NOTE_SAMPLES.flatMap((n) => noteSections(n as never).map((s) => s.heading)), undefined],
  ];
  for (const [name, words, context] of lists) {
    test(name, () => {
      expect(words.length).toBeGreaterThan(0);
      expect(words.filter((w) => !isMarkedLabel(w, context))).toEqual([]);
    });
  }
});

describe("English, as in every test", () => {
  test("a stored value reads as it is stored", () => {
    for (const status of PATIENT_STATUS_VALUES) expect(patientStatusLabel(status)).toBe(status);
    for (const priority of PATIENT_PRIORITY_VALUES) expect(priorityLabel(priority)).toBe(priority);
    expect(accountTypeLabel("Clinician")).toBe("Clinician");
    for (const language of ALL_PATIENT_LANGUAGES) expect(patientLanguageLabel(language)).toBe(language);
    expect(patientLanguageLabel("Dari, typed by hand")).toBe("Dari, typed by hand");
    expect(patientLanguageLabel(null)).toBeNull();
  });

  test("the chart list words are the shared object itself", () => {
    expect(shownKindCopy("problem")).toBe(KIND_COPY.problem);
    expect(shownKindCopy("medication")).toBe(KIND_COPY.medication);
  });

  test("text that is not a label comes back untouched, braces and all", () => {
    expect(shown("Serum {x} level")).toBe("Serum {x} level");
    expect(shown("It's fine")).toBe("It's fine");
    expect(shown(null)).toBeNull();
    expect(shown("Home")).toBe("Home");
  });
});

describe("with a catalog", () => {
  const catalog = {
    "Pre-Op / Cleared": "S1",
    "Urgent": "P1",
    "Home\u241fvisit": "V1",
    "Problems\u241fchart list": "L1",
    "problem\u241fchart list": "l1",
    "Mark resolved\u241fchart list": "M1",
  };

  test("the word changes, the stored value does not", () => {
    setActiveI18n(createI18n("de", catalog));
    try {
      const stored = "Pre-Op / Cleared";
      expect(patientStatusLabel(stored)).toBe("S1");
      expect(stored).toBe("Pre-Op / Cleared");
      expect(priorityLabel("Urgent")).toBe("P1");
      // no row yet: the English
      expect(priorityLabel("Routine")).toBe("Routine");
      // the same English word in another meaning is another row
      expect(shown("Home", VISIT_CONTEXT)).toBe("V1");
      expect(shown("Home")).toBe("Home");
      const copy = shownKindCopy("problem");
      expect(copy.title).toBe("L1");
      expect(copy.noun).toBe("l1");
      expect(copy.markInactive).toBe("M1");
      expect(copy.endDateLabel).toBe("Resolved");
      expect(shownKindCopy("problem")).toBe(copy);
      expect(KIND_COPY.problem.title).toBe("Problems");
    } finally {
      setActiveI18n(null);
    }
  });

  test("data is not looked up, whatever the catalog holds", () => {
    setActiveI18n(createI18n("de", { "Aspirin": "WRONG", "Serum {x} level": "WRONG" }));
    try {
      expect(shown("Aspirin")).toBe("Aspirin");
      expect(shown("Serum {x} level")).toBe("Serum {x} level");
    } finally {
      setActiveI18n(null);
    }
  });
});
