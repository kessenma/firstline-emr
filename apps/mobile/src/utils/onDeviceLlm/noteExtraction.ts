// apps/mobile/src/utils/onDeviceLlm/noteExtraction.ts
// Docs: https://docs.firstline.care/clinicians/mobile-app/notifications-calls-dictation/
// The Smart tab's job for the on-phone note model: one dictation sorted into procedure name,
// diagnosis, notes and plan (board voice-tinyasr Q13: extraction only, proofreading stays off).
// Pure: the prompt (the one measured in spikes/tinyasr-voice/research/note-llms.md, one user
// message, plus the same-language sentence that took Gemma 4 E2B from 72 % to 100 % of answers in
// the transcript's language) and the reading of the answer with the JSON repair the app used
// before. The schema is also forced by the runtime (LiteRT-LM constrained decoding). When the
// answer can't be read, the caller shows the transcript instead; nothing is saved without a tap.

import { jsonrepair } from 'jsonrepair';
import { Validator } from 'jsonschema';
import { EXTRACTION_SYSTEM_PROMPT, PROCEDURE_NOTE_SCHEMA } from '../../components/patient-chart/notes/voice-dictation/constants';
import type { DictationResult } from '../../components/patient-chart/notes/voice-dictation/useVoiceDictation';

/** react-native-executorch's structured-output instruction, word for word (what was measured). */
export function structuredOutputInstruction(schema: object): string {
  return `The output should be formatted as a JSON instance that conforms to the JSON schema below.

As an example, for the schema {"properties": {"foo": {"title": "Foo", "description": "a list of strings", "type": "array", "items": {"type": "string"}}}, "required": ["foo"]}
the object {"foo": ["bar", "baz"]} is a well-formatted instance of the schema. The object {"properties": {"foo": ["bar", "baz"]}} is not well-formatted.

Here is the output schema:
${JSON.stringify(schema)}
`;
}

/** The one user message sent to the model. */
export function extractionPrompt(transcript: string): string {
  return [
    EXTRACTION_SYSTEM_PROMPT,
    '',
    'Transcript:',
    transcript.trim(),
    '',
    structuredOutputInstruction(PROCEDURE_NOTE_SCHEMA),
  ].join('\n');
}

/** The schema as the runtime's constrained decoder takes it. */
export function extractionSchemaJson(): string {
  return JSON.stringify(PROCEDURE_NOTE_SCHEMA);
}

/**
 * Longest transcript sent to the model, in characters. The engine opens with a 4,096-token
 * context; the prompt takes about 300 tokens and the answer up to 1,024, so about 2,700 tokens are
 * left for the transcript. Arabic-script text runs near one token per 2-3 characters.
 */
export const MAX_TRANSCRIPT_CHARS = 6000;

/** Tokens the model may write (the longest measured answer was 235). */
export const MAX_ANSWER_TOKENS = 1024;

export function transcriptFits(transcript: string): boolean {
  const t = transcript.trim();
  return t.length > 0 && t.length <= MAX_TRANSCRIPT_CHARS;
}

function extractBetweenBrackets(text: string): string {
  const start = text.search(/[{[]/);
  if (start < 0) throw new Error("Couldn't find JSON in text");
  const open = text[start];
  const close = open === '{' ? '}' : ']';
  const end = text.lastIndexOf(close);
  // A cut-off answer (no closing brace) goes to jsonrepair whole, which closes it.
  return end > start ? text.slice(start, end + 1) : text.slice(start);
}

const FIELDS = ['procedureName', 'diagnosis', 'notes', 'plan'] as const;

/**
 * The model's answer as note fields, or null when it can't be read (the caller then shows the
 * transcript). Same steps as the app's old reader: cut to the JSON, repair it, check the schema.
 * Empty fields are left out so they don't overwrite what the clinician already typed.
 */
export function parseExtraction(raw: string): DictationResult | null {
  try {
    const parsed = JSON.parse(jsonrepair(extractBetweenBrackets(raw))) as unknown;
    const check = new Validator().validate(parsed, PROCEDURE_NOTE_SCHEMA);
    if (!check.valid || !parsed || typeof parsed !== 'object') return null;
    const out: DictationResult = {};
    for (const field of FIELDS) {
      const value = (parsed as Record<string, unknown>)[field];
      if (typeof value === 'string' && value.trim()) out[field] = value.trim();
    }
    return Object.keys(out).length > 0 ? out : null;
  } catch {
    return null;
  }
}
