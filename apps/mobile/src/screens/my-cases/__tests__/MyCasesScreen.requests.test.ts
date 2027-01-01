// The one touch the requests for anesthesia make on My cases. The screen is too wide to draw in
// jest, so this reads its source and holds only what a reader of the file can see:
// - it mounts the link to the queue once, at the top of the list that scrolls, and the link
//   opens the Theatre list of the mission it is given;
// - the touch is one import and one line: the screen holds no request logic of its own;
// - the header's own way to the Theatre list is as it was.
// What the link draws is held by components/anesthesia-list/__tests__/RequestsLink.test.tsx.
import { readFileSync } from 'fs';
import { join } from 'path';

const mine = readFileSync(join(__dirname, '..', 'MyCasesScreen.tsx'), 'utf8');
const linesWith = (source: string, word: RegExp) => source.split('\n').filter((line) => word.test(line));

describe('My cases and the requests for anesthesia', () => {
  it('mounts the link once, and it opens the Theatre list of the mission it is given', () => {
    expect(mine.match(/<RequestsLink /g)).toHaveLength(1);
    expect(mine).toContain("<RequestsLink missions={data.missions} onOpen={(m) => navigation.navigate('TheatreList', { missionId: m })} />");
  });

  it('keeps it at the top of the list that scrolls', () => {
    const at = mine.indexOf('<RequestsLink ');
    const list = mine.indexOf('<ScrollView');
    expect(at).toBeGreaterThan(list);
    expect(at).toBeLessThan(mine.indexOf('</ScrollView>'));
    // The first thing in the list: a person who came from a notice sees it without scrolling.
    expect(mine.slice(list, at).split('\n')).toHaveLength(2);
  });

  it('is one import and one line, and the header’s own way to the Theatre list is as it was', () => {
    expect(linesWith(mine, /RequestsLink/)).toHaveLength(2);
    expect(mine).not.toMatch(/useAnesthesiaRequests|useOpenRequestCounts|anesthesiaRequests/);
    expect(mine).toContain(`<SmallButton label="Theatre list" testID="my-cases-open-theatre" onPress={() => navigation.navigate('TheatreList', { missionId: missionOfView })} />`);
  });
});
