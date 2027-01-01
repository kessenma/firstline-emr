// Admin → User Feedback helpers (utils/admin/userFeedback.ts): the web's category filter, the
// attachment viewer items and the follow-up chat button.
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_CHAT_NOT_HERE,
  feedbackAttachmentKind,
  feedbackAttachmentUrlPath,
  feedbackCategoryLabel,
  feedbackChatAction,
  feedbackFilterParams,
  feedbackListPath,
  feedbackViewerItem,
  signedUrlFromAnswer,
} from '../userFeedback';

describe('category filter', () => {
  it("has the web filter's eight categories in its order and words", () => {
    expect(FEEDBACK_CATEGORIES.map(c => c.label)).toEqual([
      'Bug',
      'Feature Request',
      'Question',
      'Admin Assistance',
      'UI Improvement',
      'Praise',
      'Offline Access',
      'Other',
    ]);
    expect(feedbackCategoryLabel('admin_assistance')).toBe('Admin Assistance');
    expect(feedbackCategoryLabel('something_new')).toBe('something_new');
  });

  it('one local statement serves every filter: null means all', () => {
    expect(feedbackFilterParams(null, null)).toEqual([null, null, null, null]);
    expect(feedbackFilterParams('open', 'bug')).toEqual(['open', 'open', 'bug', 'bug']);
  });

  it('the API list carries the same filters as the web', () => {
    expect(feedbackListPath(null, null)).toBe('/feedback?limit=100');
    expect(feedbackListPath('in_review', 'ui_improvement')).toBe(
      '/feedback?limit=100&status=in_review&category=ui_improvement',
    );
  });
});

describe('attachments', () => {
  const pdf = { filePath: 'feedback/u1/report.pdf', fileName: 'report.pdf', fileSize: 20480, contentType: 'application/pdf' };

  it('tells pictures, PDFs and other files apart', () => {
    expect(feedbackAttachmentKind({ contentType: 'image/jpeg', fileName: 'a.jpg' })).toBe('image');
    expect(feedbackAttachmentKind(pdf)).toBe('pdf');
    expect(feedbackAttachmentKind({ contentType: 'application/octet-stream', fileName: 'Scan.PDF' })).toBe('pdf');
    expect(feedbackAttachmentKind({ contentType: 'text/plain', fileName: 'log.txt' })).toBe('file');
  });

  it('a PDF opens in the viewer as a PDF, a picture as an image, other files by their type', () => {
    expect(feedbackViewerItem(pdf, 'https://files.example.org/report.pdf?sig=1')).toEqual({
      id: 'feedback/u1/report.pdf',
      uri: 'https://files.example.org/report.pdf?sig=1',
      caption: 'report.pdf',
      fileName: 'report.pdf',
      type: 'pdf',
      mimeType: 'application/pdf',
      fileSize: 20480,
    });
    expect(
      feedbackViewerItem({ ...pdf, fileName: 'a.png', contentType: 'image/png' }, 'data:image/png;base64,AA').type,
    ).toBe('image');
    const other = feedbackViewerItem({ ...pdf, fileName: 'log.txt', contentType: 'text/plain' }, 'https://x/y');
    expect(other.type).toBeUndefined();
    expect(other.mimeType).toBe('text/plain');
  });

  it('signs one attachment through the feedback route', () => {
    expect(feedbackAttachmentUrlPath('f-1', 'feedback/u1/report 1.pdf')).toBe(
      '/feedback/f-1/attachment-url?filePath=feedback%2Fu1%2Freport%201.pdf',
    );
    expect(signedUrlFromAnswer({ signedUrl: 'https://x/y' })).toBe('https://x/y');
    expect(signedUrlFromAnswer({ error: 'Feedback not found' })).toBeNull();
    expect(signedUrlFromAnswer(null)).toBeNull();
  });
});

describe('follow-up chat', () => {
  it('start one, open it in Messages, or say it is not on this phone', () => {
    const mine = new Set(['t-1']);
    expect(feedbackChatAction(null, mine)).toBe('start');
    expect(feedbackChatAction('t-1', mine)).toBe('open');
    expect(feedbackChatAction('t-2', mine)).toBe('not-here');
    expect(FEEDBACK_CHAT_NOT_HERE).toMatch(/Messages lists only the chats you are in/);
  });
});
