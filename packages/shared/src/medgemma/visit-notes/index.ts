// packages/shared/src/medgemma/visit-notes/index.ts
//
// Visit notes: MedGemma drafts a SOAP note from a visit transcript on the clinician's phone
// (docs/features/medgemma/visit-notes.md): the shared contract the phone, the server and the web use.
// Pure.
export * from './prompt';
export * from './answer';
export * from './checks';
export * from './draft';
export * from './eval';
export * from './gate';
export * from './record';
export { sha256Hex, utf8Bytes } from './sha256';
