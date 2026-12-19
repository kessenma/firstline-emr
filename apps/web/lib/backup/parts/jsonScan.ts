// apps/web/lib/backup/parts/jsonScan.ts
// Reads a backup file as a stream and returns what the upload routes need
// (version, mode, device, and per table its columns and record count) without
// holding the file in memory. It also checks that the whole text is valid
// JSON, so a file that uploads fine doesn't fail later at restore.

export interface ScannedTable {
  tableName: string;
  columns: string[];
  recordCount: number;
}

export interface BackupSummary {
  version: unknown;
  backupMode: unknown;
  createdAt: unknown;
  deviceInfo: unknown;
  tables: ScannedTable[];
}

export class BackupScanError extends Error {}

/** The same summary, computed from an already-parsed backup (for tests and small files). */
export function summarizeParsedBackup(parsed: any): BackupSummary {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new BackupScanError("Invalid backup format: not a JSON object");
  }
  if (!parsed.version || !parsed.tables || typeof parsed.tables !== "object") {
    throw new BackupScanError("Invalid backup format: missing version or tables");
  }
  return {
    version: parsed.version,
    backupMode: parsed.backupMode,
    createdAt: parsed.createdAt,
    deviceInfo: parsed.deviceInfo,
    tables: Object.entries(parsed.tables as Record<string, any>).map(([tableName, data]) => ({
      tableName,
      columns: Array.isArray(data?.columns) ? data.columns.filter((c: unknown) => typeof c === "string") : [],
      recordCount: Array.isArray(data?.records) ? data.records.length : 0,
    })),
  };
}

type Role = "root" | "tables" | "table" | "records" | "other";
type FrameState = "keyOrEnd" | "key" | "colon" | "value" | "valueOrEnd" | "commaOrEnd";

interface Frame {
  kind: "obj" | "arr";
  role: Role;
  state: FrameState;
  key: string | null;
  table?: ScannedTable;
}

interface Capture {
  parts: Uint8Array[];
  size: number;
  limit: number;
  depth: number; // stack length when the value started
  done: (text: string) => void;
}

const WS = new Set([0x20, 0x09, 0x0a, 0x0d]);
const LITERAL = /^(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)$/;
const ESCAPES = new Set([0x22, 0x5c, 0x2f, 0x62, 0x66, 0x6e, 0x72, 0x74]); // " \ / b f n r t
const CAPTURE_LIMIT = 1024 * 1024;

export class BackupJsonScanner {
  private stack: Frame[] = [];
  private rootDone = false;
  private started = false;

  // Token state that can span chunks.
  private inString = false;
  private escape = false;
  private unicodeLeft = 0;
  private stringIsKey = false;
  private keyParts: Uint8Array[] | null = null;
  private literal: string | null = null;

  private capture: Capture | null = null;
  private pos = 0; // bytes consumed so far, for messages

  private version: unknown;
  private backupMode: unknown;
  private createdAt: unknown;
  private deviceInfo: unknown;
  private tables = new Map<string, ScannedTable>();
  private sawTables = false;

