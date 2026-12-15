# Patient Chart Components

This directory contains the mobile app's patient chart interface, organized into modular components similar to the web app structure.

## Structure

```
patient-chart/
├── README.md                      # This file
├── PatientChartContext.tsx        # Context provider for patient data
├── PatientChartView.tsx           # Main tabbed interface
├── PatientChartDashboardView.tsx  # Dashboard (cards) layout of the chart
├── patient-info/                  # Patient information section
├── notes/                         # Clinical notes section
├── medications/                   # Medications & prescriptions section
├── media-gallery/                 # Images & documents section
├── messaging/                     # Patient messaging section
├── video-call/                    # Video consultations section
└── hooks/                         # Chart-specific hooks
```

There is no barrel file at the top of this folder: import from the file itself.

## Usage

### Basic Setup

The patient chart is accessed via the `PatientChartScreen` which wraps the view with the context provider:

```tsx
import { PatientChartProvider } from '../components/patient-chart/PatientChartContext';
import { PatientChartView } from '../components/patient-chart/PatientChartView';

<PatientChartProvider patientId={patientId}>
  <PatientChartView onBack={handleBack} />
</PatientChartProvider>
```

### Using the Context

Access patient data and operations from any component within the provider:

```tsx
import { usePatientChart } from '../components/patient-chart/PatientChartContext';

function MyComponent() {
  const {
    patientInfo,
    notes,
    medications,
    rxOrders,
    medOrders,
    photos,
    fetchPatientData,
    addRxOrder,
    addMedOrder,
  } = usePatientChart();

  // Use the data...
}
```

## Features

### 6 Main Sections

1. **Patient Info** - Demographics, contact info, medical history
2. **Notes** - Clinical notes, SOAP notes, draft notes
3. **Medications** - Rx orders, med orders, prescriptions
4. **Images** - Patient photos, documents, imaging
5. **Messaging** - Communication with patient via Telegram/SMS
6. **Video** - Video consultation interface

### State Management

The context provides:
- Loading states for each section
- Error handling
- Automatic data fetching on mount
- Manual refresh capabilities
- CRUD operations for each data type

### Key Features

- **Tabbed Interface** - Easy navigation between sections
- **Pull to Refresh** - Update data with a simple gesture
- **Offline Support** - (Coming soon) Cache data locally
- **Real-time Updates** - (Coming soon) WebSocket integration

## Development

### Adding a New Section Component

1. Create a new directory for your section (e.g., `new-section/`)
2. Create the component file: `new-section/NewSectionView.tsx`
3. Use the context hook to access data
4. Add the tab to `PatientChartView.tsx`
5. Export from the section's index file

Example:

```tsx
// new-section/NewSectionView.tsx
import React from 'react';
import { View, Text } from 'react-native';
import { usePatientChart } from '../PatientChartContext';

export const NewSectionView = () => {
  const { patientInfo } = usePatientChart();
  
  return (
    <View>
      <Text>New Section for {patientInfo?.patientName}</Text>
    </View>
  );
};
```

### Extending the Context

To add new data or operations to the context:

1. Add the state to `PatientChartContext.tsx`
2. Add the type to `PatientChartContextType` interface
3. Create fetch/update functions
4. Add to the context value object
5. Export any new types

## API Integration

The context uses your mobile app's API configuration:

- `getApiUrl()` - Handles API endpoint URLs
- Standard fetch with error handling
- Existing type definitions from `../../types/`

## Compatibility

This structure follows the web app's patient chart structure and the existing type definitions.
The old `PatientViewModelContext` and `screens/patient-detail` screens it replaced have been removed.

## Next Steps

- [ ] Implement individual section components
- [ ] Add form components for editing data
- [ ] Implement real-time updates
- [ ] Add offline caching
- [ ] Create unit tests for each section
- [ ] Add accessibility features
- [ ] Implement deep linking to specific sections

## Related Files

- `/screens/PatientChartScreen.tsx` - Screen wrapper
- `/types/patient.ts` - Patient type definitions
- `/types/notes.ts` - Note type definitions
- `/types/medOrders.ts` - Medication order type definitions