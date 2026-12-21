// apps/mobile/src/types/session.ts
//
// The signed-in user as the phone keeps it (AuthContext is its one owner). Built from the
// sign-in answer (apps/web/lib/mobileSession.ts) and refreshed from GET /api/user/{id}.
// Tokens never ride on it: they live in TokenStorage.

export interface SessionUser {
  id: string;
  email: string;
  accountType: 'Doctor' | 'Triage';
  firstName: string;
  lastName: string;
  city: string;
  countries: string[];
  languages: string[];
  doctorSpecialty?: string[];
  image?: string;
  isAdmin: boolean;
  dob?: string | Date;
  gender?: 'Male' | 'Female';
  userSettings?: string;
  userNotifications?: string;
  userMessages?: string;
  userSettingsId?: string;
  approvalDate?: string | null;
  // Authorization status (for WaitingRoom logic)
  authorized?: boolean;
  /** Field names some older screens still read as fallbacks (never set by the server). */
  _id?: string;
  first_name?: string;
  last_name?: string;
}