  write(chunk: Uint8Array): void {
    let i = 0;
    const n = chunk.length;
    const cap = this.capture;
    let captureFrom = cap ? 0 : -1;

    while (i < n) {
      if (this.inString) {
        const start = i;
        while (i < n) {
          const c = chunk[i];
          if (this.unicodeLeft > 0) {
            if (!isHex(c)) this.fail("bad \\u escape");
            this.unicodeLeft--;
            i++;
            continue;
          }
          if (this.escape) {
            if (c === 0x75) this.unicodeLeft = 4;
            else if (!ESCAPES.has(c)) this.fail("bad escape");
            this.escape = false;
            i++;
            continue;
          }
          if (c === 0x5c) { this.escape = true; i++; continue; }
          if (c === 0x22) break;
          if (c < 0x20) this.fail("control character in string");
          i++;
        }
        if (this.keyParts) this.keyParts.push(chunk.slice(start, i));
        if (i >= n) break;
        // closing quote at i
        i++;
        this.inString = false;
        if (this.stringIsKey) {
          this.finishKey();
        } else {
          captureFrom = this.valueEnded(chunk, i, captureFrom);
        }
        continue;
      }

      if (this.literal !== null) {
        const start = i;
        while (i < n && !isDelimiter(chunk[i])) i++;
        this.literal += latin1(chunk.subarray(start, i));
        if (this.literal.length > 64) this.fail("value too long");
        if (i >= n) break;
        this.endLiteral();
        captureFrom = this.valueEnded(chunk, i, captureFrom);
        continue;
      }

      const c = chunk[i];
      if (WS.has(c)) { i++; continue; }
      if (this.rootDone) this.fail("text after the end of the document");

      const top = this.stack[this.stack.length - 1];
      if (!top) {
        // Root value
        if (this.started) this.fail("unexpected character");
        this.started = true;
        if (c !== 0x7b) this.fail("a backup must be a JSON object");
        this.stack.push({ kind: "obj", role: "root", state: "keyOrEnd", key: null });
        i++;
        continue;
      }

      if (top.kind === "obj") {
        if (top.state === "keyOrEnd" || top.state === "key") {
          if (c === 0x7d && top.state === "keyOrEnd") {
            i++;
            captureFrom = this.closeContainer(chunk, i, captureFrom);
            continue;
          }
          if (c !== 0x22) this.fail("expected a key");
          this.inString = true;
          this.stringIsKey = true;
          this.keyParts = [];
          i++;
          continue;
        }
        if (top.state === "colon") {
          if (c !== 0x3a) this.fail("expected ':'");
          top.state = "value";
          i++;
          continue;
        }
        if (top.state === "commaOrEnd") {
          if (c === 0x2c) { top.state = "key"; i++; continue; }
          if (c === 0x7d) {
            i++;
            captureFrom = this.closeContainer(chunk, i, captureFrom);
            continue;
          }
          this.fail("expected ',' or '}'");
        }
        // state === "value"
        captureFrom = this.beginValue(chunk, i, c, top, captureFrom);
        i++;
        continue;
      }

      // Array
      if (top.state === "commaOrEnd") {
        if (c === 0x2c) { top.state = "value"; i++; continue; }
        if (c === 0x5d) {
          i++;
          captureFrom = this.closeContainer(chunk, i, captureFrom);
          continue;
        }
        this.fail("expected ',' or ']'");
      }
      if (c === 0x5d && top.state === "valueOrEnd") {
        i++;
        captureFrom = this.closeContainer(chunk, i, captureFrom);
        continue;
      }
      captureFrom = this.beginValue(chunk, i, c, top, captureFrom);
      i++;
    }

    this.pos += n;
    // Keep the captured bytes of a value that continues in the next chunk.
    if (this.capture && captureFrom >= 0) this.addCapture(chunk.subarray(captureFrom, n));
  }

  end(): BackupSummary {
    if (this.literal !== null && !this.rootDone) this.fail("unexpected end of file");
    if (this.inString || this.stack.length > 0 || !this.rootDone) {
      throw new BackupScanError("Invalid JSON in backup file: unexpected end of file");
    }
    if (!this.version || !this.sawTables) {
      throw new BackupScanError("Invalid backup format: missing version or tables");
    }
    return {
      version: this.version,
      backupMode: this.backupMode,
      createdAt: this.createdAt,
      deviceInfo: this.deviceInfo,
      tables: [...this.tables.values()],
    };
  }

  // ── internals ──

  private fail(why: string): never {
    throw new BackupScanError(`Invalid JSON in backup file (${why} near byte ${this.pos})`);
  }

  private finishKey(): void {
    const parts = this.keyParts!;
    this.keyParts = null;
    this.stringIsKey = false;
    const top = this.stack[this.stack.length - 1];
    const raw = concat(parts);
    if (raw.length > 4096) this.fail("key too long");
    top.key = JSON.parse(`"${new TextDecoder().decode(raw)}"`);
    top.state = "colon";
  }

