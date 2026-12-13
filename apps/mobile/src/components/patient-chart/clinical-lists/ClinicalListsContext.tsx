// apps/mobile/src/components/patient-chart/clinical-lists/ClinicalListsContext.tsx
// Shares one clinical-lists view model between the list block and its add/edit sheet, which
// must be siblings (a sheet inside another sheet doesn't open; see the chart CLAUDE.md).
// The rows come from PatientChartContext (usePatientListItems), so the dashboard card and the
// block read the same query.
import React, { createContext, useContext, type ReactNode } from 'react';
import { usePatientChart } from '../PatientChartContext';
import {
  useClinicalListsViewModel,
  type ClinicalListsViewModel,
} from './useClinicalListsViewModel';

const ClinicalListsContext = createContext<ClinicalListsViewModel | undefined>(undefined);

export function ClinicalListsProvider({ children }: { children: ReactNode }) {
  const { patientInfo, listItems, loadingListItems, listItemsError, refreshListItems } =
    usePatientChart();
  const vm = useClinicalListsViewModel({
    patientId: patientInfo?.id ?? '',
    items: listItems,
    loading: loadingListItems,
    error: listItemsError,
    refresh: refreshListItems,
  });
  return <ClinicalListsContext.Provider value={vm}>{children}</ClinicalListsContext.Provider>;
}

export function useClinicalLists(): ClinicalListsViewModel {
  const vm = useContext(ClinicalListsContext);
  if (!vm) throw new Error('useClinicalLists must be used within ClinicalListsProvider');
  return vm;
}

export default ClinicalListsContext;
