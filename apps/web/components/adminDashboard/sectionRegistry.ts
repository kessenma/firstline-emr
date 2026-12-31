import type { LucideIcon } from "lucide-react";
import {
  ArrowLeftRight,
  Users,
  UserCheck,
  UserX,
  BriefcaseMedical,
  ShieldCheck,
  RotateCcw,
  ChartNoAxesColumn,
  Bell,
  Trash2,
  BotMessageSquare,
  UserPlus,
  Image,
  BarChart2,
  ShieldAlert,
  Languages,
  Database,
  Globe,
  AlertTriangle,
  MessageSquare,
  ClipboardList,
  HardDriveDownload,
  Building2,
  Scale,
  Send,
  SlidersHorizontal,
  FlaskConical,
  LockKeyhole,
  ScrollText,
  Palette,
  Smartphone,
  Blocks,
  Sparkles,
} from "lucide-react";
import type { AdminSectionCategory, AdminSectionId } from "@firstline/shared/admin";
import { ADMIN_CATEGORY_LABELS, ADMIN_CATEGORY_ORDER, adminSectionMeta } from "@firstline/shared/admin";
import type { SectionReload } from "./refreshSection";

import NewSignupsView from "./sections/new-signups/NewSignupsView";
import DeniedDoctorsAndTriage from "./sections/denied-users/DeniedDoctorsTriageEvacView";
import ExistingDoctorsTriageEvacView from "./sections/existing-users/ExistingDoctorsTriageEvacView";
import MedOrdersView from "./sections/med-orders/MedOrdersView";
import ForgotPasswordView from "@/components/adminDashboard/sections/forgot-password/ForgotPasswordView";
import AdminManagement from "@/components/adminDashboard/sections/admin-management/AdminManagementView";
import StatisticsView from "@/components/adminDashboard/sections/staistics/views/StatisticsView";
import { PatientIntakeView } from "@/components/adminDashboard/sections/patient-intake/PatientIntakeView";
import AdminUserCreationView from "./sections/user-creation/AdminUserCreationView";
import ProfileUpdateRequestsView from "./sections/profile-update-requests/ProfileUpdateRequestsView";
import TranslationServiceView from "./sections/translation-service/TranslationServiceView";
import MedGemmaAdminView from "./sections/medgemma/MedGemmaAdminView";
import { PowerSyncView } from "./sections/powersync";
import PhoneBuildsView from "./sections/phone-builds/PhoneBuildsView";
import MissionsManagementView from "./sections/missions/MissionsManagementView";
import CareTeamConflictsView from "./sections/care-team-conflicts/CareTeamConflictsView";
import ChartAccessRecordView from "./sections/chart-access/ChartAccessRecordView";
import UserFeedbackView from "./sections/user-feedback/UserFeedbackView";
import MissionRequestsView from "./sections/mission-requests/MissionRequestsView";
import { AdminNotificationsView } from "@/components/adminDashboard/sections/notifications/AdminNotificationsView";
import StaffBotAdminView from "./sections/staff-bot/StaffBotAdminView";
import ClearTestDataView from "@/components/adminDashboard/sections/delete-patients/ClearTestDataView";
import ImageStorageView from "@/components/adminDashboard/sections/image-storage/ImageStorageView";
import AnalyticsView from "@/components/adminDashboard/sections/analytics/AnalyticsView";
import DatabaseBackupsView from "./sections/database-backups/DatabaseBackupsView";
import DataExchangeView from "./sections/data-exchange/DataExchangeView";
import VerifyAuthMigrationView from "./sections/verify-auth-migration/VerifyAuthMigrationView";
import OrganizationProfileView from "./sections/organization/OrganizationProfileView";
import AppearanceView from "./sections/organization/AppearanceView";
import ServerSetupView from "./sections/server-setup/ServerSetupView";
import LegalDocumentsView from "./sections/organization/LegalDocumentsView";
import BetaFeaturesView from "./sections/beta-features/BetaFeaturesView";
import ModulesView from "./sections/modules/ModulesView";
import PrivacySettingsView from "./sections/privacy-settings/PrivacySettingsView";

/** @deprecated Use AdminSectionCategory from @firstline/shared/admin */
export type SectionCategory = AdminSectionCategory;

export interface SectionDefinition {
  id: AdminSectionId;
  /** From the shared list (ADMIN_SECTIONS), as the phone shows it. */
  title: string;
  /** From the shared list: one line under the title on a grid tile, and matched by search. */
  subtitle?: string;
  icon: LucideIcon;
  /** From the shared list (ADMIN_SECTIONS). */
  category: AdminSectionCategory;
  component: React.ComponentType<{ isDialog?: boolean }>;
  /**
   * `queries` when all of the section's data is in React Query: refresh then fetches it again
   * and keeps the section as it is. Left out, refresh mounts the section again
   * (refreshSection.ts; refreshSection.test.ts checks the `queries` ones load nothing else).
   */
  reload?: SectionReload;
}

/** What only the web has: the icon, the view and how it reloads. Titles, subtitles and categories are shared. */
type RegistryEntry = Pick<SectionDefinition, "id" | "icon" | "component" | "reload">;

