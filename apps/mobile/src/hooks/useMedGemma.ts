// apps/mobile/src/hooks/useMedGemma.ts
// What the active server says about MedGemma (`medgemma` of /api/server-info,
// docs/features/medgemma D3): connected or not, Hide MedGemma buttons, the requests switched on,
// Suggest now and the next batch. The phone's twin of the web's hooks/useMedGemma.ts; it reads
// the server info the app already keeps (useServerInfo: five minutes, and again on foreground).
// A server that says nothing about MedGemma, or no answer yet, reads as nothing connected.
import { MEDGEMMA_OFF, type MedGemmaFeature, type MedGemmaServerInfo } from '@firstline/shared/medgemma';
import { useServerInfo } from './useServerInfo';

const FEATURES: readonly MedGemmaFeature[] = ['triage_specialty', 'look_first'];

/** The server's `medgemma` block read with care; MEDGEMMA_OFF for anything else. */
export function readMedGemmaInfo(v: unknown): MedGemmaServerInfo {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return MEDGEMMA_OFF;
  const o = v as Record<string, unknown>;
  return {
    available: o.available === true,
    hidden: o.hidden === true,
    features: Array.isArray(o.features) ? FEATURES.filter((f) => (o.features as unknown[]).includes(f)) : [],
    suggestNow: o.suggestNow === true,
    nextRunAt: typeof o.nextRunAt === 'string' ? o.nextRunAt : null,
  };
}

export function useMedGemma(): { info: MedGemmaServerInfo; loaded: boolean } {
  const { serverInfo } = useServerInfo();
  return { info: readMedGemmaInfo(serverInfo?.medgemma), loaded: serverInfo !== null };
}
