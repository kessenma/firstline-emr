// apps/web/lib/org/logo-suggestions.ts
//
// Color suggestions for the current logo, for the admin color picker.
// Remembered per logo hash so the admin page doesn't re-read storage each time.

import { storageService } from "@/lib/storage";
import { MAX_SERVED_BYTES, suggestColors } from "./logo";
import type { OrgProfile } from "./profile";

const g = globalThis as unknown as { __orgLogoSuggestions?: Map<string, string[]> };

export async function suggestionsForCurrentLogo(profile: OrgProfile): Promise<string[]> {
  const key = profile.logoKeys?.["64"];
  if (!profile.logoHash || !key) return [];
  const cache = (g.__orgLogoSuggestions ??= new Map());
  const hit = cache.get(profile.logoHash);
  if (hit) return hit;
  const object = await storageService.getSmallObject(key, MAX_SERVED_BYTES);
  if (!object) return [];
  try {
    const colors = await suggestColors(object.body);
    cache.set(profile.logoHash, colors);
    return colors;
  } catch {
    return [];
  }
}
