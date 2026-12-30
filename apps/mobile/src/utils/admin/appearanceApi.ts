// apps/mobile/src/utils/admin/appearanceApi.ts
//
// The calls behind the phone's Appearance admin section (admin parity M6d), the web's routes:
//
//   GET    /api/admin/GET/org-profile                   → { profile, suggestedColors }
//   POST   /api/admin/POST/org-profile  { colours }      → { ok } or 400 { errors }
//   POST   /api/admin/POST/org-logo[?variant=]  file     → { padded?, notWide?, suggestedColors? }
//   DELETE /api/admin/POST/org-logo[?variant=]          → { ok }
//
// The logo goes as multipart form data (orgAdminRequest), like the phone's other uploads.

import { orgAdminRequest, type OrgAdminResult, type PickedFile } from './orgAdminRequest';
import {
  appearanceProfileOf,
  colorsBody,
  logoRoute,
  suggestedColorsOf,
  type AppearanceForm,
  type AppearanceProfile,
  type LogoSlot,
} from './appearance';

export interface AppearanceLoad {
  profile: AppearanceProfile;
  suggestedColors: string[];
}

export async function loadAppearance(): Promise<OrgAdminResult<AppearanceLoad>> {
  const result = await orgAdminRequest<unknown>('/admin/GET/org-profile', {}, "Couldn't load the appearance settings");
  if (!result.ok) return result;
  const profile = appearanceProfileOf(result.data);
  if (!profile) {
    return { ok: false, status: 200, message: "The server gave an answer the app doesn't understand.", body: null };
  }
  return { ok: true, data: { profile, suggestedColors: suggestedColorsOf(result.data) } };
}

/** Saves the colours and the patient page switch; a refusal keeps the field errors. */
export function saveColors(form: AppearanceForm): Promise<OrgAdminResult<{ ok?: boolean }>> {
  return orgAdminRequest(
    '/admin/POST/org-profile',
    { method: 'POST', json: colorsBody(form) },
    'Not saved',
  );
}

/** Field errors of a refused save (`errors` in the body), by field name. */
export function fieldErrorsOf(body: Record<string, unknown> | null): Record<string, string> {
  const raw = body?.errors;
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) if (typeof v === 'string') out[k] = v;
  return out;
}

export interface LogoUploadAnswer {
  padded?: boolean;
  notWide?: boolean;
  suggestedColors?: string[];
}

export function uploadLogo(file: PickedFile, slot: LogoSlot): Promise<OrgAdminResult<LogoUploadAnswer>> {
  return orgAdminRequest(logoRoute(slot), { method: 'POST', form: { file } }, 'Logo not uploaded');
}

export function removeLogo(slot: LogoSlot): Promise<OrgAdminResult<{ ok?: boolean }>> {
  return orgAdminRequest(logoRoute(slot), { method: 'DELETE' }, 'Logo not removed');
}
