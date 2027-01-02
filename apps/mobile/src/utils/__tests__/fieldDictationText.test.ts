// The text rules of the mic on a note form field: dictation adds after what is there, live
// results replace only the words of this session, and a hand edit is told apart from the
// mic's own writes.
import { appendDictation, editedByHand, pickSpokenText } from '../fieldDictationText';

describe('appendDictation', () => {
  test('an empty field takes the words as they are', () => {
    expect(appendDictation('', 'knee pain')).toBe('knee pain');
    expect(appendDictation('   ', ' knee pain ')).toBe('knee pain');
  });

  test('words go after what was there, with one space', () => {
    expect(appendDictation('Left knee.', 'Swelling since Monday')).toBe('Left knee. Swelling since Monday');
  });

  test('no second space or lost new line when the field ends in one', () => {
    expect(appendDictation('Left knee. ', 'Swelling')).toBe('Left knee. Swelling');
    expect(appendDictation('Left knee.\n', 'Swelling')).toBe('Left knee.\nSwelling');
  });

  test('no speech leaves the field exactly as it was', () => {
    expect(appendDictation('Left knee. ', '')).toBe('Left knee. ');
    expect(appendDictation('Left knee.', '   ')).toBe('Left knee.');
  });

  test('each live result is laid over the same start, so revisions never pile up', () => {
    const base = 'Plan:';
    const live = ['ice', 'ice and', 'I send', 'ice and rest'].map((p) => appendDictation(base, p));
    expect(live).toEqual(['Plan: ice', 'Plan: ice and', 'Plan: I send', 'Plan: ice and rest']);
  });
});

describe('pickSpokenText', () => {
  test('the final text when it is the fuller one', () => {
    expect(pickSpokenText('ice and rest for a week', 'ice and rest')).toBe('ice and rest for a week');
  });

  test('the last live result when the final text comes back empty or shorter', () => {
    expect(pickSpokenText('', 'ice and rest')).toBe('ice and rest');
    expect(pickSpokenText(null, 'ice')).toBe('ice');
    expect(pickSpokenText(undefined, '')).toBe('');
    expect(pickSpokenText('ice', 'ice and rest')).toBe('ice and rest');
  });
});

describe('editedByHand', () => {
  const written = new Set(['Plan: ice', 'Plan: ice and']);

  test("the mic's own writes, older ones too, are not a hand edit", () => {
    expect(editedByHand('Plan: ice and', written, 'Plan:')).toBe(false);
    expect(editedByHand('Plan: ice', written, 'Plan:')).toBe(false);
    expect(editedByHand('Plan:', written, 'Plan:')).toBe(false);
  });

  test('any other text is', () => {
    expect(editedByHand('Plan: ice andx', written, 'Plan:')).toBe(true);
    expect(editedByHand('', written, 'Plan:')).toBe(true);
  });
});
