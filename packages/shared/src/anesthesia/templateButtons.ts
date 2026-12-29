// packages/shared/src/anesthesia/templateButtons.ts
// A template's drug buttons are drugs, by key, and nothing else: a template holds no dose, and a
// button is where one could otherwise be typed ("bupivacaine_heavy 12 mg"). The server asks this
// on every save of a template, for admins and leads alike (apps/web/lib/anesthesia/service.ts).
//
// A button is a drug when its key is:
//   - a row of the organization's drug list, switched off or not (rows are retired, never
//     removed, so a button once valid stays valid), or
//   - a drug of the built-in list. An organization that keeps its own list can still start
//     from the built-in templates and switch one on or off; the charting screens show only the
//     buttons whose drug is on the list in use.
// Nothing here reads or works out a dose.
import { drugByKey } from './catalog';

/** The buttons that are no drug, in the order sent, each once. */
export function unknownDrugButtons(buttons: readonly string[], listKeys: readonly string[]): string[] {
  const listed = new Set(listKeys);
  const out: string[] = [];
  for (const button of buttons) {
    if (listed.has(button) || drugByKey(button) !== undefined) continue;
    if (!out.includes(button)) out.push(button);
  }
  return out;
}

/** The sentence of the refusal, naming the button. */
export function drugButtonProblem(button: string): string {
  return `"${button}" is not a drug on the drug list. A drug button is a drug from the list; a template holds no dose.`;
}
