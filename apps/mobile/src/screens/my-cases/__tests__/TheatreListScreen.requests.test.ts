// The one touch the requests for anesthesia make on the Theatre list. The screen is too wide to
// draw in jest, so this reads its source and holds only what a reader of the file can see:
// - it mounts the queue once, for the mission it shows, inside the list that scrolls and above
//   the cases, in every view (day, week, month);
// - the touch is one import and one line: the screen holds no request logic of its own;
// - the queue is not in the screen's fixed bar.
// What the queue draws is held by components/anesthesia-list/__tests__/RequestsQueue.test.tsx.
import { readFileSync } from 'fs';
import { join } from 'path';

const theatre = readFileSync(join(__dirname, '..', 'TheatreListScreen.tsx'), 'utf8');
const linesWith = (source: string, word: RegExp) => source.split('\n').filter((line) => word.test(line));

describe('the Theatre list and the requests for anesthesia', () => {
  it('mounts the queue once, for the mission it shows', () => {
    expect(theatre.match(/<RequestsQueue /g)).toHaveLength(1);
    expect(theatre).toContain("<RequestsQueue missionId={missionId} onOpenChart={(patientId) => navigation.navigate('PatientChart', { patientId })} />");
  });

  it('keeps it inside the list that scrolls, above the cases, whatever the view', () => {
    const at = theatre.indexOf('<RequestsQueue ');
    expect(at).toBeGreaterThan(theatre.indexOf('<ScrollView'));
    expect(at).toBeLessThan(theatre.indexOf('</ScrollView>'));
    // Right before the choice of view: it is not inside the day, the week or the month branch.
    expect(theatre.slice(at).split('\n')[1].trim()).toBe("{view === 'month' ? (");
    expect(at).toBeLessThan(theatre.indexOf('<MonthGrid'));
    expect(at).toBeLessThan(theatre.indexOf('renderDay()', at));
    // The publish bar is the screen's one fixed bar; the queue is not in it.
    expect(at).toBeLessThan(theatre.indexOf('testID="theatre-publish-bar"'));
  });

  it('is one import and one line', () => {
    expect(linesWith(theatre, /RequestsQueue/)).toHaveLength(2);
    expect(theatre).not.toMatch(/useAnesthesiaRequests|useRequestMoves|anesthesiaRequests/);
  });
});
