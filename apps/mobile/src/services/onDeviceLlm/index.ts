// apps/mobile/src/services/onDeviceLlm/index.ts
// On-phone language models through LiteRT-LM: the generic engine, the note model's download, the
// crash-while-loading marker, and (re-exported) the pure rule that decides what a phone is offered
// (utils/onDeviceLlm/noteModelAdvice.ts; pure logic lives under utils/ with its tests).

import { OnDeviceLlm } from '../../native/NativeOnDeviceLlm';
import { OnDeviceLlmEngine } from './engine';
import { markerStore } from './markerStore';

/** The app's one engine: one big model at a time. */
export const onDeviceLlmEngine = new OnDeviceLlmEngine(OnDeviceLlm, markerStore);

export { OnDeviceLlmEngine, LoadRefused } from './engine';
export { NoteModelService } from './noteModelService';
export { checkInterruptedLoadAtStart, markerStore } from './markerStore';
export * from '../../utils/onDeviceLlm/catalog';
export * from '../../utils/onDeviceLlm/noteModelAdvice';
