// packages/shared/src/admin/constants.ts
// Shared constants for the admin dashboard section registry, permissions, and labels.

import type { StorageCategory, StorageCategoryGroup } from './types';

// ── Section Categories ──

export type AdminSectionCategory =
  | 'userManagement'
  | 'notifications'
  | 'clinicalOperations'
  | 'patientIntake'
  | 'organization'
  | 'missions'
  | 'analyticsStatistics'
  | 'systemTools'
  | 'feedback';

export const ADMIN_CATEGORY_LABELS: Record<AdminSectionCategory, string> = {
  userManagement: 'User Management',
  notifications: 'Notifications',
  clinicalOperations: 'Clinical Operations',
  patientIntake: 'Patient Intake',
  organization: 'Organization',
  missions: 'Missions',
  analyticsStatistics: 'Analytics & Statistics',
  systemTools: 'System Tools',
  feedback: 'Feedback',
};

export const ADMIN_CATEGORY_ORDER: AdminSectionCategory[] = [
  'userManagement',
  'notifications',
  'clinicalOperations',
  'patientIntake',
  'organization',
  'missions',
  'analyticsStatistics',
  'systemTools',
  'feedback',
];

// ── Section IDs ──
// Canonical kebab-case IDs. Mobile uses camelCase aliases mapped in its own config.

export type AdminSectionId =
  | 'create-user'
  | 'new-signups'
  | 'existing-users'
  | 'denied-users'
  | 'profile-update-requests'
  | 'admin-management'
  | 'password-reset'
  | 'notifications'
  | 'staff-bot'
  | 'medical-orders'
  | 'care-team-conflicts'
  | 'chart-access-record'
  | 'telegram-bot-settings'
  | 'organization-profile'
  | 'appearance'
  | 'privacy-settings'
  | 'legal-documents'
  | 'modules'
  | 'beta-features'
  | 'missions-management'
  | 'mission-join-requests'
  | 'statistics'
  | 'analytics-dashboard'
  | 'powersync-service'
  | 'phone-builds'
  | 'translation-service'
  | 'medgemma'
  | 'image-storage'
  | 'clear-test-data'
  | 'user-feedback'
  | 'database-backups'
  | 'data-exchange'
  | 'verify-auth-migration'
  | 'server-setup';

/**
 * Where a section is on the phone app:
 * - 'section': the phone has the section.
 * - 'link': a phone row that opens the web admin at `/admin?section=<id>`, with one line on why.
 * - 'none': not on the phone yet (a later phase of docs/features/admin-parity ports it).
 */
export type AdminSectionOnPhone = 'section' | 'link' | 'none';

/**
 * Platform-agnostic section metadata (no icon/component). The one list both admin
 * dashboards read their titles, subtitles and categories from; icons and views stay in
 * each app.
 */
export interface AdminSectionMeta {
  id: AdminSectionId;
  title: string;
  subtitle?: string;
  category: AdminSectionCategory;
  /** The phone app's id for the section (its routes, saved state and views use it). */
  appId: string;
  onPhone: AdminSectionOnPhone;
}

