// The Smart tab's prompt and the reading of the note model's answer (board voice-tinyasr Q13).

jest.mock('react-native-executorch', () => ({ KOKORO_SMALL: {}, KOKORO_VOICE_AF_HEART: {} }));

import {
  EXTRACTION_SYSTEM_PROMPT,
  PROCEDURE_NOTE_SCHEMA,
} from '../../components/patient-chart/notes/voice-dictation/constants';
import {
  MAX_TRANSCRIPT_CHARS,
  extractionPrompt,
  extractionSchemaJson,
  parseExtraction,
  transcriptFits,
} from '../onDeviceLlm/noteExtraction';

describe('extraction prompt', () => {
  it('carries the same-language sentence measured with Gemma 4 E2B', () => {
    expect(EXTRACTION_SYSTEM_PROMPT).toContain(
      'Write every field in the same language as the transcript. Copy drug names, doses and numbers exactly as dictated.',
    );
  });

  it('is the measured layout: prompt, transcript, the structured-output instruction with the schema', () => {
    const p = extractionPrompt('  ORIF right ankle, cefazolin 2 g.  ');
    const lines = p.split('\n');
    expect(lines[0]).toBe(EXTRACTION_SYSTEM_PROMPT);
    expect(lines[1]).toBe('');
    expect(lines[2]).toBe('Transcript:');
    expect(lines[3]).toBe('ORIF right ankle, cefazolin 2 g.');
    expect(p).toContain('The output should be formatted as a JSON instance that conforms to the JSON schema below.');
    expect(p).toContain(JSON.stringify(PROCEDURE_NOTE_SCHEMA));
    expect(JSON.parse(extractionSchemaJson())).toEqual(PROCEDURE_NOTE_SCHEMA);
  });
});

describe('parseExtraction', () => {
  it('reads a clean answer', () => {
    expect(
      parseExtraction(
        '{"procedureName":"ORIF right ankle","diagnosis":"Bimalleolar fracture","notes":"Plate and screws.","plan":"Cefazolin 2 g IV"}',
      ),
    ).toEqual({
      procedureName: 'ORIF right ankle',
      diagnosis: 'Bimalleolar fracture',
      notes: 'Plate and screws.',
      plan: 'Cefazolin 2 g IV',
    });
  });

  it('repairs like the old reader (text around the JSON) plus a cut-off answer, and keeps Arabic as is', () => {
    const raw = 'Here you go:\n{"procedureName":"تثبيت الكاحل","diagnosis":"كسر","notes":"سيفازولين ٢ غرام","plan":"متابعة"';
    expect(parseExtraction(raw)).toEqual({
      procedureName: 'تثبيت الكاحل',
      diagnosis: 'كسر',
      notes: 'سيفازولين ٢ غرام',
      plan: 'متابعة',
    });
  });

  it('leaves empty fields out, so they never overwrite typed text', () => {
    expect(parseExtraction('{"procedureName":"Washout","diagnosis":"","notes":"  ","plan":"IV antibiotics"}')).toEqual({
      procedureName: 'Washout',
      plan: 'IV antibiotics',
    });
  });

  it('returns null (show the transcript) when nothing can be read', () => {
    expect(parseExtraction('I could not do that.')).toBeNull();
    expect(parseExtraction('{"procedureName": 3, "diagnosis": "x", "notes": "y", "plan": "z"}')).toBeNull();
    expect(parseExtraction('{"procedureName":"","diagnosis":"","notes":"","plan":""}')).toBeNull();
    expect(parseExtraction('')).toBeNull();
  });
});

describe('transcriptFits', () => {
  it('takes a normal dictation and refuses empty or very long ones', () => {
    expect(transcriptFits('ORIF right ankle.')).toBe(true);
    expect(transcriptFits('   ')).toBe(false);
    expect(transcriptFits('a'.repeat(MAX_TRANSCRIPT_CHARS))).toBe(true);
    expect(transcriptFits('a'.repeat(MAX_TRANSCRIPT_CHARS + 1))).toBe(false);
  });
});
