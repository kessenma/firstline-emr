// My cases' one touch for the anesthesia line (round 2). The screen is too wide to draw in
// jest, so this reads its source and holds only what a reader of the file can see:
// - it asks for the facts of the cards in view, as the person's own cases, with the time zone
//   of the mission in view and the person's time display; the month view hands over no cards;
// - each of the person's cards is handed its line as a child, above the card's own buttons;
//   the "Can you take this?" cards are not;
// - the Beta sentence is inside the scrolling list, not in a fixed bar.
// What the line says and when it is absent is held by CaseFactsLine.test.tsx and
// anesthesiaListFacts.test.ts; how the screen looks was seen on a simulator.
import { readFileSync } from 'fs';
import { join } from 'path';

const source = readFileSync(join(__dirname, '..', 'MyCasesScreen.tsx'), 'utf8');

describe('My cases and the anesthesia line', () => {
  it('asks once, for the person’s own cards in view', () => {
    expect(source.match(/useAnesthesiaListFacts\(/g)).toHaveLength(1);
    expect(source).toContain(
      'useAnesthesiaListFacts({ shown: anesthesiaShown, mine: true, missionId: null, missionZone: data.settingsOf(missionOfView).timeZone, prefs: time.prefs })',
    );
    expect(source).toContain("const anesthesiaShown = view === 'month' ? NO_CARDS : shown;");
  });

  it('hands each of the person’s cards its line above the card’s own buttons, and only those', () => {
    expect(source.match(/caseFactsLine\(/g)).toHaveLength(1);
    const card = source.slice(source.indexOf('<CaseCard'), source.indexOf('</CaseCard>'));
    const line = card.indexOf('{caseFactsLine(anesthesiaFacts, i.id)}');
    expect(line).toBeGreaterThan(card.indexOf('>'));
    expect(card.indexOf('{actionsFor(i)}')).toBeGreaterThan(line);
  });

  it('keeps the Beta sentence inside the scrolling list', () => {
    const note = source.indexOf('<CaseFactsNote facts={anesthesiaFacts} shown={anesthesiaShown} />');
    expect(source.match(/<CaseFactsNote /g)).toHaveLength(1);
    expect(note).toBeGreaterThan(source.indexOf('<ScrollView'));
    expect(note).toBeLessThan(source.indexOf('</ScrollView>'));
  });
});
