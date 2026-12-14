import React from 'react';
import { StyleSheet } from 'react-native';
import { render } from '@testing-library/react-native';
import { BulkPatientCard } from '../BulkPatientCard';
import { ThemeProvider } from '../../../contexts/ThemeContext';
import type { ParsedPatientRow } from '../../../utils/csvParser';

// The edit-mode inputs pull in gesture-handler natives jest doesn't have; view mode needs none.
jest.mock('../../form/TextInputField', () => ({ TextInputField: () => null }));
jest.mock('../../form/RadioCardField', () => ({ RadioCardField: () => null }));

const row: ParsedPatientRow = {
  id: 2,
  firstName: 'Omar',
  lastName: 'Saleh',
  dob: '1960-03-14',
  gender: 'Male',
  language: 'Arabic',
  chiefComplaint: '',
  problems: '',
  surgeries: '',
  familyHistory: 'Mother: type 2 diabetes; Father: hypertension and stroke at 60',
  currentMeds: '',
  allergies: '',
  city: 'Irbid',
  country: 'Jordan',
  phone: { countryCode: '+962', phoneNumber: '791234567' },
  specialty: '',
  status: '',
  missionId: '',
  hospital: '',
};

describe('BulkPatientCard preview', () => {
  it('lets the family history cell wrap over the full card width', () => {
    const { getByText } = render(
      <ThemeProvider>
        <BulkPatientCard
          patient={row}
          isEditing={false}
          onToggleEdit={() => {}}
          onUpdate={() => {}}
          getCellIssue={() => undefined}
          missions={[]}
        />
      </ThemeProvider>,
    );
    const value = getByText(/Mother: type 2 diabetes/);
    expect(value.props.numberOfLines).toBe(3);
    // Short cells stay one line.
    expect(getByText('Irbid').props.numberOfLines).toBe(1);
    // Its cell spans the card instead of half of it.
    let cell: any = value.parent;
    while (cell && StyleSheet.flatten(cell.props.style)?.width === undefined) cell = cell.parent;
    expect(StyleSheet.flatten(cell.props.style).width).toBe('100%');
  });
});
