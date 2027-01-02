// The phone's Patient intake rules (utils/patientIntakeMessages.ts), the same as the web
// editor's (apps/web/components/adminDashboard/sections/patient-intake/intakeEditorState.ts and
// PatientIntakeView.tsx), with the web's own cases where they exist.
import { defaultTelegramPrompts } from '@firstline/shared/admin';
import {
  BUILT_IN_CONFIRMATION_NOTE,
  EMPTY_INTAKE_DRAFT,
  EMPTY_INTAKE_SAVED,
  INTAKE_PROMPT_LANGUAGES,
  intakeDraftChanged,
  intakeDraftFromStored,
  intakeDraftProblem,
  intakeHistoryRows,
  intakePreview,
  intakeSaveBody,
  latestIntakeSaved,
  stockIntakeLanguageOf,
  withConfirmationMessage,
  withCustomConfirmation,
  withDefaultMessage,
  withIntakeMessage,
  withLanguage,
} from '../patientIntakeMessages';

const stock = defaultTelegramPrompts;

describe('opening the stored settings (the web editor after a reload)', () => {
  it("the admin's own message (custom) opens as saved, with its confirmation switch on", () => {
    expect(
      intakeDraftFromStored({
        id: 'a',
        intakeMessage: 'Hello from the clinic',
        confirmationMessage: 'Thanks',
        mode: 'custom',
      }),
    ).toEqual({
      mode: 'custom',
      language: 'English',
      intakeMessage: 'Hello from the clinic',
      confirmationMessage: 'Thanks',
      customConfirmation: true,
    });
  });

  it('a stock message picked in Arabic opens as default with Arabic picked', () => {
    const d = intakeDraftFromStored({
      id: 'a',
      intakeMessage: stock.intakeMessage.Arabic,
      confirmationMessage: stock.confirmationMessage.Arabic,
      mode: 'default',
    });
    expect(d.mode).toBe('default');
    expect(d.language).toBe('Arabic');
    expect(d.intakeMessage).toBe(stock.intakeMessage.Arabic);
    expect(d.customConfirmation).toBe(false);
  });

  it("a row marked default whose message is not a stock one opens as the admin's own", () => {
    const seeded = 'Welcome to the Amman Orthopedic Mission. Please fill in the short form below.';
    const d = intakeDraftFromStored({
      id: 'a',
      intakeMessage: seeded,
      confirmationMessage: 'Thank you.',
      mode: 'default',
    });
    expect(d.mode).toBe('custom');
    expect(d.intakeMessage).toBe(seeded);
    expect(d.confirmationMessage).toBe('Thank you.');
  });

  it('a row from before modes were kept (no mode) opens as custom', () => {
    expect(intakeDraftFromStored({ id: 'a', intakeMessage: stock.intakeMessage.French }).mode).toBe(
      'custom',
    );
  });

  it("nothing stored yet: empty editor, the admin's own message", () => {
    expect(intakeDraftFromStored(undefined)).toEqual(EMPTY_INTAKE_DRAFT);
    expect(latestIntakeSaved([])).toBe(EMPTY_INTAKE_SAVED);
    expect(latestIntakeSaved(undefined)).toBe(EMPTY_INTAKE_SAVED);
  });

  it('stock messages are recognised by language, other text is not', () => {
    expect(stockIntakeLanguageOf(stock.intakeMessage.French)).toBe('French');
    expect(stockIntakeLanguageOf(` ${stock.intakeMessage.Urdu}\n`)).toBe('Urdu');
    expect(stockIntakeLanguageOf('Welcome! Please complete your registration:')).toBeNull();
    expect(stockIntakeLanguageOf('')).toBeNull();
  });
});

describe('latestIntakeSaved', () => {
  it('takes the newest row and who saved it', () => {
    const saved = latestIntakeSaved([
      {
        id: 'b',
        intakeMessage: 'Welcome',
        confirmationMessage: 'Thank you',
        mode: 'custom',
        updatedAt: '2026-12-01T10:00:00.000Z',
        updatedBy: { id: 'u1', firstName: 'Lina', lastName: 'Saad' },
      },
      { id: 'a', intakeMessage: 'Old' },
    ]);
    expect(saved.draft.intakeMessage).toBe('Welcome');
    expect(saved.updatedBy).toBe('Lina Saad');
    expect(saved.updatedAt).toBe('2026-12-01T10:00:00.000Z');
  });

  it('falls back to the email', () => {
    expect(
      latestIntakeSaved([{ id: 'a', intakeMessage: 'Hi', updatedBy: { id: 'u', email: 'x@y.z' } }])
        .updatedBy,
    ).toBe('x@y.z');
  });
});

describe('the editor', () => {
  const custom = intakeDraftFromStored({
    id: 'a',
    intakeMessage: 'Hello',
    confirmationMessage: '',
    mode: 'custom',
  });

  it("\"use the default message\" puts the picked language's stock messages in the editor", () => {
    const d = withDefaultMessage(withLanguage(custom, 'Turkish'), true);
    expect(d).toMatchObject({
      mode: 'default',
      language: 'Turkish',
      intakeMessage: stock.intakeMessage.Turkish,
      confirmationMessage: stock.confirmationMessage.Turkish,
      customConfirmation: false,
    });
  });

  it('a language picked while default is on changes the messages; while off, only the choice', () => {
    const d = withLanguage(withDefaultMessage(custom, true), 'Spanish');
    expect(d.intakeMessage).toBe(stock.intakeMessage.Spanish);
    expect(withLanguage(custom, 'Spanish')).toMatchObject({
      intakeMessage: 'Hello',
      language: 'Spanish',
    });
  });

  it('turning default off keeps the stock text as a start for the own message', () => {
    const d = withDefaultMessage(withDefaultMessage(custom, true), false);
    expect(d.mode).toBe('custom');
    expect(d.intakeMessage).toBe(stock.intakeMessage.English);
  });

  it('typing or a custom confirmation leaves the default message', () => {
    const def = withDefaultMessage(custom, true);
    expect(withIntakeMessage(def, 'Hi there').mode).toBe('custom');
    expect(withConfirmationMessage(def, 'Thanks').mode).toBe('custom');
    expect(withCustomConfirmation(def, true)).toMatchObject({
      mode: 'custom',
      customConfirmation: true,
    });
    expect(withCustomConfirmation(def, false).mode).toBe('default');
  });
});

