// apps/web/lib/notices/limit.ts
// How often `firstline notices send` may send to one account (NOTICES_LIMITS): `--kind all` once
// a minute, single kinds 20 a minute. In this process's memory: a test server runs one web
// process, and a restart only lets one more batch through.

import { NOTICES_LIMITS } from "@firstline/shared/notifications";

export type NoticeBatch = "all" | "single";

export class NoticeLimiter {
  private readonly hits = new Map<string, number[]>();

  private key(batch: NoticeBatch, userId: string): string {
    return `${batch}:${userId}`;
  }

  private recent(key: string, now: number): number[] {
    const windowMs = NOTICES_LIMITS.windowSeconds * 1000;
    const kept = (this.hits.get(key) ?? []).filter((at) => now - at < windowMs);
    if (kept.length) this.hits.set(key, kept);
    else this.hits.delete(key);
    return kept;
  }

  /**
   * Null when every account may get this batch now, else the seconds until all of them may.
   * Asks only; `take` records the batch once it is sent.
   */
  wait(batch: NoticeBatch, userIds: readonly string[], now: Date): number | null {
    const max = batch === "all" ? NOTICES_LIMITS.allPerWindow : NOTICES_LIMITS.singlePerWindow;
    const windowMs = NOTICES_LIMITS.windowSeconds * 1000;
    let longest = 0;
    for (const userId of userIds) {
      const recent = this.recent(this.key(batch, userId), now.getTime());
      if (recent.length < max) continue;
      const freeAt = recent[recent.length - max] + windowMs;
      longest = Math.max(longest, freeAt - now.getTime());
    }
    return longest > 0 ? Math.ceil(longest / 1000) : null;
  }

  take(batch: NoticeBatch, userIds: readonly string[], now: Date): void {
    for (const userId of userIds) {
      const key = this.key(batch, userId);
      this.hits.set(key, [...this.recent(key, now.getTime()), now.getTime()]);
    }
  }
}

/** The one limiter of this process. */
export const noticeLimiter = new NoticeLimiter();
