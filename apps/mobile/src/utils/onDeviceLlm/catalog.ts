// apps/mobile/src/utils/onDeviceLlm/catalog.ts
// Docs: https://docs.firstline.care/clinicians/mobile-app/notifications-calls-dictation/
// The language models a phone may run itself, through LiteRT-LM (services/onDeviceLlm). Pure data.
//
// One table for every on-phone model, so "which model for this phone" is answered in one place
// (utils/onDeviceLlm/noteModelAdvice.ts). Today:
// - Gemma 4 E2B sorts a dictation into note fields (board voice-tinyasr Q13, Q17-Q20). Downloaded
//   from Google's own Hugging Face repository at a pinned revision; the phone never loads a file
//   whose SHA-256 differs from the one here.
// - MedGemma 2 E4B carries the numbers of the MedGemma beta's gate (8 GB phones, 3 GiB free before
//   a load; utils/medgemma/onDevice.ts on feat/medgemma-on-device-d1). It is listed so both models
//   follow one rule; nothing here shows or loads it (the MedGemma screens own that).
// Research: spikes/tinyasr-voice/research/note-llms.md, device-models.md.

const GiB = 1024 ** 3;

export type OnDevicePlatform = 'ios' | 'android';

export interface OnDeviceModel {
  /** Stable id, stored in the crash marker and the downloads table. */
  id: string;
  /** The model's own name. */
  label: string;
  /** What the person sees it as ("Note sorting"). */
  purpose: 'note_sorting' | 'medgemma';
  /** Hugging Face repository the phone downloads from, or null when this layer never downloads it. */
  repo: string | null;
  /** The pinned revision (commit) of that repository. */
  revision: string | null;
  /** The LiteRT-LM file the runtime loads. */
  file: string;
  /** Size of that file in bytes. */
  bytes: number;
  /** SHA-256 of that file (the Hub's LFS oid). */
  sha256: string;
  /** Marketed RAM (GB) from which it is recommended and loads without the memory warning. */
  minRamGB: number;
  /** Marketed RAM (GB) under which it is not shown at all. */
  hideBelowGB: number;
  /** Free memory that must be there right before a load, per platform. */
  loadNeedBytes: Record<OnDevicePlatform, number>;
  /** LiteRT-LM context (prompt + answer) the engine is opened with. */
  maxNumTokens: number;
  licence: string;
  /** Shown and loaded by this layer. False for MedGemma (its own screens decide). */
  wired: boolean;
}

/** Gemma 4 E2B, instruction-tuned, Google's LiteRT-LM build (board Q18). */
export const GEMMA_4_E2B: OnDeviceModel = {
  id: 'gemma-4-e2b-it',
  label: 'Gemma 4 E2B',
  purpose: 'note_sorting',
  repo: 'litert-community/gemma-4-E2B-it-litert-lm',
  // Hugging Face commit of 2026-12-17 (the repository's head on 2027-01-01).
  revision: 'c6a1202a829ddd234650c1adaebfa7215c935c8b',
  file: 'gemma-4-E2B-it.litertlm',
  bytes: 2_481_831_936,
  sha256: '3bbd6af6e175fec302cf1a0ebbbf13a0dd15a446215e20abec980042d9f27415',
  // Q17: recommended from 6 GB; shown as too big from 4 GB; not shown under 4 GB.
  minRamGB: 6,
  hideBelowGB: 4,
  // Google's card: 0.79 GB (GPU) / 1.36 GB (CPU) working memory on an S26 Ultra; the weights'
  // embeddings stay memory-mapped. 2 GiB until a phone run says otherwise (the MedGemma D1 method).
  loadNeedBytes: { ios: 2 * GiB, android: 2 * GiB },
  maxNumTokens: 4096,
  licence: 'Apache 2.0',
  wired: true,
};

/** MedGemma 2 E4B: the MedGemma beta's numbers, in the same table (not wired here). */
export const MEDGEMMA_2_E4B: OnDeviceModel = {
  id: 'medgemma-2-e4b-it',
  label: 'MedGemma 2 E4B',
  purpose: 'medgemma',
  repo: null,
  revision: null,
  file: 'medgemma-2-e4b-it.litertlm',
  bytes: 4_692_606_976,
  sha256: '559f7104cf562b26d201019879ab3f122b5566817915bdb3b86099c3e6f4d793',
  // MedGemma beta: 8 GB phones only; smaller phones don't show the row (OD2, OD3).
  minRamGB: 8,
  hideBelowGB: 8,
  // Pixel 9a inside the app: 4.3 GB free before the load, 1.7 GB after (D1).
  loadNeedBytes: { ios: 3 * GiB, android: 3 * GiB },
  maxNumTokens: 4096,
  licence: 'Health AI Developer Foundations terms',
  wired: false,
};

/** Best first. */
export const ON_DEVICE_MODELS: readonly OnDeviceModel[] = [GEMMA_4_E2B, MEDGEMMA_2_E4B];

/** The download address of a model file at its pinned revision, or null. */
export function modelDownloadUrl(model: OnDeviceModel): string | null {
  if (!model.repo || !model.revision) return null;
  return `https://huggingface.co/${model.repo}/resolve/${model.revision}/${model.file}`;
}

/** Folder under the app's documents (iOS) / files (Android) directory. Only names are stored. */
export const ON_DEVICE_MODELS_DIR = 'on-device-models';
