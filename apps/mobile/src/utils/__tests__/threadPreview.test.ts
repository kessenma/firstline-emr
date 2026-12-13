import { NO_MESSAGES_PREVIEW, threadPreviewText } from '../threadPreview';

const card = JSON.stringify({
  patientId: '7d1e9a52-5b0c-4c1e-9a77-0000000000b1',
  firstName: 'Zz Legacy',
  lastName: 'Stringphone',
  status: 'Pre-Op / Not Cleared',
});

describe('threadPreviewText', () => {
  it('shows a patient card as a short label, not its JSON', () => {
    const preview = threadPreviewText([{ type: 'patient-card', text: card }]);
    expect(preview).toBe('Shared a patient card: Z.S.');
    expect(preview).not.toContain('patientId');
  });

  it('labels lead requests and call summaries', () => {
    expect(threadPreviewText([{ type: 'lead-request', text: '{"a":1}' }])).toBe(
      'Care team lead request',
    );
    expect(threadPreviewText([{ type: 'call-summary', text: '{"a":1}' }])).toBe('Call summary');
  });

  it('keeps text, photo, voice and empty previews as before', () => {
    expect(threadPreviewText([{ type: 'text', text: 'See you at 9' }])).toBe('See you at 9');
    expect(threadPreviewText([{ type: 'image', text: '' }])).toBe('📷 Photo');
    expect(threadPreviewText([{ type: 'audio', text: '' }])).toBe('🎤 Voice message');
    expect(threadPreviewText([])).toBe(NO_MESSAGES_PREVIEW);
    expect(threadPreviewText(undefined)).toBe(NO_MESSAGES_PREVIEW);
  });
});
