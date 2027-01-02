// apps/mobile/src/utils/admin/userFeedback.ts
//
// Admin → User Feedback, the parts the web section has (apps/web/components/adminDashboard/
// sections/user-feedback/UserFeedbackView.tsx): the category filter, attachments that open in
// the full-screen viewer (PDFs and other files too, not only pictures), and opening the
// feedback's existing chat in Messages.
//
// Pure; tested in __tests__/userFeedback.test.ts.
import type { ViewerMediaItem } from '../../components/ui/FullScreenMediaViewer';

/** The web's category filter, in its order, with its words. */
export const FEEDBACK_CATEGORIES: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'bug', label: 'Bug' },
  { value: 'feature_request', label: 'Feature Request' },
  { value: 'question', label: 'Question' },
  { value: 'admin_assistance', label: 'Admin Assistance' },
  { value: 'ui_improvement', label: 'UI Improvement' },
  { value: 'praise', label: 'Praise' },
  { value: 'offline_access', label: 'Offline Access' },
  { value: 'other', label: 'Other' },
];

export function feedbackCategoryLabel(category: string): string {
  return FEEDBACK_CATEGORIES.find(c => c.value === category)?.label ?? category;
}

/**
 * Parameters of the local list query
 * `WHERE (? IS NULL OR status = ?) AND (? IS NULL OR category = ?)`: null means "all".
 */
export function feedbackFilterParams(
  status: string | null,
  category: string | null,
): Array<string | null> {
  return [status, status, category, category];
}

/** The API list (used when the local table is empty), with the same filters as the web's. */
export function feedbackListPath(status: string | null, category: string | null): string {
  let path = '/feedback?limit=100';
  if (status) path += `&status=${encodeURIComponent(status)}`;
  if (category) path += `&category=${encodeURIComponent(category)}`;
  return path;
}

export interface FeedbackAttachmentInfo {
  filePath: string;
  fileName: string;
  fileSize: number;
  contentType: string;
}

export type FeedbackAttachmentKind = 'image' | 'pdf' | 'file';

export function feedbackAttachmentKind(
  att: Pick<FeedbackAttachmentInfo, 'contentType' | 'fileName'>,
): FeedbackAttachmentKind {
  const type = (att.contentType ?? '').toLowerCase();
  if (type.startsWith('image/')) return 'image';
  if (type === 'application/pdf' || /\.pdf$/i.test(att.fileName ?? '')) return 'pdf';
  return 'file';
}

/**
 * The route that signs one attachment of one feedback for an hour (admins and the person who
 * sent it): GET /api/feedback/{id}/attachment-url?filePath=…
 */
export function feedbackAttachmentUrlPath(feedbackId: string, filePath: string): string {
  return `/feedback/${encodeURIComponent(feedbackId)}/attachment-url?filePath=${encodeURIComponent(filePath)}`;
}

/** The signed address in the route's answer `{ signedUrl }`, or null. */
export function signedUrlFromAnswer(data: unknown): string | null {
  const url = (data as { signedUrl?: unknown } | null | undefined)?.signedUrl;
  return typeof url === 'string' && url ? url : null;
}

/** An attachment as an item of the full-screen viewer: PDFs as PDFs, pictures as images. */
export function feedbackViewerItem(att: FeedbackAttachmentInfo, uri: string): ViewerMediaItem {
  const kind = feedbackAttachmentKind(att);
  const item: ViewerMediaItem = {
    id: att.filePath,
    uri,
    caption: att.fileName,
    fileName: att.fileName,
  };
  if (kind === 'image') item.type = 'image';
  if (kind === 'pdf') item.type = 'pdf';
  if (att.contentType) item.mimeType = att.contentType;
  if (Number.isFinite(att.fileSize)) item.fileSize = att.fileSize;
  return item;
}

/**
 * What the follow-up chat button does: start one (none yet), open it in Messages, or say it is
 * not on this phone (Messages lists only the chats this person is in; another admin may have
 * started it, or it has not synced yet).
 */
export function feedbackChatAction(
  threadId: string | null | undefined,
  myThreadIds: ReadonlySet<string>,
): 'start' | 'open' | 'not-here' {
  if (!threadId) return 'start';
  return myThreadIds.has(threadId) ? 'open' : 'not-here';
}

export const FEEDBACK_CHAT_NOT_HERE =
  "This chat isn't on this phone: Messages lists only the chats you are in. If you just started it, try again in a moment.";
