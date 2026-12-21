// apps/mobile/src/utils/telegramQueueDrain.ts
//
// Sending a patient chat's queued messages (offline_queue rows of the Telegram chat) once
// the phone is online again. Before this, the first item the server refused stayed at the
// head of the queue for good and every later message for that chat waited behind it,
// without a word (edge audit API-18).
//
// Rules:
// - The server refused the item (a 4xx other than 408/429: the demo's "not allowed", a chat
//   that is gone, a bad request): mark it refused with the server's sentence, keep it so
//   the person can see and discard it, and go on with the next one.
// - No answer, a timeout, "too many requests" or a server error: count a retry and stop;
//   the rest waits for the next try, in order.
// - Items already marked refused are skipped until the person discards them.
//
// Pure: the sending and the queue writes come in as deps. Tested in
// __tests__/telegramQueueDrain.test.ts.

export type QueueSendResult = { ok: true } | { ok: false; status: number; message: string };

/** What to do after a failed send: try again later, or count it as refused. */
export function queueFailureKind(status: number): 'retry' | 'refused' {
  if (status === 0 || status === 408 || status === 429 || status >= 500) return 'retry';
  return status >= 400 ? 'refused' : 'retry';
}

export interface QueueItem {
  id: string;
  /** Set when the server refused the item earlier. */
  error?: string | null;
}

export interface QueueDrainDeps<T extends QueueItem> {
  send: (item: T) => Promise<QueueSendResult>;
  remove: (id: string) => Promise<void>;
  markRefused: (id: string, message: string) => Promise<void>;
  countRetry: (id: string) => Promise<void>;
}

export interface QueueDrainSummary {
  sent: number;
  refused: number;
  /** True when a send got no usable answer and the rest was left for later. */
  stoppedEarly: boolean;
}

export async function drainQueue<T extends QueueItem>(
  items: readonly T[],
  deps: QueueDrainDeps<T>,
): Promise<QueueDrainSummary> {
  const summary: QueueDrainSummary = { sent: 0, refused: 0, stoppedEarly: false };
  for (const item of items) {
    if (item.error) continue;
    let result: QueueSendResult;
    try {
      result = await deps.send(item);
    } catch (err) {
      result = { ok: false, status: 0, message: err instanceof Error ? err.message : String(err) };
    }
    if (result.ok) {
      await deps.remove(item.id);
      summary.sent += 1;
      continue;
    }
    if (queueFailureKind(result.status) === 'refused') {
      await deps.markRefused(item.id, result.message);
      summary.refused += 1;
      continue;
    }
    await deps.countRetry(item.id);
    summary.stoppedEarly = true;
    break;
  }
  return summary;
}

/** The banner text for refused items, or null when there are none. */
export function refusedQueueSummary(items: readonly QueueItem[]): string | null {
  const refused = items.filter(i => i.error);
  if (refused.length === 0) return null;
  const first = refused[0].error as string;
  const count = refused.length === 1 ? '1 queued item' : `${refused.length} queued items`;
  return `${count} couldn't be sent: ${first}`;
}
