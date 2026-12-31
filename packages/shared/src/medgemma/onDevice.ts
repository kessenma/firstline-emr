// packages/shared/src/medgemma/onDevice.ts
//
// MedGemma on the phone (docs/features/medgemma/on-device-d1.md, phase D1: a TestFlight build
// behind a switch). The one approved file, the Health AI Developer Foundations (HAI-DEF) notice and
// use restrictions every copy must carry, and the requests a phone runs, built by the same
// functions as the server's (triageSpecialty.ts, lookFirst.ts; apps/web/lib/medgemma), so a phone
// and the server send the model the same words. Pure.

import {
  LOOK_FIRST_MAX_TOKENS,
  LOOK_FIRST_REQUEST,
  lookFirstSchema,
  lookFirstSystemPrompt,
  readLookFirstAnswer,
  type LookFirstAnswer,
} from './lookFirst';
import {
  TRIAGE_SPECIALTY_MAX_TOKENS,
  readTriageSpecialtyAnswer,
  triageSpecialtyPatientBlock,
  triageSpecialtySchema,
  triageSpecialtySystemPrompt,
  type TriageService,
  type TriageSpecialtyAnswer,
  type TriageSpecialtyFields,
} from './triageSpecialty';

/**
 * The file a phone may load: the server's own build (OD12: llama.rn runs the server's GGUF), so a
 * phone's answers are the server's. Its sha-256 is the approved fingerprint an imported or shared
 * file is checked against (OD9); it equals the Hugging Face LFS id of the file.
 */
export const MEDGEMMA_ON_DEVICE_MODEL = {
  name: 'MedGemma 2 E4B (4-bit)',
  file: 'medgemma-2-E4B-it-Q4_K_M.gguf',
  bytes: 5_648_984_352,
  sha256: 'dd1faa93f7ad4c163101340870d38a33d16d1006701290d96fc515fe5341da6f',
  source: 'https://huggingface.co/ggml-org/medgemma-2-E4B-it-GGUF',
} as const;

/** The two requests a phone runs in D1 (ODJ1). */
export const ON_DEVICE_REQUESTS = ['triage_specialty', LOOK_FIRST_REQUEST] as const;
export type OnDeviceRequest = (typeof ON_DEVICE_REQUESTS)[number];

/** What the runtime is given for one request: the server's system prompt, patient block and schema. */
export interface OnDevicePrompt {
  request: OnDeviceRequest;
  system: string;
  user: string;
  schema: Record<string, unknown>;
  maxTokens: number;
}

/** The specialty suggestion, as the server builds it (apps/web/lib/medgemma/triageSpecialty.ts suggestFor). */
export function triageSpecialtyPrompt(
  fields: TriageSpecialtyFields,
  specialties: readonly string[],
  service: TriageService,
): OnDevicePrompt {
  return {
    request: 'triage_specialty',
    system: triageSpecialtySystemPrompt(specialties, service),
    user: triageSpecialtyPatientBlock(fields),
    schema: triageSpecialtySchema(specialties),
    maxTokens: TRIAGE_SPECIALTY_MAX_TOKENS,
  };
}

/** The look-first flag, as the server builds it (apps/web/lib/medgemma/lookFirst.ts flagFor). */
export function lookFirstPrompt(fields: TriageSpecialtyFields): OnDevicePrompt {
  return {
    request: LOOK_FIRST_REQUEST,
    system: lookFirstSystemPrompt(),
    user: triageSpecialtyPatientBlock(fields),
    schema: lookFirstSchema(),
    maxTokens: LOOK_FIRST_MAX_TOKENS,
  };
}

export type OnDeviceAnswer =
  | { request: 'triage_specialty'; answer: TriageSpecialtyAnswer }
  | { request: typeof LOOK_FIRST_REQUEST; answer: LookFirstAnswer };

/** Reads the model's text with the server's readers. */
export function readOnDeviceAnswer(
  request: OnDeviceRequest,
  content: string | null | undefined,
  specialties: readonly string[],
): OnDeviceAnswer {
  return request === 'triage_specialty'
    ? { request, answer: readTriageSpecialtyAnswer(content, specialties) }
    : { request, answer: readLookFirstAnswer(content) };
}

/** Lower-case hex, so a fingerprint from any tool compares equal. */
export function isApprovedModelSha256(sha256: string | null | undefined): boolean {
  return typeof sha256 === 'string' && sha256.trim().toLowerCase() === MEDGEMMA_ON_DEVICE_MODEL.sha256;
}

/** The HAI-DEF terms (on-device-e4b.md, "May Firstline host and pass on the file?"). */
export const HAI_DEF_TERMS_URL = 'https://developers.google.com/health-ai-developer-foundations/terms';
export const HAI_DEF_PROHIBITED_USE_URL = 'https://developers.google.com/health-ai-developer-foundations/prohibited-use-policy';

/** The notice text every copy of the file carries (HAI-DEF terms, section 3.1), word for word. */
export const HAI_DEF_NOTICE =
  'HAI-DEF is provided under and subject to the Health AI Developer Foundations Terms of Use found at ' +
  HAI_DEF_TERMS_URL;

/**
 * The use restrictions of section 3.2, in plain words, for the policy pages and the phone's row.
 * The terms themselves are the binding text; these lines point to them.
 */
export const HAI_DEF_USE_RESTRICTIONS: readonly string[] = [
  "Don't use MedGemma for anything Google's Health AI Developer Foundations prohibited use policy forbids.",
  'Don\'t use it in a way that could make a health regulator treat Google as the "manufacturer" of a medical device.',
  "Don't use it to break any law or regulation.",
];

/** The NOTICE file written next to the model on a phone (and with any copy passed on). */
export function haiDefNoticeFile(): string {
  return [
    MEDGEMMA_ON_DEVICE_MODEL.name + ' (' + MEDGEMMA_ON_DEVICE_MODEL.file + ')',
    'From ' + MEDGEMMA_ON_DEVICE_MODEL.source + ', unmodified.',
    '',
    HAI_DEF_NOTICE,
    '',
    'Use restrictions (section 3.2 of the terms):',
    ...HAI_DEF_USE_RESTRICTIONS.map((r) => '- ' + r),
    'Prohibited use policy: ' + HAI_DEF_PROHIBITED_USE_URL,
    '',
  ].join('\n');
}
