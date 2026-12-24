// apps/mobile/src/components/patient-chart/medications/useRxOrderForm.ts

import { useState, useMemo, useCallback } from 'react';
import { Alert } from 'react-native';
import { apiClient } from '../../../services/api';
import { useAuth } from '../../../contexts/AuthContext';
import { usePatientChart } from '../PatientChartContext';
import type {
  CreateRxOrderPayload,
  Prescription,
} from '@firstline/shared/medications';
import type { EncounterRow } from '@firstline/shared/visits';
import {
  RX_VISIT_WAIT_MS,
  chosenVisitId,
  defaultVisitId,
  isVisitOnlyOnPhone,
  rxVisitStep,
} from '../visits/visitPicker';
import { serverAnswerError } from '../../../utils/logSafe';

interface RxOrderFormState {
  doctorSpecialty: string;
  prescribingDr: string;
  drEmail: string;
  drId: string;
  prescribedDate: Date;
  validTill: Date;
  city: string;
  prescriptions: Prescription[];
}

const emptyPrescription: Prescription = {
  diagnosis: '',
  medication: '',
  dosage: '',
  frequency: '',
};

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

/** `encounters`: the patient's visits on this phone, for the visit picker (Q110). */
export function useRxOrderForm(patientId: string, encounters: readonly EncounterRow[] = []) {
  const { user } = useAuth();
  const { patientInfo, refreshMedications } = usePatientChart();

  const initialState = useMemo((): RxOrderFormState => {
    const specialty = Array.isArray(user?.doctorSpecialty)
      ? user.doctorSpecialty.join(', ')
      : user?.doctorSpecialty || 'Not Selected';
    return {
      doctorSpecialty: specialty,
      prescribingDr: `${user?.firstName || ''} ${user?.lastName || ''}`.trim(),
      drEmail: user?.email || '',
      drId: user?._id || user?.id || '',
      prescribedDate: new Date(),
      validTill: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      city: patientInfo?.city || '',
      prescriptions: [{ ...emptyPrescription }],
    };
  }, [user, patientInfo?.city]);

  const [form, setForm] = useState<RxOrderFormState>(initialState);
  const [isLoading, setIsLoading] = useState(false);

  // The prescription's visit (Q110), as on the web's form: today's open visit until the
  // clinician picks one (undefined = not picked).
  const [visitChoice, setVisitChoice] = useState<string | null | undefined>(undefined);
  const visitDefault = useMemo(() => defaultVisitId([...encounters], new Date()), [encounters]);
  const rxVisitId = chosenVisitId(visitChoice, visitDefault);

  const isFormComplete = useMemo(
    () =>
      form.prescriptions.length > 0 &&
      form.prescriptions.every(
        p =>
          p.diagnosis.trim() &&
          p.medication.trim() &&
          p.dosage.trim() &&
          p.frequency.trim(),
      ),
    [form.prescriptions],
  );

  const updatePrescription = useCallback(
    (index: number, field: keyof Prescription, value: string) => {
      setForm(prev => {
        const updated = [...prev.prescriptions];
        updated[index] = { ...updated[index], [field]: value };
        return { ...prev, prescriptions: updated };
      });
    },
    [],
  );

  const addPrescription = useCallback(() => {
    setForm(prev => ({
      ...prev,
      prescriptions: [...prev.prescriptions, { ...emptyPrescription }],
    }));
  }, []);

  const removePrescription = useCallback((index: number) => {
    setForm(prev => ({
      ...prev,
      prescriptions: prev.prescriptions.filter((_, i) => i !== index),
    }));
  }, []);

  const setValidTill = useCallback((date: Date) => {
    setForm(prev => ({ ...prev, validTill: date }));
  }, []);

  const submit = useCallback(async (): Promise<boolean> => {
    if (!isFormComplete) return false;
    setIsLoading(true);
    try {
      // patientRxUrl / pharmacyQrUrl / pharmacyQrCode are generated server-side;
      // sending blank placeholders for them only risks overwriting the real ones.
      const payload: CreateRxOrderPayload & { encounterId: string | null } = {
        ...form,
        encounterId: rxVisitId,
      };
      const visit = rxVisitId ? encounters.find(e => e.id === rxVisitId) : undefined;
      const visitOnlyOnPhone = !!visit && isVisitOnlyOnPhone(visit);
      // A visit made on this phone uploads through PowerSync: if the server doesn't have it
      // yet, wait for it a few times before giving up (rxVisitStep).
      for (let attempt = 0; ; attempt++) {
        const res = await apiClient.post(
          `/api/patient/${patientId}/medications/rx-order`,
          payload,
        );
        const step = rxVisitStep(res, { visitOnlyOnPhone, attempt });
        if (step === null) throw serverAnswerError(res.error || 'Failed to create RX order.', res.status);
        if (step.kind === 'done') break;
        if (step.kind === 'fail') {
          Alert.alert('Visit not found', step.message);
          return false;
        }
        await wait(RX_VISIT_WAIT_MS);
      }
      await refreshMedications();
      setForm(initialState);
      setVisitChoice(undefined);
      Alert.alert('Success', 'RX Prescription created successfully.');
      return true;
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to create RX order.');
      return false;
    } finally {
      setIsLoading(false);
    }
  }, [form, isFormComplete, patientId, refreshMedications, initialState, rxVisitId, encounters]);

  return {
    form,
    isLoading,
    isFormComplete,
    updatePrescription,
    addPrescription,
    removePrescription,
    setValidTill,
    rxVisitId,
    setRxVisit: setVisitChoice as (visitId: string | null) => void,
    submit,
  };
}
