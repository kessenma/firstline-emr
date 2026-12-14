// lib/fhir/import/fileStore.ts
// Object storage for imported patient files (files.ts has the rules): put, read and remove by
// exact key through the import's object store, plus the thumbnail a patient file may have.

import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { thumbKeyFor } from "@/lib/storage/thumbnails";
import type { ImportObjectStore } from "./store";

/** The object storage the import uses for patient files. */
export interface PatientFileStore {
  /** Environment prefix of object keys (`dev`, `staging`, `prod`). */
  env(): string;
  put(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
  /** The object's bytes; refuses past `maxBytes`. */
  get(key: string, maxBytes: number): Promise<Uint8Array>;
  /** Deletes the object and its thumbnail; missing objects are fine. */
  remove(key: string): Promise<void>;
}

/** A PatientFileStore over the import's object store (the app's bucket, or a folder in tests). */
export function patientFileStore(objects: ImportObjectStore, env: () => string): PatientFileStore {
  const withTemp = async <T>(fn: (path: string) => Promise<T>): Promise<T> => {
    const dir = await mkdtemp(join(tmpdir(), "fhir-file-"));
    try {
      return await fn(join(dir, "file"));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  };
  return {
    env,
    put: (key, bytes, contentType) =>
      withTemp(async (path) => {
        await writeFile(path, bytes);
        await objects.upload(key, path, contentType);
      }),
    get: (key, maxBytes) =>
      withTemp(async (path) => {
        await objects.download(key, path, maxBytes);
        return new Uint8Array(await readFile(path));
      }),
    async remove(key) {
      await objects.remove(key).catch(() => undefined);
      const thumb = thumbKeyFor(key);
      if (thumb) await objects.remove(thumb).catch(() => undefined);
    },
  };
}
