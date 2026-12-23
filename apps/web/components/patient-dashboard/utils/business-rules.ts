// Docs: https://docs.firstline.care/clinicians/triage/
// Re-export business rules from the shared package
export {
  canEditSpecialty,
  getFilteredStatusOptions,
  getFilteredPriorityOptions,
  getSpecialtyTooltipMessage,
  isTriageUser,
  isDoctorUser as isDoctor,
} from '@firstline/shared/patient-dashboard';
export type { DashboardUserSession as UserSession } from '@firstline/shared/patient-dashboard';