describe('what a save sends', () => {
  it('default: the stock texts and mode default, which the web reopens as default', () => {
    const d = withDefaultMessage(withLanguage(EMPTY_INTAKE_DRAFT, 'Farsi'), true);
    const body = intakeSaveBody(d);
    expect(body).toEqual({
      intakeMessage: stock.intakeMessage.Farsi,
      confirmationMessage: stock.confirmationMessage.Farsi,
      mode: 'default',
    });
    // The stored row read back gives the same editor (phone and web share the rule).
    expect(intakeDraftFromStored({ id: 'x', ...body })).toMatchObject({
      mode: 'default',
      language: 'Farsi',
    });
  });

  it('custom with the confirmation switch on: both texts, trimmed', () => {
    const d = withConfirmationMessage(
      withCustomConfirmation(withIntakeMessage(EMPTY_INTAKE_DRAFT, ' Hi '), true),
      ' Bye ',
    );
    expect(intakeSaveBody(d)).toEqual({
      intakeMessage: 'Hi',
      confirmationMessage: 'Bye',
      mode: 'custom',
    });
  });

  it('custom with the confirmation switch off: an empty confirmation, so the built-in one is sent', () => {
    const d = withCustomConfirmation(
      withConfirmationMessage(withIntakeMessage(EMPTY_INTAKE_DRAFT, 'Hi'), 'Old thanks'),
      false,
    );
    expect(intakeSaveBody(d).confirmationMessage).toBe('');
    expect(intakePreview(d).confirmation).toBeNull();
  });

  it('needs an intake message; the confirmation may be empty', () => {
    expect(intakeDraftProblem(withIntakeMessage(EMPTY_INTAKE_DRAFT, '  '))).toMatch(/required/);
    expect(intakeDraftProblem(withIntakeMessage(EMPTY_INTAKE_DRAFT, 'Hi'))).toBeNull();
  });

  it('changed compares what would be stored', () => {
    const saved = intakeDraftFromStored({
      id: 'a',
      intakeMessage: 'Hi',
      confirmationMessage: '',
      mode: 'custom',
    });
    expect(intakeDraftChanged(saved, saved)).toBe(false);
    // Another language while custom stores the same thing.
    expect(intakeDraftChanged(withLanguage(saved, 'Urdu'), saved)).toBe(false);
    expect(intakeDraftChanged(withIntakeMessage(saved, 'Hello'), saved)).toBe(true);
    expect(intakeDraftChanged(withDefaultMessage(saved, true), saved)).toBe(true);
  });
});

describe('preview and previous settings', () => {
  it('shows the intake message and the custom confirmation, or the note on the built-in one', () => {
    const def = withDefaultMessage(EMPTY_INTAKE_DRAFT, true);
    expect(intakePreview(def)).toEqual({
      intake: stock.intakeMessage.English,
      hasIntake: true,
      confirmation: null,
    });
    expect(intakePreview(EMPTY_INTAKE_DRAFT).hasIntake).toBe(false);
    const own = withConfirmationMessage(
      withCustomConfirmation(withIntakeMessage(def, 'Hi'), true),
      'Thanks!',
    );
    expect(intakePreview(own).confirmation).toBe('Thanks!');
    expect(BUILT_IN_CONFIRMATION_NOTE).toMatch(/patient's language/);
  });

  it('lists every stored row with the web table\'s mode word, and "Not recorded" when no one is named', () => {
    expect(
      intakeHistoryRows([
        {
          id: 'b',
          intakeMessage: 'Hi',
          confirmationMessage: 'Bye',
          mode: 'default',
          updatedAt: '2026-12-02T08:00:00.000Z',
          updatedBy: { id: 'u', firstName: 'Ana', lastName: 'Saleh' },
        },
        { id: 'a', intakeMessage: 'Old', mode: 'custom', updatedBy: null },
      ]),
    ).toEqual([
      {
        id: 'b',
        intakeMessage: 'Hi',
        confirmationMessage: 'Bye',
        modeLabel: 'Default',
        updatedBy: 'Ana Saleh',
        updatedAt: '2026-12-02T08:00:00.000Z',
      },
      {
        id: 'a',
        intakeMessage: 'Old',
        confirmationMessage: '',
        modeLabel: 'Custom',
        updatedBy: 'Not recorded',
        updatedAt: null,
      },
    ]);
  });

  // Nine on the languages branch: German is a draft patient language (PATIENT_DRAFT_LANGUAGES).
  it('offers the languages of the shared list', () => {
    expect(INTAKE_PROMPT_LANGUAGES).toHaveLength(9);
    expect(INTAKE_PROMPT_LANGUAGES[0]).toBe('English');
  });
});
