// apps/mobile/src/screens/PatientDashboardScreen.tsx
// Main entry point for Patient Dashboard Screen - uses view/viewmodel architecture

import React from 'react';
import { PatientDashboardScreenView } from './patient-dashboard';
import { useSecureScreen } from '../hooks/useSecureScreen';

interface PatientDashboardScreenProps {
  // No props needed - user comes from AuthContext
}

export default function PatientDashboardScreen({}: PatientDashboardScreenProps) {
  // The patient list and its search show patient names: screen protection while in view
  // (utils/patientNameScreens.ts).
  useSecureScreen();
  return <PatientDashboardScreenView />;
}
