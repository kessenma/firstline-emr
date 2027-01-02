// packages/shared/src/medgemma/visit-notes/prompt.ts
// Docs: https://docs.firstline.care/admin/visit-notes/
//
// What MedGemma is asked when it drafts a SOAP note from a visit transcript, on the phone
// (docs/features/medgemma/visit-notes.md, V5 and V6). The wording is the spike's
// (spikes/visit-notes-on-phone/run.py, --compact), which kept every key fact with nothing made up
// on four made-up visits. Change it only with the eval script beside the fixtures
// (packages/shared/scripts/visit-notes-eval.ts) and raise VISIT_NOTE_PROMPT_VERSION.
//
// Two requests per draft: the note, then a short list of what was discussed but not started,
// because the note request dropped those in every spike run (F2). Pure: the phone's runtime sends
// these, with the schema as a forced answer shape (the spike showed the draft is unusable
// without it, F16).

import type { TranscriptSegment } from '../../patient/note-types';

/** Raised whenever a prompt or schema here changes; stored on each draft (`drafted.promptVersion`). */
export const VISIT_NOTE_PROMPT_VERSION = 1;

/** The four SOAP sections, in the order the note shows them. */
export const VISIT_NOTE_SECTIONS = ['subjective', 'objective', 'assessment', 'plan'] as const;
export type VisitNoteSection = (typeof VISIT_NOTE_SECTIONS)[number];

/** Sentences per section, as in the spike. */
export const VISIT_NOTE_SECTION_MAX: Record<VisitNoteSection, number> = {
  subjective: 16,
  objective: 12,
  assessment: 4,
  plan: 20,
};
/** ICD-10-CM suggestions the model may give; checked against the code list afterwards (V7). */
export const VISIT_NOTE_ICD10_MAX = 3;
/** "Discussed, not started" items. */
export const VISIT_NOTE_NOT_STARTED_MAX = 6;
/** The long spike visit (7.5 minutes of talk) needed 964 tokens in this format; room to spare. */
export const VISIT_NOTE_MAX_TOKENS = 3000;
export const VISIT_NOTE_NOT_STARTED_MAX_TOKENS = 512;

export const VISIT_NOTE_SYSTEM_PROMPT = `You write a draft clinical note from a transcript of one visit between a clinician (Doctor) and a patient (Patient).

Rules:
- Use only what is said in the transcript. Never add vital signs, examination findings, doses, diagnoses, tests or plans that nobody said.
- If something was discussed but not decided, or deliberately not started, write that it was not started.
- If a speaker corrects themselves (a side, a dose, a name), use the corrected version only.
- Keep the side (left or right) exactly as said.
- Short plain sentences. No patient names.
- Write the note in English, whatever language the patient speaks.
- Each item is ONE sentence ending with its transcript line numbers in brackets, like: Stop ibuprofen. [7]

Sections:
- subjective: what the patient or family reports: symptoms, history, current medicines, allergies, habits.
- objective: only what the clinician observed, examined or measured during this visit. On a video call that is only what the clinician saw on camera. Empty if nothing was examined.
- assessment: the clinician's stated impression, in the clinician's words.
- plan: what was decided: medicines with dose (and medicines stopped), tests, wound care, advice, follow-up, and when to come back sooner.
- icd10: up to 3 ICD-10-CM codes that fit the assessment, each with its description. Leave empty if unsure.`;

export const VISIT_NOTE_NOT_STARTED_SYSTEM_PROMPT = `You read a transcript of one visit between a clinician (Doctor) and a patient (Patient).

List only what was discussed or considered but deliberately NOT done or NOT started in this visit: a medicine held back or postponed, a procedure not done today, a test or referral left for later, and why if it was said.
- Use only what is said in the transcript.
- Do not list what was decided and started.
- Each item is ONE sentence ending with its transcript line numbers in brackets, like: Antibiotics not started until the photo arrives. [19, 21]
- Write in English. An empty list if there is nothing.`;

const sentenceList = (max: number) => ({ type: 'array', items: { type: 'string' }, maxItems: max });

/** The note's answer shape, forced by the runtime (JSON schema). */
export const VISIT_NOTE_SCHEMA = {
  type: 'object',
  properties: {
    subjective: sentenceList(VISIT_NOTE_SECTION_MAX.subjective),
    objective: sentenceList(VISIT_NOTE_SECTION_MAX.objective),
    assessment: sentenceList(VISIT_NOTE_SECTION_MAX.assessment),
    plan: sentenceList(VISIT_NOTE_SECTION_MAX.plan),
    icd10: {
      type: 'array',
      maxItems: VISIT_NOTE_ICD10_MAX,
      items: {
        type: 'object',
        properties: { code: { type: 'string' }, description: { type: 'string' } },
        required: ['code', 'description'],
      },
    },
  },
  required: ['subjective', 'objective', 'assessment', 'plan', 'icd10'],
} as const;

/** The second request's answer shape. */
export const VISIT_NOTE_NOT_STARTED_SCHEMA = {
  type: 'object',
  properties: { notStarted: sentenceList(VISIT_NOTE_NOT_STARTED_MAX) },
  required: ['notStarted'],
} as const;

/** Only what the prompt needs from a segment: who spoke and what was said. */
export type PromptSegment = Pick<TranscriptSegment, 'speaker' | 'text'>;

/** The transcript as numbered lines, `[1] Doctor: …`. Line numbers are 1-based segment indexes. */
export function visitTranscriptBlock(segments: readonly PromptSegment[]): string {
  return segments
    .map((s, i) => `[${i + 1}] ${s.speaker === 'doctor' ? 'Doctor' : 'Patient'}: ${s.text.replace(/\s+/g, ' ').trim()}`)
    .join('\n');
}

/**
 * The user message for both requests. `setting` says how the visit happened (for a video call
 * from Firstline: "video call, separate audio per side"), because on a call nothing was examined
 * in person.
 */
export function visitNoteUserMessage(setting: string, segments: readonly PromptSegment[]): string {
  return `Setting: ${setting}\n\nTranscript:\n${visitTranscriptBlock(segments)}`;
}

/** The setting line for a Firstline video call: each side is recorded on its own phone. */
export const VIDEO_CALL_SETTING = 'video call, separate audio per side';