export const ADMIN_SECTIONS: AdminSectionMeta[] = [
  // User Management
  { id: 'create-user', appId: 'createUser', onPhone: 'section', title: 'Create New Clinician or Triage User', subtitle: 'Create Clinician or Triage User', category: 'userManagement' },
  { id: 'new-signups', appId: 'newSignups', onPhone: 'section', title: 'New Signups', subtitle: 'Pending user approvals', category: 'userManagement' },
  { id: 'existing-users', appId: 'existing', onPhone: 'section', title: 'Existing Clinicians & Triage', subtitle: 'Clinicians and Triage', category: 'userManagement' },
  { id: 'denied-users', appId: 'denied', onPhone: 'section', title: 'Denied Clinicians & Triage', subtitle: 'Rejected signups', category: 'userManagement' },
  { id: 'profile-update-requests', appId: 'profileUpdateRequests', onPhone: 'section', title: 'Profile Update Requests', subtitle: 'Review profile change requests', category: 'userManagement' },
  { id: 'admin-management', appId: 'addAdmin', onPhone: 'section', title: 'Admin Management', subtitle: 'Manage admin users', category: 'userManagement' },
  { id: 'password-reset', appId: 'pwReset', onPhone: 'section', title: 'Password & 2FA Reset', subtitle: 'Reset a password or two-factor sign-in', category: 'userManagement' },

  // Notifications
  { id: 'notifications', appId: 'notifications', onPhone: 'section', title: 'Notifications', subtitle: 'Send notifications to users', category: 'notifications' },
  { id: 'staff-bot', appId: 'staffBot', onPhone: 'section', title: 'Staff Telegram Bot', subtitle: 'Notices in Telegram, without Apple push', category: 'notifications' },

  // Clinical Operations
  { id: 'medical-orders', appId: 'medOrder', onPhone: 'section', title: 'Medical Orders', subtitle: 'View and manage orders', category: 'clinicalOperations' },
  { id: 'care-team-conflicts', appId: 'careTeamConflicts', onPhone: 'section', title: 'Care Team Conflicts', subtitle: 'Resolve duplicate lead assignments', category: 'clinicalOperations' },
  { id: 'chart-access-record', appId: 'chartAccessRecord', onPhone: 'section', title: 'Chart Access Record', subtitle: 'Who opened which chart, and 24-hour looks', category: 'clinicalOperations' },

  // Patient Intake
  { id: 'telegram-bot-settings', appId: 'patientIntake', onPhone: 'section', title: 'Telegram Bot Settings', subtitle: 'What the patient bot sends new patients', category: 'patientIntake' },

  // Organization
  { id: 'organization-profile', appId: 'organizationProfile', onPhone: 'section', title: 'Organization Profile', subtitle: 'Name, contact details and settings', category: 'organization' },
  { id: 'appearance', appId: 'appearance', onPhone: 'section', title: 'Appearance', subtitle: 'Logo and colors, with a preview', category: 'organization' },
  { id: 'privacy-settings', appId: 'privacySettings', onPhone: 'section', title: 'Privacy Settings', subtitle: 'Push detail, screenshots, deleting patients', category: 'organization' },
  { id: 'legal-documents', appId: 'legalDocuments', onPhone: 'section', title: 'Legal Documents', subtitle: 'Terms, privacy and patient agreement', category: 'organization' },
  { id: 'modules', appId: 'modules', onPhone: 'section', title: 'Modules', subtitle: 'What kind of organization this is, and the parts of the app it uses', category: 'organization' },
  { id: 'beta-features', appId: 'betaFeatures', onPhone: 'section', title: 'Beta Features', subtitle: 'Switch on features that are still being tried', category: 'organization' },

  // Missions
  { id: 'missions-management', appId: 'missions', onPhone: 'section', title: 'Missions Management', subtitle: 'Create and manage medical missions', category: 'missions' },
  { id: 'mission-join-requests', appId: 'missionJoinRequests', onPhone: 'section', title: 'Mission Join Requests', subtitle: 'Review mission join requests', category: 'missions' },

  // Analytics & Statistics
  { id: 'statistics', appId: 'statistics', onPhone: 'section', title: 'Statistics', subtitle: 'User and system statistics', category: 'analyticsStatistics' },
  { id: 'analytics-dashboard', appId: 'analytics', onPhone: 'section', title: 'Analytics Dashboard', subtitle: 'System analytics and metrics', category: 'analyticsStatistics' },

  // System Tools
  { id: 'server-setup', appId: 'serverSetup', onPhone: 'section', title: 'Server Setup', subtitle: 'Every setting: what is set, what is missing', category: 'systemTools' },
  { id: 'powersync-service', appId: 'powerSyncService', onPhone: 'section', title: 'PowerSync Service', subtitle: 'Offline sync functionality', category: 'systemTools' },
  { id: 'phone-builds', appId: 'phoneBuilds', onPhone: 'section', title: 'Phone Builds', subtitle: 'Which app build each phone runs', category: 'systemTools' },
  { id: 'translation-service', appId: 'translationService', onPhone: 'section', title: 'Translation Service', subtitle: 'Translation health and testing', category: 'systemTools' },
  // MedGemma, an optional model (docs/features/medgemma, Admin): web only for now.
  { id: 'medgemma', appId: 'medgemma', onPhone: 'none', title: 'MedGemma', subtitle: 'An optional model that suggests, never decides', category: 'systemTools' },
  // Section id stays 'image-storage' — it is a routing key (deep links,
  // persisted prefs); only the display strings say "media".
  { id: 'image-storage', appId: 'imageStorage', onPhone: 'section', title: 'Media Storage', subtitle: 'Browse stored media', category: 'systemTools' },
  // The phone's section only points to the web admin until it is ported (Q1).
  { id: 'clear-test-data', appId: 'clearTestData', onPhone: 'section', title: 'Clear Test Data', subtitle: 'Find and delete test patients', category: 'systemTools' },
  { id: 'database-backups', appId: 'databaseBackup', onPhone: 'section', title: 'Database Backups', subtitle: 'Create and manage backups', category: 'systemTools' },
  { id: 'data-exchange', appId: 'dataExchange', onPhone: 'section', title: 'Data Exchange', subtitle: 'Export and import patients as FHIR files', category: 'systemTools' },
  { id: 'verify-auth-migration', appId: 'verifyAuthMigration', onPhone: 'section', title: 'Verify Auth Migration', subtitle: 'Test passkeys, 2FA & Zitadel after a move', category: 'systemTools' },

  // Feedback
  { id: 'user-feedback', appId: 'userFeedback', onPhone: 'section', title: 'User Feedback', subtitle: 'Review user feedback and bug reports', category: 'feedback' },
];

