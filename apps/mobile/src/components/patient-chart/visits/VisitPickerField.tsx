// apps/mobile/src/components/patient-chart/visits/VisitPickerField.tsx
// "Visit" field on the note and prescription forms (Q110). Choices and default:
// visitPicker.ts; the visits come from the local table, so visits made offline are listed too.
import React, { useMemo } from 'react';
import type { EncounterRow } from '@firstline/shared/visits';
import { SingleSelectField } from '../../form/SelectField';
import { NO_VISIT, visitIdFromPicker, visitOptions } from './visitPicker';

interface Props {
  encounters: readonly EncounterRow[];
  /** The visit to save; null = no visit. */
  value: string | null;
  onChange: (visitId: string | null) => void;
  disabled?: boolean;
}

export const VisitPickerField: React.FC<Props> = ({ encounters, value, onChange, disabled }) => {
  const options = useMemo(() => visitOptions(encounters, value), [encounters, value]);
  return (
    <SingleSelectField
      label="Visit"
      options={options}
      value={value ?? NO_VISIT}
      onChange={(v) => onChange(visitIdFromPicker(v))}
      disabled={disabled}
      clearable={false}
    />
  );
};
