// The Theatre list's one touch for the anesthesia line (round 2). The screen is too wide to
// draw in jest, so this reads its source and holds only what a reader of the file can see:
// - it asks for the facts of the cards in view, as one mission's list, with the mission's
//   time zone and the person's time display, and the month view hands over no cards;
// - each card is handed its line as a child, above the card's own buttons;
// - the Beta sentence is inside the scrolling list, not in a fixed bar.
// What the line says and when it is absent is held by CaseFactsLine.test.tsx and
// anesthesiaListFacts.test.ts; how the screen looks was seen on a simulator.
import { readFileSync } from 'fs';
import { join } from 'path';

const source = readFileSync(join(__dirname, '..', 'TheatreListScreen.tsx'), 'utf8');

describe('the Theatre list and the anesthesia line', () => {
  it('asks once, for the cards in view of this mission’s list', () => {
    expect(source.match(/useAnesthesiaListFacts\(/g)).toHaveLength(1);
    expect(source).toContain('useAnesthesiaListFacts({ shown: anesthesiaShown, mine: false, missionId, missionZone: settings.timeZone, prefs: time.prefs })');
    expect(source).toMatch(/const anesthesiaShown = view === 'day' \? dayShown : view === 'month' \? NO_CARDS : shownAll\.filter\(/);
  });

  it('hands each card its line above the card’s own buttons', () => {
    const card = source.slice(source.indexOf('<CaseCard'), source.indexOf('</CaseCard>'));
    const line = card.indexOf('{caseFactsLine(anesthesiaFacts, item.id)}');
    const actions = card.indexOf('cardActions(item, roomItems, index)');
    expect(line).toBeGreaterThan(card.indexOf('>'));
    expect(actions).toBeGreaterThan(line);
  });

  it('keeps the Beta sentence inside the scrolling list', () => {
    const note = source.indexOf('<CaseFactsNote facts={anesthesiaFacts} shown={anesthesiaShown} />');
    expect(source.match(/<CaseFactsNote /g)).toHaveLength(1);
    expect(note).toBeGreaterThan(source.indexOf('<ScrollView'));
    expect(note).toBeLessThan(source.indexOf('</ScrollView>'));
  });
});
