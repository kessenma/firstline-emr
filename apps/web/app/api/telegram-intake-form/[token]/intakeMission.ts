// apps/web/app/api/telegram-intake-form/[token]/intakeMission.ts
//
// Which mission a sent intake form puts the patient in. A patient the bot just registered has no
// mission yet and joins the active intake mission (README F23), with its default hospital. A
// patient who already has one keeps it: staff chose it, and it decides where their messages go
// (a mission on the patient portal keeps its patients there, docs/features/patient-portal D19);
// moving them would sign them out of the portal they filled the form from.

export interface ActiveIntakeMission {
  id: string;
  defaultIntakeHospital?: string | null;
}

export function intakeMissionTag(
  patientMissionId: string | null | undefined,
  active: ActiveIntakeMission | null | undefined,
): { missionId?: string; hospital?: string } {
  if (patientMissionId || !active) return {};
  return {
    missionId: active.id,
    ...(active.defaultIntakeHospital ? { hospital: active.defaultIntakeHospital } : {}),
  };
}
