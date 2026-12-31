// apps/mobile/src/components/admin/sectionComponents.tsx
//
// The icon and view of each phone admin section. Titles, subtitles and the order come from
// utils/adminSections.ts (built from the shared list in @firstline/shared/admin); the type
// below makes every section there have an entry here.

import React from 'react';
import {
  Users,
  UserCheck,
  UserX,
  BriefcaseMedical,
  ShieldCheck,
  ShieldAlert,
  RotateCcw,
  Bell,
  Trash2,
  BotMessageSquare,
  UserPlus,
  Image as ImageIcon,
  Images,
  BarChart2,
  ChartNoAxesColumn,
  Database,
  Smartphone,
  Building2,
  Server,
  Languages,
  FlaskConical,
  Blocks,
  MessageSquare,
  MapPin,
  HardDriveDownload,
  Send,
  ClipboardList,
  History,
  EyeOff,
  TriangleAlert,
  Palette,
  ScrollText,
  ArrowLeftRight,
  type LucideIcon,
} from 'lucide-react-native';
import type { PhoneAdminSectionId } from '../../utils/adminSections';
import { NewSignupsView } from './sections/newSignups';
import { ExistingUsersView } from './sections/existingUsers';
import { AdminManagementView } from './sections/adminManagement';
import { DeniedUsersView } from './sections/deniedUsers';
import { StatisticsView } from './sections/statistics';
import { ImageStorageView } from './sections/imageStorage';
import { PatientMediaView } from './sections/patientMedia';
import { CreateUserView } from './sections/createUser';
import { PasswordResetView } from './sections/passwordReset';
import { UserLogsView } from './sections/userLogs';
import { NotificationsView } from './sections/notifications';
import { StaffBotAdminView } from './sections/staffBot';
import { MedOrdersView } from './sections/medicalOrders';
import { AnalyticsView } from './sections/analytics';
import { PatientIntakeView } from './sections/patientIntake';
import { ClearTestDataView } from './sections/clearTestData';
import { ProfileUpdateRequestsView } from './sections/profileUpdateRequests';
import { TranslationServiceView } from './sections/translationService';
import { BetaFeaturesView } from './sections/betaFeatures';
import { ModulesView } from './sections/modules';
import { OrganizationProfileView } from './sections/organizationProfile';
import { ServerSetupView } from './sections/serverSetup';
import { PowerSyncServiceView } from './sections/powerSyncService';
import { PhoneBuildsView } from './sections/phoneBuilds';
import { UserFeedbackView } from './sections/userFeedback';
import { MissionsView } from './sections/missions';
import { MissionRequestsView } from './sections/missionRequests';
import { BackupView } from './sections/backup';
import { VerifyAuthMigrationView } from './sections/verifyAuthMigration';
import { PrivacySettingsView } from './sections/privacySettings';
import { CareTeamConflictsView } from './sections/careTeamConflicts';
import { ChartAccessRecordIcon, ChartAccessRecordView } from './sections/chartAccessRecord';
import { AppearanceView } from './sections/appearance';
import { LegalDocumentsView } from './sections/legalDocuments';
import { TestingView } from './sections/testing';
import { DataExchangeView } from './sections/dataExchange';

export interface SectionRenderContext {
  isDemo: boolean;
  /** A person to open (route param `email`; Password & 2FA Reset reads it). */
  openEmail?: string | null;
  /**
   * Opens another section of this dashboard in place of the open one and scrolls to it, so a
   * link from one section to another stays in the app when the phone has that section (M7).
   */
  openSection: (id: PhoneAdminSectionId) => void;
}

export interface PhoneSectionView {
  icon: LucideIcon;
  render: (ctx: SectionRenderContext) => React.ReactElement;
}

export const SECTION_VIEWS: Record<PhoneAdminSectionId, PhoneSectionView> = {
  createUser: { icon: UserPlus, render: () => <CreateUserView /> },
  newSignups: { icon: Users, render: () => <NewSignupsView /> },
  existing: { icon: UserCheck, render: () => <ExistingUsersView /> },
  denied: { icon: UserX, render: () => <DeniedUsersView /> },
  profileUpdateRequests: { icon: ShieldAlert, render: () => <ProfileUpdateRequestsView /> },
  addAdmin: { icon: ShieldCheck, render: () => <AdminManagementView /> },
  pwReset: { icon: RotateCcw, render: ({ openEmail }) => <PasswordResetView initialEmail={openEmail} /> },
  userLogs: { icon: History, render: () => <UserLogsView /> },
  notifications: { icon: Bell, render: () => <NotificationsView /> },
  staffBot: { icon: Send, render: () => <StaffBotAdminView /> },
  missions: { icon: MapPin, render: () => <MissionsView /> },
  missionJoinRequests: { icon: ClipboardList, render: () => <MissionRequestsView /> },
  medOrder: { icon: BriefcaseMedical, render: () => <MedOrdersView /> },
  careTeamConflicts: { icon: TriangleAlert, render: () => <CareTeamConflictsView /> },
  chartAccessRecord: { icon: ChartAccessRecordIcon, render: ({ isDemo }) => <ChartAccessRecordView demo={isDemo} /> },
  statistics: { icon: ChartNoAxesColumn, render: () => <StatisticsView /> },
  clearTestData: { icon: Trash2, render: () => <ClearTestDataView /> },
  // Listed only where the server has test accounts on (AdminDashboardView).
  testing: { icon: FlaskConical, render: () => <TestingView /> },
  patientIntake: { icon: BotMessageSquare, render: () => <PatientIntakeView /> },
  imageStorage: { icon: ImageIcon, render: () => <ImageStorageView /> },
  patientMedia: { icon: Images, render: () => <PatientMediaView /> },
  analytics: { icon: BarChart2, render: () => <AnalyticsView /> },
  translationService: { icon: Languages, render: () => <TranslationServiceView /> },
  // The organization profile is read from the server (not synced); locked on a demo.
  // Its "Open Appearance" opens that section here, in the app (M7).
  organizationProfile: { icon: Building2, render: ({ isDemo, openSection }) => <OrganizationProfileView demo={isDemo} onOpenAppearance={() => openSection('appearance')} /> },
  // On a demo the settings are shown and locked, as on the web.
  privacySettings: { icon: EyeOff, render: ({ isDemo }) => <PrivacySettingsView demo={isDemo} /> },
  appearance: { icon: Palette, render: ({ isDemo }) => <AppearanceView demo={isDemo} /> },
  legalDocuments: { icon: ScrollText, render: ({ isDemo }) => <LegalDocumentsView demo={isDemo} /> },
  // Organization modules and the preset; on a demo shown with every switch locked, as on the web.
  modules: { icon: Blocks, render: ({ isDemo }) => <ModulesView demo={isDemo} /> },
  // On a demo the section shows what is on, with every switch locked.
  betaFeatures: { icon: FlaskConical, render: ({ isDemo }) => <BetaFeaturesView demo={isDemo} /> },
  userFeedback: { icon: MessageSquare, render: () => <UserFeedbackView /> },
  serverSetup: { icon: Server, render: () => <ServerSetupView /> },
  powerSyncService: { icon: Database, render: () => <PowerSyncServiceView /> },
  phoneBuilds: { icon: Smartphone, render: () => <PhoneBuildsView /> },
  databaseBackup: { icon: HardDriveDownload, render: () => <BackupView /> },
  dataExchange: { icon: ArrowLeftRight, render: ({ isDemo }) => <DataExchangeView demo={isDemo} /> },
  verifyAuthMigration: { icon: ShieldCheck, render: () => <VerifyAuthMigrationView /> },
};
