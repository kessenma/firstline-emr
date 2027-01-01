// apps/mobile/src/utils/admin/__tests__/listAnswer.test.ts
// A list read by an admin screen (backups, files in storage) says why it has no rows when the
// server refused or failed, instead of looking like an empty list.
import { readListAnswer, unreachableList } from '../listAnswer';
import { NO_CONNECTION_MESSAGE } from '../../apiFailure';

const answer = (status: number, body: unknown) => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
});

describe('readListAnswer', () => {
  it('a 2xx gives the rows', async () => {
    expect(await readListAnswer(answer(200, { backups: [{ id: 'b1' }] }), 'backups', "Couldn't load")).toEqual({
      items: [{ id: 'b1' }],
      error: null,
    });
    expect(await readListAnswer(answer(200, { backups: [] }), 'backups', "Couldn't load")).toEqual({ items: [], error: null });
  });

  it("a refusal or failure gives the server's sentence, not an empty list", async () => {
    expect((await readListAnswer(answer(401, { error: 'Your session has ended. Sign in again.' }), 'backups', "Couldn't load")).error)
      .toBe('Your session has ended. Sign in again.');
    expect((await readListAnswer(answer(403, { message: 'Only an admin can do this.' }), 'files', "Couldn't load")).error)
      .toBe('Only an admin can do this.');
    expect((await readListAnswer(answer(500, '<html>oops</html>'), 'files', "Couldn't load the files")).error)
      .toBe("Couldn't load the files (500)");
  });

  it('an answer without the list is said too', async () => {
    expect((await readListAnswer(answer(200, { other: 1 }), 'backups', "Couldn't load")).error).toContain("Couldn't load");
    expect((await readListAnswer(answer(200, 'not json'), 'backups', "Couldn't load")).error).toContain("Couldn't load");
  });

  it('no answer at all is the no-connection sentence', () => {
    expect(unreachableList().error).toBe(NO_CONNECTION_MESSAGE);
  });
});
