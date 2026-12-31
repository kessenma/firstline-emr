// packages/shared/src/demo/sampleIntake.ts
//
// The demo's "Send sample Arabic intake" (Gxza Health demo, ORG24): a demo visitor's own account
// asks the server for five made-up patients who write in Gaza Arabic, as through the Telegram
// intake, in the visitor's own space; MedGemma then reads them at once (suggestions, "look
// first"). The route, its answer and the words, for the web and the phone.

/** POST, signed in (cookie or Bearer), empty body. Off a demo: 404. */
export const SAMPLE_INTAKE_ROUTE = '/api/demo/sample-intake';

/** How many times a visitor may send it (five patients each). */
export const SAMPLE_INTAKE_MAX_SENDS = 3;

/** The 200 answer. */
export interface SampleIntakeAnswer {
  ok: true;
  /** The new patients' ids, in the visitor's own space, status New (telehealth) or the first status. */
  patientIds: string[];
  /** MedGemma was asked to read them now (false: not connected, or every request off). */
  medgemmaAsked: boolean;
  /** One line to show. */
  message: string;
}

export const SAMPLE_INTAKE_TEXT = {
  button: 'Send sample Arabic intake',
  sending: 'Sending…',
  note: 'Five made-up patients write in Gaza Arabic, as through the Telegram intake. They are not real people.',
  sent: (n: number, medgemma: boolean): string =>
    medgemma
      ? `${n} made-up patients arrived. MedGemma reads them now: suggestions and any "Look first" show within a minute or two.`
      : `${n} made-up patients arrived.`,
  full: 'You have sent the sample intake three times. Leave the demo to start again.',
} as const;
