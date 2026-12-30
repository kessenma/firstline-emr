// apps/mobile/src/utils/admin/privacySettingsApi.ts
//
// The calls behind the phone's Privacy Settings admin section (admin parity M6a), the same as
// the web's (sections/privacy-settings/PrivacySettingsViewModel.ts):
//
//   GET  /api/admin/GET/privacy-settings              → { settings }
//   POST /api/admin/POST/privacy-settings  { a part }  → { settings } (the whole set as stored)
//
// The labels and the check of a change are the shared ones (@firstline/shared/org
// privacySettings.ts). A refusal answers the server's sentence (a demo's "not allowed"
// included), through adminRequest.

import {
  DEFAULT_PRIVACY_SETTINGS,
  isPushDetailLevel,
  type OrgPrivacySettings,
  type PrivacySettingsResponse,
} from '@firstline/shared/org';
import { adminRequest, type AdminResult } from './userSectionsApi';

/** The settings of an answer, field by field; a missing or odd field reads as its default. */
export function settingsOf(answer: unknown): OrgPrivacySettings {
  const raw = (answer as { settings?: unknown } | null | undefined)?.settings;
  const s = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    pushDetailLevel: isPushDetailLevel(s.pushDetailLevel)
      ? s.pushDetailLevel
      : DEFAULT_PRIVACY_SETTINGS.pushDetailLevel,
    blockScreenshots:
      typeof s.blockScreenshots === 'boolean' ? s.blockScreenshots : DEFAULT_PRIVACY_SETTINGS.blockScreenshots,
    leadsDeletePatients:
      typeof s.leadsDeletePatients === 'boolean'
        ? s.leadsDeletePatients
        : DEFAULT_PRIVACY_SETTINGS.leadsDeletePatients,
  };
}

function settingsResult(result: AdminResult<PrivacySettingsResponse>): AdminResult<OrgPrivacySettings> {
  return result.ok ? { ok: true, data: settingsOf(result.data) } : result;
}

export async function loadPrivacySettings(): Promise<AdminResult<OrgPrivacySettings>> {
  return settingsResult(
    await adminRequest<PrivacySettingsResponse>(
      '/admin/GET/privacy-settings',
      {},
      "Couldn't load the privacy settings",
    ),
  );
}

/** Sends only the settings that change; the answer is the whole set as stored. */
export async function savePrivacySettings(
  patch: Partial<OrgPrivacySettings>,
): Promise<AdminResult<OrgPrivacySettings>> {
  return settingsResult(
    await adminRequest<PrivacySettingsResponse>(
      '/admin/POST/privacy-settings',
      { method: 'POST', body: patch },
      "Couldn't save the privacy settings",
    ),
  );
}
