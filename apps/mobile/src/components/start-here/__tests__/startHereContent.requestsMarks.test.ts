// The Start here step about the requests for anesthesia is marked for the list of texts
// (startHereContent.ts → MARKED_STEP_WORDS). Held here: the step's two texts are marked word for
// word as the step has them, plainly, and nothing else is marked there. That a marked step is
// drawn in the reader's words is StartHereView.language.test.tsx.
import { MARKED_STEP_WORDS, startHereContent } from '../startHereContent';

const content = startHereContent('anesthesia');
const step = content.steps.find((s) => s.text.includes('Asked for, no case yet'))!;
// The three steps of the record's second round are marked too (startHereContent.round2.test.ts
// holds what they say).
const roundTwo = ['short-case', 'drips-after-paper', 'mission-settings'].map((key) => content.steps.find((s) => s.key === key)!);

describe('the step about the requests for anesthesia', () => {
  it('is marked word for word, its text and where it is; so are the three steps of the second round, and nothing else is', () => {
    expect(step.where).toBeTruthy();
    for (const s of roundTwo) expect(s.where).toBeTruthy();
    expect(MARKED_STEP_WORDS.map((m) => m.message)).toEqual([step.text, step.where, ...roundTwo.flatMap((s) => [s.text, s.where])]);
    expect(MARKED_STEP_WORDS.every((m) => m.context === undefined)).toBe(true);
  });

  it('the marks change no step: the page has the same steps, in English', () => {
    expect(content.steps).toHaveLength(9);
    expect(content.steps.filter((s) => MARKED_STEP_WORDS.some((m) => m.message === s.text))).toEqual([step, ...roundTwo]);
  });
});
