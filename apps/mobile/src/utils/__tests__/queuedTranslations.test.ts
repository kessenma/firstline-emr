// A queued "save these translations" item, read back when the phone is online again.
//
// Rows queued before the phone and the server agreed on one body named each message
// `messageId`. Such a row can still be in the queue after an app update: it is sent in the
// shape the route reads, so the translation is saved and not lost.
import { updateTranslationsBody } from '@firstline/shared/messaging';
import { queuedTranslationsBody } from '../queuedTranslations';

describe('a queued translations item', () => {
  it('in the shape of today is sent as it is', () => {
    const body = updateTranslationsBody([{ id: 'm-1', translatedText: 'Hello' }]);
    expect(queuedTranslationsBody(JSON.parse(JSON.stringify(body)))).toEqual(body);
  });

  it('in the earlier shape (messageId) is sent in the shape of today', () => {
    const queued = { translations: [{ messageId: 'm-1', translatedText: 'Hello' }, { messageId: 'm-2', translatedText: 'Thanks' }] };
    expect(queuedTranslationsBody(queued)).toEqual(
      updateTranslationsBody([
        { id: 'm-1', translatedText: 'Hello' },
        { id: 'm-2', translatedText: 'Thanks' },
      ]),
    );
  });

  it('never sends the earlier field name', () => {
    const body = queuedTranslationsBody({ translations: [{ messageId: 'm-1', translatedText: 'Hello' }] });
    expect(JSON.stringify(body)).not.toContain('messageId');
  });

  it('leaves out an entry with no message or no text, and keeps the rest', () => {
    const queued = {
      translations: [
        { translatedText: 'No message named' },
        { messageId: 'm-2', translatedText: null },
        { id: 'm-3', translatedText: 'Kept' },
      ],
    };
    expect(queuedTranslationsBody(queued)).toEqual(updateTranslationsBody([{ id: 'm-3', translatedText: 'Kept' }]));
  });

  it('with nothing that can be saved gives null', () => {
    expect(queuedTranslationsBody({})).toBeNull();
    expect(queuedTranslationsBody({ translations: [] })).toBeNull();
    expect(queuedTranslationsBody({ translations: [{ translatedText: 'x' }] })).toBeNull();
    expect(queuedTranslationsBody({ translations: 'x' })).toBeNull();
    expect(queuedTranslationsBody(null)).toBeNull();
  });
});
