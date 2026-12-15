// apps/web/lib/demo/intakeRules.ts
//
// The rules for a demo visitor's form-only patient that need no database
// (docs/features/demo-telegram-plan.md, D3, D4, D15). lib/demo/intake.ts does
// the work.
//
// Such a patient is an ordinary demo patient under a made-up chat id. The id
// is text that is not a number, so it can never be a Telegram account's id
// (those are whole numbers), and it is never a send target: on a demo the
// sender contacts nobody (lib/telegram-send.ts).

/** Every made-up chat id of a form-only patient starts with this. */
export const DEMO_FORM_CHAT_PREFIX = "demo-form-";

/** `random` is a few hex characters from the caller's random source. */
export function demoFormChatId(random: string): string {
  const tail = random.toLowerCase().replace(/[^0-9a-f]/g, "");
  if (tail.length < 8) throw new Error("A made-up chat id needs 8 or more hex characters");
  return `${DEMO_FORM_CHAT_PREFIX}${tail}`;
}

export function isDemoFormChatId(chatId: unknown): chatId is string {
  return typeof chatId === "string" && chatId.startsWith(DEMO_FORM_CHAT_PREFIX);
}

/** A form-only patient, as far as the tidy-up rule needs to know it. */
export interface UnfinishedFormPatient {
  id: string;
  telegramChatId: string;
  createdAt: Date;
}

/**
 * Which unfinished form-only patients go so that, with one more about to
 * start, at most `keep` remain: the oldest first.
 */
export function unfinishedToRemove<T extends UnfinishedFormPatient>(
  unfinished: readonly T[],
  keep: number,
): T[] {
  const excess = unfinished.length + 1 - keep;
  if (excess <= 0) return [];
  return [...unfinished]
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id))
    .slice(0, excess);
}

/** The form's address for a token. */
export function intakeFormPath(token: string): string {
  return `/telegram-patient/${encodeURIComponent(token)}`;
}

export type DemoIntakeStarted =
  | { ok: true; patientId: string; formPath: string }
  | { ok: false; status: 404 | 429; error: string };

/** What starting a form-only patient needs from outside (lib/demo/intake.ts). */
export interface DemoIntakeSteps {
  isDemo(): Promise<boolean>;
  /** Counts a start for this address; false when it has used up its tries. */
  allowStart(address: string, nowMs: number): boolean;
  limitMessage: string;
  /** How many unfinished form-only patients may exist. */
  keepUnfinished: number;
  unfinished(): Promise<UnfinishedFormPatient[]>;
  remove(patient: UnfinishedFormPatient): Promise<void>;
  randomHex(): string;
  createPatient(telegramChatId: string): Promise<{ id: string; createdAt: Date }>;
  createChat(telegramChatId: string, patientId: string): Promise<void>;
  createFormToken(patientId: string, telegramChatId: string): Promise<string>;
}

/**
 * The order of work for "Open the patient form": is this a demo, is the
 * caller within the limit, tidy, then a patient, a chat row and a form token
 * under one made-up chat id. Nothing is looked at on a server that isn't a
 * demo, and nothing is made for a caller over the limit.
 */
export async function startDemoIntakeWith(
  steps: DemoIntakeSteps,
  address: string,
  nowMs: number,
): Promise<DemoIntakeStarted> {
  if (!(await steps.isDemo())) return { ok: false, status: 404, error: "Not found" };
  if (!steps.allowStart(address, nowMs)) {
    return { ok: false, status: 429, error: steps.limitMessage };
  }

  // Tidy first: when the list of unfinished ones is full, the oldest go.
  for (const old of unfinishedToRemove(await steps.unfinished(), steps.keepUnfinished)) {
    await steps.remove(old);
  }

  const telegramChatId = demoFormChatId(steps.randomHex());
  const patient = await steps.createPatient(telegramChatId);
  try {
    await steps.createChat(telegramChatId, patient.id);
    const token = await steps.createFormToken(patient.id, telegramChatId);
    return { ok: true, patientId: patient.id, formPath: intakeFormPath(token) };
  } catch (error) {
    // Half a patient helps nobody: take back what was made.
    await steps
      .remove({ id: patient.id, telegramChatId, createdAt: patient.createdAt })
      .catch(() => undefined);
    throw error;
  }
}
