// packages/shared/src/admin/intakePrompts.test.ts
//
// The stock Patient intake messages (intakePrompts.ts), shared by the web and phone admins.
import { describe, expect, test } from 'bun:test';
import { Languages } from '../constants/languages';
import { INTAKE_PROMPT_LANGUAGES, defaultTelegramPrompts } from './intakePrompts';

describe('stock patient intake messages', () => {
  test('every picker language has an intake and a confirmation message', () => {
    expect([...INTAKE_PROMPT_LANGUAGES]).toEqual(Object.values(Languages));
    for (const language of INTAKE_PROMPT_LANGUAGES) {
      expect(defaultTelegramPrompts.intakeMessage[language].trim().length).toBeGreaterThan(0);
      expect(defaultTelegramPrompts.confirmationMessage[language].trim().length).toBeGreaterThan(0);
    }
    expect(Object.keys(defaultTelegramPrompts.intakeMessage).sort()).toEqual(
      [...INTAKE_PROMPT_LANGUAGES].sort(),
    );
    expect(Object.keys(defaultTelegramPrompts.confirmationMessage).sort()).toEqual(
      [...INTAKE_PROMPT_LANGUAGES].sort(),
    );
  });

  test('no two languages share an intake message, so a stored one names its language', () => {
    const messages = Object.values(defaultTelegramPrompts.intakeMessage).map((m) => m.trim());
    expect(new Set(messages).size).toBe(messages.length);
  });

  test('the English messages stay as the web has always sent them', () => {
    expect(defaultTelegramPrompts.intakeMessage.English).toBe('Welcome! Please complete your registration.');
    expect(defaultTelegramPrompts.confirmationMessage.English).toBe(
      "Thank you for joining! We'll guide you through the next steps.",
    );
  });
});
