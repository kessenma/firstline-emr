// apps/mobile/src/testing/recordingFormData.ts
//
// Test helper. React Native's FormData keeps a file as `{ uri, type, name }`; Node's turns
// such an object into the text "[object Object]". This stand-in keeps every part as it was
// appended, so a test can say exactly what an upload request carried.

export interface RecordedPart {
  fieldName: string;
  [key: string]: unknown;
}

export class RecordingFormData {
  readonly parts: Array<[string, unknown]> = [];

  append(name: string, value: unknown): void {
    this.parts.push([name, value]);
  }

  /** The same shape React Native's FormData.getParts() returns. */
  getParts(): RecordedPart[] {
    return this.parts.map(([fieldName, value]) =>
      typeof value === 'string' ? { string: value, fieldName } : { ...(value as object), fieldName },
    );
  }

  forEach(callback: (value: unknown, key: string) => void): void {
    this.parts.forEach(([name, value]) => callback(value, name));
  }
}

/** Replace the global FormData for a test file. Returns a function that puts it back. */
export function installRecordingFormData(): () => void {
  const target = globalThis as unknown as { FormData: unknown };
  const original = target.FormData;
  target.FormData = RecordingFormData;
  return () => {
    target.FormData = original;
  };
}

/** The parts of a request body built with RecordingFormData. */
export function partsOf(body: unknown): RecordedPart[] {
  if (!(body instanceof RecordingFormData)) {
    throw new Error('The request body is not form data');
  }
  return body.getParts();
}
