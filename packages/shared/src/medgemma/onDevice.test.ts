// packages/shared/src/medgemma/onDevice.test.ts
import { describe, expect, test } from 'bun:test';
import { getLegalTemplate } from '../legal-content/templates';
import { LOOK_FIRST_MAX_TOKENS, lookFirstSchema, lookFirstSystemPrompt } from './lookFirst';
import {
  HAI_DEF_NOTICE,
  HAI_DEF_TERMS_URL,
  HAI_DEF_USE_RESTRICTIONS,
  MEDGEMMA_ON_DEVICE_MODEL,
  haiDefNoticeFile,
  isApprovedModelSha256,
  lookFirstPrompt,
  readOnDeviceAnswer,
  triageSpecialtyPrompt,
} from './onDevice';
import {
  TRIAGE_SPECIALTY_MAX_TOKENS,
  triageSpecialtyPatientBlock,
  triageSpecialtySchema,
  triageSpecialtySystemPrompt,
  type TriageSpecialtyFields,
} from './triageSpecialty';

const fields: TriageSpecialtyFields = {
  complaint: 'ألم في الصدر منذ يومين',
  diagnosis: null,
  diagnosisCategory: null,
  icd10: null,
  ageYears: 54,
  sex: 'Male',
  chronicDiseases: 'Diabetes',
  currentMedicines: 'Metformin',
  allergies: null,
  triageNote: null,
};
const list = ['Cardiology', 'Internal medicine', 'Family medicine'];

describe('on-device prompts are the server\'s', () => {
  test('specialty: same system prompt, patient block, schema and token limit as suggestFor', () => {
    const p = triageSpecialtyPrompt(fields, list, 'telehealth');
    expect(p.request).toBe('triage_specialty');
    expect(p.system).toBe(triageSpecialtySystemPrompt(list, 'telehealth'));
    expect(p.user).toBe(triageSpecialtyPatientBlock(fields));
    expect(p.schema).toEqual(triageSpecialtySchema(list));
    expect(p.maxTokens).toBe(TRIAGE_SPECIALTY_MAX_TOKENS);
  });

  test('look first: same system prompt, patient block, schema and token limit as flagFor', () => {
    const p = lookFirstPrompt(fields);
    expect(p.request).toBe('look_first');
    expect(p.system).toBe(lookFirstSystemPrompt());
    expect(p.user).toBe(triageSpecialtyPatientBlock(fields));
    expect(p.schema).toEqual(lookFirstSchema());
    expect(p.maxTokens).toBe(LOOK_FIRST_MAX_TOKENS);
  });

  test('answers are read with the server\'s readers', () => {
    const s = readOnDeviceAnswer(
      'triage_specialty',
      '{"specialties":["Cardiology","Internal medicine"],"reason":"chest pain","confidence":95}',
      list,
    );
    expect(s.request).toBe('triage_specialty');
    expect(s.answer.state).toBe('suggested');
    expect(readOnDeviceAnswer('look_first', '{"flag":true}', list).answer).toEqual({ state: 'flagged' });
    expect(readOnDeviceAnswer('look_first', 'not json', list).answer).toEqual({ state: 'no_answer' });
  });
});

describe('the approved file', () => {
  test('is the server\'s Q4_K_M GGUF, fingerprint compared case-blind', () => {
    expect(MEDGEMMA_ON_DEVICE_MODEL.file).toBe('medgemma-2-E4B-it-Q4_K_M.gguf');
    expect(MEDGEMMA_ON_DEVICE_MODEL.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(isApprovedModelSha256(MEDGEMMA_ON_DEVICE_MODEL.sha256.toUpperCase())).toBe(true);
    expect(isApprovedModelSha256('0'.repeat(64))).toBe(false);
    expect(isApprovedModelSha256(null)).toBe(false);
  });
});

describe('the HAI-DEF notice and restrictions', () => {
  test('the notice is the terms\' wording, word for word', () => {
    expect(HAI_DEF_NOTICE).toBe(
      'HAI-DEF is provided under and subject to the Health AI Developer Foundations Terms of Use found at ' +
        'https://developers.google.com/health-ai-developer-foundations/terms',
    );
  });

  test('the NOTICE file carries the notice, the file and every restriction', () => {
    const f = haiDefNoticeFile();
    expect(f).toContain(HAI_DEF_NOTICE);
    expect(f).toContain(MEDGEMMA_ON_DEVICE_MODEL.file);
    for (const r of HAI_DEF_USE_RESTRICTIONS) expect(f).toContain(r);
  });

  test('the built-in staff terms carry the restrictions as terms, and the notice', () => {
    const terms = getLegalTemplate('staff_terms', 'English')!.markdown;
    expect(terms).toContain('## MedGemma (Health AI Developer Foundations)');
    expect(terms).toContain(HAI_DEF_NOTICE);
    for (const r of HAI_DEF_USE_RESTRICTIONS) expect(terms).toContain('- ' + r);
  });

  test('the built-in staff privacy policy says what stays on the phone and links the terms', () => {
    const privacy = getLegalTemplate('staff_privacy', 'English')!.markdown;
    expect(privacy).toContain('## 7. MedGemma on your phone');
    expect(privacy).toContain(HAI_DEF_TERMS_URL);
    expect(privacy).toContain('## 9. Contact');
  });
});
