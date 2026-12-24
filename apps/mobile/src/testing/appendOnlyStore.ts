// apps/mobile/src/testing/appendOnlyStore.ts
//
// A stand-in for an MMKV instance whose file behaves like MMKV's: entries are appended,
// removing an entry appends a marker and leaves the old bytes, clearAll empties the store and
// shrinks the file to one page (that page keeps its bytes), and importAllFrom appends the
// other store's live entries. `bytes` is the file's content, for tests that look for what a
// removed entry left behind (services/localLeftovers.ts).

export class AppendOnlyStore {
  static readonly PAGE = 256;
  bytes = ' '.repeat(AppendOnlyStore.PAGE);
  end = 0;
  live = new Map<string, string>();

  private append(text: string): void {
    const needed = this.end + text.length;
    if (needed > this.bytes.length) this.bytes += ' '.repeat(needed - this.bytes.length);
    this.bytes = this.bytes.slice(0, this.end) + text + this.bytes.slice(needed);
    this.end = needed;
  }

  set(key: string, value: string): void {
    this.append(`[${key}=${value}]`);
    this.live.set(key, value);
  }

  getString(key: string): string | undefined {
    return this.live.get(key);
  }

  remove(key: string): boolean {
    this.append(`[${key}=]`);
    return this.live.delete(key);
  }

  getAllKeys(): string[] {
    return [...this.live.keys()];
  }

  clearAll(): void {
    this.bytes = this.bytes.slice(0, AppendOnlyStore.PAGE);
    this.end = 0;
    this.live.clear();
  }

  importAllFrom(other: AppendOnlyStore): number {
    for (const [k, v] of other.live) this.set(k, v);
    return other.live.size;
  }
}