/** A section only the phone has. Kept out of AdminSectionId, which names web sections. */
export interface PhoneOnlyAdminSectionMeta {
  appId: string;
  title: string;
  subtitle?: string;
  category: AdminSectionCategory;
}

export const PHONE_ONLY_ADMIN_SECTIONS: PhoneOnlyAdminSectionMeta[] = [
  { appId: 'patientMedia', title: 'Patient Media', subtitle: "Browse all patients' photos and documents", category: 'systemTools' },
  // The web shows these two lists inside Existing Clinicians & Triage; the phone gives them a
  // row of their own (admin parity M1b), so they are not a web section id.
  { appId: 'userLogs', title: 'Edit and Call Logs', subtitle: "Everyone's profile changes and staff calls", category: 'userManagement' },
  { appId: 'testing', title: 'Testing', subtitle: 'Test accounts on this server', category: 'systemTools' },
];

/**
 * Parts of a section the phone has that stay on the web admin (Q6, Q7): the phone shows a
 * row that opens the web at the section. Key "<section id>/<part>".
 */
export const ADMIN_WEB_ONLY_PARTS = {
  'database-backups/restore': {
    why: 'Restoring a backup replaces the whole database, so it is done on the web admin.',
  },
  'database-backups/auth-bundle': {
    why: 'A backup with the sign-in data (passkeys, 2FA and the identity database) is made on the web admin, where it is restored.',
  },
  'missions-management/cases-settings': {
    why: "A mission's case settings are set on the web admin, next to the anesthesia lists.",
  },
  'missions-management/anesthesia-settings': {
    why: "A mission's anesthesia settings can be set on the phone. The drug list and the case templates are edited on the web admin.",
  },
  'beta-features/drug-list': {
    why: 'The anesthesia drug list is edited on the web admin, where there is room for it.',
  },
  'beta-features/templates': {
    why: 'Anesthesia case templates are edited on the web admin, where there is room for them.',
  },
  'data-exchange/openemr-sign-in': {
    why: "Connecting to OpenEMR and signing in to it are done on the web admin: the sign-in opens OpenEMR's own page and comes back to the web admin. Sign in there first.",
  },
  'data-exchange/send': {
    why: 'Sending patients to OpenEMR, and sending changes automatically, are set on the web admin, next to the readiness list.',
  },
  'data-exchange/api-access': {
    why: 'FHIR API clients and command-line keys are made on the web admin, which shows each new key once.',
  },
} as const satisfies Record<`${AdminSectionId}/${string}`, { why: string }>;

/** The section with this id, or null. */
export function adminSectionMeta(id: string): AdminSectionMeta | null {
  return ADMIN_SECTIONS.find((s) => s.id === id) ?? null;
}

/** The section the phone calls `appId` (phone-only sections are not in this list), or null. */
export function adminSectionByAppId(appId: string): AdminSectionMeta | null {
  return ADMIN_SECTIONS.find((s) => s.appId === appId) ?? null;
}

// ── Permissions ──

export enum AdminPermission {
  MANAGE_USERS = 'manage_users',
  MANAGE_ADMINS = 'manage_admins',
  VIEW_ANALYTICS = 'view_analytics',
  MANAGE_NOTIFICATIONS = 'manage_notifications',
  MANAGE_SETTINGS = 'manage_settings',
  DELETE_DATA = 'delete_data',
}

