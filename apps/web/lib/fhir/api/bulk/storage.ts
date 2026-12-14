// lib/fhir/api/bulk/storage.ts
//
// Object storage for API bulk exports (Phase 7, RD9): every file of a job lives under
// `<env>/fhir-api-export/<job>/`, so deleting a job's files is one prefix delete. Files are
// served by the app (handlers.ts), streamed, never through a signed storage link.
//
// The export-all step (export/exportAll.ts) writes under `fhir-export/<job>`; `forExportStep`
// moves its writes under this folder instead, so the admin's export-all files and the API's
// exports never share a folder or a sweep.

import type { ExportStorage } from "../../export/exportAll";
import { EXPORT_CONTENT_TYPE } from "../../export/exportAll";
import { API_EXPORT_FOLDER } from "./constants";

export { API_EXPORT_FOLDER };

export interface StoredObject {
  key: string;
  lastModified: Date | undefined;
}

/** The slice of object storage bulk exports use. */
export interface BulkStorage {
  /** Stores `body` under `<env>/<basePath>/…` and returns the object key. */
  put(basePath: string, fileName: string, body: string): Promise<string>;
  /** Reads a whole object (parts while the step joins them); null when missing. */
  get(key: string): Promise<string | null>;
  /** Streams an object; null when missing. */
  stream(key: string): Promise<ReadableStream<Uint8Array> | null>;
  remove(key: string): Promise<void>;
  list(prefix: string, limit?: number): Promise<StoredObject[]>;
  removePrefix(prefix: string): Promise<void>;
  /** `dev`, `staging` or `prod` (the storage service's first path part). */
  envPrefix(): string;
}

/** `fhir-api-export/<job>`, the base path uploads use (the environment is added by storage). */
export function jobBasePath(jobId: string): string {
  return `${API_EXPORT_FOLDER}/${jobId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
}

/** `<env>/fhir-api-export/<job>/`, the prefix every file of the job starts with. */
export function jobPrefix(storage: Pick<BulkStorage, "envPrefix">, jobId: string): string {
  return `${storage.envPrefix()}/${jobBasePath(jobId)}/`;
}

/** `<env>/fhir-api-export/`, for finding folders no job owns any more. */
export function exportsRoot(storage: Pick<BulkStorage, "envPrefix">): string {
  return `${storage.envPrefix()}/${API_EXPORT_FOLDER}/`;
}

/** The export-all step's storage, writing under the API export folder (see top). */
export function forExportStep(storage: BulkStorage): ExportStorage {
  return {
    put: (basePath, fileName, body) =>
      storage.put(basePath.replace(/^fhir-export\//, `${API_EXPORT_FOLDER}/`), fileName, body),
    get: (key) => storage.get(key),
    remove: (key) => storage.remove(key),
    list: async (prefix) => (await storage.list(prefix)).map((o) => o.key),
  };
}

/** Lines of an NDJSON object, read as a stream (for checking ids against the output). */
export async function* readLines(storage: BulkStorage, key: string): AsyncGenerator<string> {
  const stream = await storage.stream(key);
  if (!stream) return;
  const decoder = new TextDecoder();
  let rest = "";
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    rest += decoder.decode(value, { stream: true });
    let nl = rest.indexOf("\n");
    while (nl >= 0) {
      const line = rest.slice(0, nl);
      rest = rest.slice(nl + 1);
      if (line.trim()) yield line;
      nl = rest.indexOf("\n");
    }
  }
  rest += decoder.decode();
  if (rest.trim()) yield rest;
}

/** Object storage through the app's storageService (imported when first used). */
export async function storageServiceBulkStorage(): Promise<BulkStorage> {
  const { storageService } = await import("@/lib/storage");
  return {
    async put(basePath, fileName, body) {
      const result = await storageService.upload({
        file: Buffer.from(body, "utf8"),
        fileName,
        contentType: EXPORT_CONTENT_TYPE,
        basePath,
      });
      return result.filePath;
    },
    async get(key) {
      const object = await storageService.getSmallObject(key, 1024 * 1024 * 1024);
      return object ? object.body.toString("utf8") : null;
    },
    async stream(key) {
      const object = await storageService.getObjectStream(key);
      return object ? object.body : null;
    },
    async remove(key) {
      await storageService.deleteObject(key);
    },
    async list(prefix, limit = 10_000) {
      const { files } = await storageService.listAllFiles(prefix, limit);
      return files.map((f) => ({ key: f.key, lastModified: f.lastModified }));
    },
    async removePrefix(prefix) {
      await storageService.deleteByPrefix(prefix);
    },
    envPrefix: () => storageService.getEnvironmentPrefix(),
  };
}

/**
 * In-memory storage for tests (no object store needed). Keys follow the storage service's shape
 * (`<env>/<basePath>/<n>-<fileName>`).
 */
export function memoryBulkStorage(env = "test"): BulkStorage & { objects: Map<string, { body: string; at: Date }> } {
  const objects = new Map<string, { body: string; at: Date }>();
  let n = 0;
  return {
    objects,
    async put(basePath, fileName, body) {
      n += 1;
      const key = `${env}/${basePath}/${String(n).padStart(6, "0")}-${fileName}`;
      objects.set(key, { body, at: new Date() });
      return key;
    },
    async get(key) {
      return objects.get(key)?.body ?? null;
    },
    async stream(key) {
      const o = objects.get(key);
      if (!o) return null;
      const bytes = new TextEncoder().encode(o.body);
      return new ReadableStream<Uint8Array>({
        start(controller) {
          // Two chunks, so readers that split lines across chunks are exercised.
          const mid = Math.floor(bytes.length / 2);
          if (mid > 0) controller.enqueue(bytes.slice(0, mid));
          controller.enqueue(bytes.slice(mid));
          controller.close();
        },
      });
    },
    async remove(key) {
      objects.delete(key);
    },
    async list(prefix, limit = 10_000) {
      return [...objects.entries()]
        .filter(([k]) => k.startsWith(prefix))
        .slice(0, limit)
        .map(([key, o]) => ({ key, lastModified: o.at }));
    },
    async removePrefix(prefix) {
      for (const k of [...objects.keys()]) if (k.startsWith(prefix)) objects.delete(k);
    },
    envPrefix: () => env,
  };
}