  /** A value starts at chunk[i] (first byte c) inside `parent`. Returns the new captureFrom. */
  private beginValue(chunk: Uint8Array, i: number, c: number, parent: Frame, captureFrom: number): number {
    parent.state = "commaOrEnd";
    if (parent.role === "records") parent.table!.recordCount++;

    // Start capturing this value if the routes need its content.
    if (!this.capture) {
      const target = this.captureTarget(parent);
      if (target) {
        this.capture = { parts: [], size: 0, limit: CAPTURE_LIMIT, depth: this.stack.length, done: target };
        captureFrom = i;
      }
    }

    if (c === 0x7b || c === 0x5b) {
      const kind = c === 0x7b ? "obj" : "arr";
      let role: Role = "other";
      let table: ScannedTable | undefined;
      if (kind === "obj" && parent.role === "root" && parent.key === "tables") {
        role = "tables";
        this.sawTables = true;
        this.tables.clear();
      } else if (kind === "obj" && parent.role === "tables") {
        role = "table";
        table = { tableName: parent.key!, columns: [], recordCount: 0 };
        this.tables.set(parent.key!, table);
      } else if (kind === "arr" && parent.role === "table" && parent.key === "records") {
        role = "records";
        table = parent.table;
        table!.recordCount = 0;
      }
      this.stack.push({ kind, role, state: kind === "obj" ? "keyOrEnd" : "valueOrEnd", key: null, table });
      return captureFrom;
    }
    if (parent.role === "tables") {
      // A table that isn't an object: listed with nothing in it.
      this.tables.set(parent.key!, { tableName: parent.key!, columns: [], recordCount: 0 });
    }
    if (c === 0x22) {
      this.inString = true;
      this.stringIsKey = false;
      return captureFrom;
    }
    if (c === 0x2d || (c >= 0x30 && c <= 0x39) || c === 0x74 || c === 0x66 || c === 0x6e) {
      this.literal = String.fromCharCode(c);
      return captureFrom;
    }
    this.fail("unexpected character");
  }

  private captureTarget(parent: Frame): ((text: string) => void) | null {
    if (parent.role === "root") {
      switch (parent.key) {
        case "version": return (t) => { this.version = JSON.parse(t); };
        case "backupMode": return (t) => { this.backupMode = JSON.parse(t); };
        case "createdAt": return (t) => { this.createdAt = JSON.parse(t); };
        case "deviceInfo": return (t) => { this.deviceInfo = JSON.parse(t); };
      }
      return null;
    }
    if (parent.role === "table" && parent.key === "columns") {
      const table = parent.table!;
      return (t) => {
        const v = JSON.parse(t);
        table.columns = Array.isArray(v) ? v.filter((c) => typeof c === "string") : [];
      };
    }
    return null;
  }

  private endLiteral(): void {
    if (!LITERAL.test(this.literal!)) this.fail("bad value");
    this.literal = null;
  }

  /** A container closed; chunk[end-1] was its bracket. */
  private closeContainer(chunk: Uint8Array, end: number, captureFrom: number): number {
    this.stack.pop();
    if (this.stack.length === 0) {
      this.rootDone = true;
      return captureFrom;
    }
    return this.valueEnded(chunk, end, captureFrom);
  }

  /** A value ended just before chunk[end]. Finish its capture if this was the captured value. */
  private valueEnded(chunk: Uint8Array, end: number, captureFrom: number): number {
    const cap = this.capture;
    const depth = this.stack.length;
    if (cap && cap.depth === depth) {
      this.addCapture(chunk.subarray(Math.max(captureFrom, 0), end));
      this.capture = null;
      cap.done(new TextDecoder().decode(concat(cap.parts)));
      return -1;
    }
    return captureFrom;
  }

  private addCapture(bytes: Uint8Array): void {
    const cap = this.capture!;
    cap.size += bytes.length;
    if (cap.size > cap.limit) this.fail("header value too large");
    cap.parts.push(bytes.slice());
  }
}

function isHex(c: number): boolean {
  return (c >= 0x30 && c <= 0x39) || (c >= 0x41 && c <= 0x46) || (c >= 0x61 && c <= 0x66);
}

function isDelimiter(c: number): boolean {
  return c === 0x2c || c === 0x5d || c === 0x7d || WS.has(c);
}

function latin1(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return s;
}

function concat(parts: Uint8Array[]): Uint8Array {
  if (parts.length === 1) return parts[0];
  const size = parts.reduce((a, p) => a + p.length, 0);
  const out = new Uint8Array(size);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