// ── Pagination Defaults ──

export const DEFAULT_PAGE_SIZE = 20;
export const DEFAULT_PAGE = 1;

// ── Object Storage Taxonomy ──
//
// Maps the key prefixes that upload routes write to (see storageService.upload's
// `basePath` values) into admin-facing categories. Keys look like
// `{env}/{prefix}/{scopeId}/{timestamp}-{fileName}`, so the segment after the
// prefix is the patient/chat/thread/user id the file belongs to.
//
// `backups/` and `setup-temp/` are deliberately absent — they are not media and
// are managed by the Database Backups section instead.

export const STORAGE_CATEGORIES: StorageCategory[] = [
  {
    id: 'patient-media',
    label: 'Patient Media',
    description: 'Photos and documents attached to patient charts',
    group: 'clinical',
    // `patient-photos/` is the legacy path this feature wrote to before
    // `patient-media/`. Real objects still live under it — the patient and
    // admin delete routes both clean it up as "legacy" — so the browser has to
    // list both or those files stay invisible.
    prefixes: ['patient-media/', 'patient-photos/'],
    ownerKind: 'patient', // scopeId = patient uuid
  },
  {
    id: 'telegram-photos',
    label: 'Patient Photos (Telegram)',
    description: 'Images exchanged with patients over Telegram',
    group: 'clinical',
    prefixes: ['telegram/photos/'],
    ownerKind: 'patient', // scopeId = telegram chat id → patients.telegramChatId
  },
  {
    id: 'telegram-audio',
    label: 'Patient Audio (Telegram)',
    description: 'Voice notes exchanged with patients over Telegram',
    group: 'clinical',
    prefixes: ['telegram/audio/'],
    ownerKind: 'patient', // scopeId = telegram chat id → patients.telegramChatId
  },
  {
    id: 'internal-messages',
    label: 'Staff Messages',
    description: 'Photos, audio, and documents sent between staff',
    group: 'operational',
    prefixes: [
      'internal-messages-photos/',
      'internal-messages-audio/',
      'internal-messages-documents/',
    ],
    ownerKind: 'staff', // scopeId = internal message thread id
  },
  {
    id: 'medical-licenses',
    label: 'Medical Licenses',
    description: 'License documents uploaded during signup and verification',
    group: 'operational',
    prefixes: ['medical_license/'],
    ownerKind: 'staff', // scopeId = userId (new uploads) or specialty (legacy keys)
  },
  {
    id: 'profile-pictures',
    label: 'Profile Pictures',
    description: 'Staff account profile images',
    group: 'operational',
    prefixes: ['user_pictures/'],
    ownerKind: 'staff', // scopeId = `{userId}_{lastName}`
  },
  {
    id: 'missions',
    label: 'Mission Attachments',
    description: 'Files attached to missions and their hospitals',
    group: 'operational',
    prefixes: ['missions/'],
    ownerKind: 'system', // scopeId = mission id
  },
  {
    id: 'admin-notifications',
    label: 'Admin Broadcasts',
    description: 'Images attached to admin announcements',
    group: 'operational',
    prefixes: ['admin-notifications/'],
    ownerKind: 'system', // no scope segment
  },
  {
    id: 'feedback',
    label: 'User Feedback',
    description: 'Screenshots attached to feedback and bug reports',
    group: 'operational',
    prefixes: ['feedback/'],
    ownerKind: 'staff', // scopeId = uploader's user id
  },
  {
    id: 'branding',
    label: 'Organization Logo',
    description: 'The logo uploaded in Organization Profile, and its generated sizes',
    group: 'operational',
    prefixes: ['branding/'],
    ownerKind: 'system', // scopeId = logo hash
  },
];

export const STORAGE_GROUP_LABELS: Record<StorageCategoryGroup, string> = {
  clinical: 'Clinical Operations',
  operational: 'Operational Data',
};

export const STORAGE_GROUP_ORDER: StorageCategoryGroup[] = [
  'clinical',
  'operational',
];

// ── Profile Update Request Field Labels ──

export const PROFILE_UPDATE_FIELD_LABELS: Record<string, string> = {
  doctorSpecialty: 'Clinician Specialty',
  accountType: 'Account Type',
};