export const CATEGORY_LABELS = ADMIN_CATEGORY_LABELS;
export const CATEGORY_ORDER = ADMIN_CATEGORY_ORDER;

const registry: RegistryEntry[] = [
  // User Management
  {
    id: "create-user",
    icon: UserPlus,
    component: AdminUserCreationView,
  },
  {
    id: "new-signups",
    icon: Users,
    component: NewSignupsView,
  },
  {
    id: "existing-users",
    icon: UserCheck,
    component: ExistingDoctorsTriageEvacView,
  },
  {
    id: "denied-users",
    icon: UserX,
    component: DeniedDoctorsAndTriage,
    reload: "queries",
  },
  {
    id: "profile-update-requests",
    icon: ShieldAlert,
    component: ProfileUpdateRequestsView,
    reload: "queries",
  },
  {
    id: "admin-management",
    icon: ShieldCheck,
    component: AdminManagement,
  },
  {
    id: "password-reset",
    icon: RotateCcw,
    component: ForgotPasswordView,
  },

  // Notifications
  {
    id: "notifications",
    icon: Bell,
    component: AdminNotificationsView,
  },
  {
    id: "staff-bot",
    icon: Send,
    component: StaffBotAdminView,
    reload: "queries",
  },

  // Clinical Operations
  {
    id: "medical-orders",
    icon: BriefcaseMedical,
    component: MedOrdersView,
    reload: "queries",
  },
  {
    id: "care-team-conflicts",
    icon: AlertTriangle,
    component: CareTeamConflictsView,
  },
  {
    id: "chart-access-record",
    icon: ScrollText,
    component: ChartAccessRecordView,
    reload: "queries",
  },

  // Patient Intake
  {
    id: "telegram-bot-settings",
    icon: BotMessageSquare,
    component: PatientIntakeView,
  },

  // Organization
  {
    id: "organization-profile",
    icon: Building2,
    component: OrganizationProfileView,
    reload: "queries",
  },
  {
    id: "appearance",
    icon: Palette,
    component: AppearanceView,
    reload: "queries",
  },
  {
    id: "privacy-settings",
    icon: LockKeyhole,
    component: PrivacySettingsView,
    reload: "queries",
  },
  {
    id: "legal-documents",
    icon: Scale,
    component: LegalDocumentsView,
    reload: "queries",
  },
  {
    id: "modules",
    icon: Blocks,
    component: ModulesView,
    reload: "queries",
  },
  {
    id: "beta-features",
    icon: FlaskConical,
    component: BetaFeaturesView,
    reload: "queries",
  },

  // Missions
  {
    id: "missions-management",
    icon: Globe,
    component: MissionsManagementView,
  },
  {
    id: "mission-join-requests",
    icon: ClipboardList,
    component: MissionRequestsView,
  },

  // Analytics & Statistics
  {
    id: "statistics",
    icon: ChartNoAxesColumn,
    component: StatisticsView,
    reload: "queries",
  },
  {
    id: "analytics-dashboard",
    icon: BarChart2,
    component: AnalyticsView,
  },

  // System Tools
  {
    id: "server-setup",
    icon: SlidersHorizontal,
    component: ServerSetupView,
    reload: "queries",
  },
  {
    id: "powersync-service",
    icon: Database,
    component: PowerSyncView,
  },
  {
    id: "phone-builds",
    icon: Smartphone,
    component: PhoneBuildsView,
    reload: "queries",
  },
  {
    id: "translation-service",
    icon: Languages,
    component: TranslationServiceView,
  },
  {
    id: "medgemma",
    icon: Sparkles,
    component: MedGemmaAdminView,
  },
  {
    id: "image-storage",
    icon: Image,
    component: ImageStorageView,
  },
  {
    id: "clear-test-data",
    icon: Trash2,
    component: ClearTestDataView,
  },
  {
    id: "database-backups",
    icon: HardDriveDownload,
    component: DatabaseBackupsView,
  },
  {
    id: "data-exchange",
    icon: ArrowLeftRight,
    component: DataExchangeView,
  },
  {
    id: "verify-auth-migration",
    icon: ShieldCheck,
    component: VerifyAuthMigrationView,
    reload: "queries",
  },

  // Feedback
  {
    id: "user-feedback",
    icon: MessageSquare,
    component: UserFeedbackView,
  },
];

/**
 * Title and category of a registry entry, from the shared list. Throws on an id the
 * shared list lacks, so a section can't be added to one dashboard only (the test in
 * sectionRegistry.test.ts says the same without loading the views).
 */
function withSharedMeta(entry: RegistryEntry): SectionDefinition {
  const meta = adminSectionMeta(entry.id);
  if (!meta) throw new Error(`Admin section ${entry.id} is missing from @firstline/shared/admin`);
  return { ...entry, title: meta.title, subtitle: meta.subtitle, category: meta.category };
}

export const sections: SectionDefinition[] = registry.map(withSharedMeta);

export function getSectionsByCategory(): Map<AdminSectionCategory, SectionDefinition[]> {
  const grouped = new Map<AdminSectionCategory, SectionDefinition[]>();
  for (const category of ADMIN_CATEGORY_ORDER) {
    grouped.set(category, []);
  }
  for (const section of sections) {
    grouped.get(section.category)!.push(section);
  }
  return grouped;
}
