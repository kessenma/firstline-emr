// apps/mobile/src/screens/user-profile/components/SpecialtyPickerSheet.tsx
// Bottom sheet for selecting specialties with availability indicators. The names are the
// organization's (cached profile `specialtyFields`, hooks/useSpecialtyChoices.ts, org-modules
// D7), plus any name already selected that is no longer offered, so it can be taken off.

import React, { useMemo } from 'react';
import { MultiSelectSheet, MultiSelectOption } from '../../../components/form';
import { useAvailableSpecialties } from '../../../hooks/useAvailableSpecialties';
import { useSpecialtyChoices, type SpecialtyHolder } from '../../../hooks/useSpecialtyChoices';

interface SpecialtyPickerSheetProps {
  visible: boolean;
  onClose: () => void;
  selectedSpecialties: string[];
  onSelectionChange: (specialties: string[]) => void;
  /** Show green/red availability dots. Defaults to false for profile picker, true for patient triage. */
  showAvailability?: boolean;
  /** Whose names: a patient's (triage) or a person's (profile). Defaults by showAvailability. */
  holder?: SpecialtyHolder;
  /** Drawn above the list (triage: MedGemma's suggestion). */
  header?: React.ReactNode;
}

export const SpecialtyPickerSheet: React.FC<SpecialtyPickerSheetProps> = ({
  visible,
  onClose,
  selectedSpecialties,
  onSelectionChange,
  showAvailability = false,
  holder,
  header,
}) => {
  const { hasSpecialty } = useAvailableSpecialties();
  const choices = useSpecialtyChoices(holder ?? (showAvailability ? 'patients' : 'people'), selectedSpecialties);

  const options: MultiSelectOption[] = useMemo(
    () =>
      choices.map(specialty => ({
        label: specialty,
        value: specialty,
        ...(showAvailability ? { available: hasSpecialty(specialty) } : {}),
      })),
    [choices, showAvailability, hasSpecialty]
  );

  return (
    <MultiSelectSheet
      visible={visible}
      onClose={onClose}
      title="Select Specialties"
      options={options}
      selectedValues={selectedSpecialties}
      onSelectionChange={onSelectionChange}
      searchable={true}
      minSelections={0}
      maxSelections={2}
      snapPoint={70}
      showAvailabilityIndicators={showAvailability}
      header={header}
    />
  );
};

export default SpecialtyPickerSheet;
