// apps/mobile/src/hooks/usePatientDraftViewModel.ts
// View model for patient draft auto-save — mirrors useNoteFormViewModel pattern.
//
// Drafts live in the phone's local-only patient_drafts table and keep the five lists as text,
// one entry per line (plan Q44). Publishing converts that text into list items with the shared
// helpers (utils/patientFormListItems.ts) and inserts the patient and its patient_list_items
// rows in one local transaction: it works offline, and the patient uploads before its items.

import { useState, useCallback, useMemo } from 'react';
import { Alert } from 'react-native';
import { syncRowFromInput, LIST_ITEM_SYNC_COLUMNS } from '@firstline/shared/clinical';
import { useAuth } from '../contexts/AuthContext';
import { usePowerSyncMutation, usePowerSync } from './powersync';
import { TABLES, generateId, dateToIsoString } from '@/db';
import {
  draftTextToFormLists,
  draftTextToListItems,
  formListsDateError,
  formListsToDraftText,
  hasListContent,
  listItemsError,
  type AllergyAnswer,
  type FormLists,
  type MedicationAnswer,
} from '../utils/patientFormListItems';
import { dobToLocalDate, localDateToDateOnly } from '@firstline/shared/patient-utils';
import { newPatientSpecialtyColumns } from '../db/specialtySql';
import { defaultStatusFor } from '@firstline/shared/patient';
import { useStatusSet } from './useStatusSet';

export type { AllergyAnswer, MedicationAnswer };

export interface PatientFormData extends FormLists {
  firstName: string;
  lastName: string;
  dob: Date | null;
  language: string;
  chiefComplaint: string;
  city: string;
  country: string;
  phoneCountryCode: string;
  phoneNumber: string;
  specialty: string;
  missionId: string;
  hospital: string;
}

const emptyForm = (): PatientFormData => ({
  firstName: '',
  lastName: '',
  dob: null,
  language: 'English',
  chiefComplaint: '',
  problems: [],
  surgeries: [],
  surgeryDates: [],
  familyHistory: [],
  familyRelations: [],
  medicationAnswer: '',
  medications: [],
  allergyAnswer: '',
  allergies: [],
  city: '',
  country: '',
  phoneCountryCode: '+972',
  phoneNumber: '',
  specialty: '',
  missionId: '',
  hospital: '',
});

/** Required fields for enabling the "Create Patient" button */
const REQUIRED_FIELDS: (keyof PatientFormData)[] = [
  'firstName',
  'lastName',
];

const LIST_ITEM_INSERT_SQL = `INSERT INTO ${TABLES.PATIENT_LIST_ITEMS}
  (id, ${LIST_ITEM_SYNC_COLUMNS.join(', ')})
  VALUES (?, ${LIST_ITEM_SYNC_COLUMNS.map(() => '?').join(', ')})`;

export function usePatientDraftViewModel() {
  const { user } = useAuth();
  const { service, isInitialized } = usePowerSync();
  const statusSet = useStatusSet();

  const [form, setForm] = useState<PatientFormData>(emptyForm);
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [isDirty, setIsDirty] = useState(false);

  const userId = user?._id || user?.id || '';

  const mutation = usePowerSyncMutation(
    async (variables: { sql: string; params: any[] }) => {
      if (!isInitialized || !service) {
        throw new Error('PowerSync not initialized');
      }
      await service.execute(variables.sql, variables.params);
      return { success: true };
    },
    {
      onError: (error) => {
        console.error('❌ Patient draft mutation failed:', error);
      },
    },
  );

  /** Check if all required fields are filled — controls "Create Patient" button */
  const isValid = useMemo(() => {
    return REQUIRED_FIELDS.every((key) => {
      const val = form[key];
      if (typeof val === 'string') return val.trim().length > 0;
      return val !== null && val !== undefined;
    });
  }, [form]);

  /** Check if the form has any content (for auto-save — don't save empty forms) */
  const hasContent = useMemo(() => {
    return !!(
      form.firstName.trim() ||
      form.lastName.trim() ||
      form.chiefComplaint.trim() ||
      form.city.trim() ||
      form.country.trim() ||
      form.phoneNumber.trim() ||
      hasListContent(form)
    );
  }, [form]);

  const updateField = useCallback(<K extends keyof PatientFormData>(
    key: K,
    value: PatientFormData[K],
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setIsDirty(true);
  }, []);

  const resetForm = useCallback(() => {
    setForm(emptyForm());
    setEditingDraftId(null);
    setIsDirty(false);
  }, []);

  /**
   * The patient columns shared by the draft row and the published patient row. The specialty
   * column differs by table: the draft's own (`patient_drafts`, local only), or the new
   * patient's from db/specialtySql.ts.
   */
  const buildPatientData = useCallback((specialtyColumns: Record<string, string | null>) => {
    const now = dateToIsoString(new Date());
    return {
      first_name: form.firstName.trim() || null,
      last_name: form.lastName.trim() || null,
      // The calendar date (YYYY-MM-DD): a local-midnight ISO time is the day before in UTC east of
      // Greenwich, which the server then stored.
      dob: form.dob ? localDateToDateOnly(form.dob) : null,
      language: form.language || null,
      chief_complaint: form.chiefComplaint.trim() || null,
      city: form.city.trim() || null,
      country: form.country || null,
      phone: form.phoneNumber
        ? JSON.stringify({
            countryCode: form.phoneCountryCode,
            phoneNumber: form.phoneNumber,
          })
        : null,
      ...specialtyColumns,
      mission_id: form.missionId || null,
      hospital: form.hospital || null,
      created_by_id: userId || null,
      updated_at: now,
    };
  }, [form, userId]);

  /** The draft row: patient columns plus the lists as text (one entry per line). */
  const buildDraftData = useCallback(
    () => ({
      ...buildPatientData({ specialties: form.specialty ? JSON.stringify([form.specialty]) : null }),
      ...formListsToDraftText(form),
    }),
    [buildPatientData, form],
  );

  /** Save current form as a draft (create or update). Does NOT reset form. */
  const saveDraft = useCallback(async () => {
    if (!hasContent) return false;

    const data = buildDraftData();
    const now = dateToIsoString(new Date());

    try {
      if (editingDraftId) {
        // Update existing draft
        const fields = Object.keys(data);
        const setClause = fields.map((f) => `${f} = ?`).join(', ');
        const values = Object.values(data);

        await mutation.mutateAsync({
          sql: `UPDATE ${TABLES.PATIENT_DRAFTS} SET ${setClause} WHERE id = ?`,
          params: [...values, editingDraftId],
        });
      } else {
        // Create new draft in local-only patient_drafts table
        const draftId = generateId();
        await mutation.mutateAsync({
          sql: `INSERT INTO ${TABLES.PATIENT_DRAFTS}
                (id, ${Object.keys(data).join(', ')}, created_at)
                VALUES (?, ${Object.keys(data).map(() => '?').join(', ')}, ?)`,
          params: [
            draftId,
            ...Object.values(data),
            now,
          ],
        });
        setEditingDraftId(draftId);
      }
      setIsDirty(false);
      return true;
    } catch (err) {
      console.error('Auto-save failed:', err);
      return false;
    }
  }, [hasContent, buildDraftData, editingDraftId, mutation]);

  /**
   * Publish the form: inserts the patient (synced, without the old history text) and one
   * patient_list_items row per list entry in one local transaction, then deletes the draft.
   */
  const publishPatient = useCallback(async () => {
    if (!isValid) {
      Alert.alert('Error', 'Please fill in all required fields.');
      return false;
    }

    // A surgery date the chart wouldn't take gets its own message (Q68).
    const dateError = formListsDateError(form);
    if (dateError) {
      Alert.alert('Check the lists', dateError);
      return false;
    }

    // Convert the lists the same way a saved draft converts (text → shared helpers → items),
    // and check them with the API's own validator before anything is written.
    const items = draftTextToListItems(formListsToDraftText(form));
    const itemsError = listItemsError(items);
    if (itemsError) {
      console.warn('Patient lists failed validation:', itemsError);
      Alert.alert('Check the lists', 'One of the list entries is not valid. Shorten or remove it and try again.');
      return false;
    }

    const db = service?.getDatabase();
    if (!isInitialized || !db) {
      Alert.alert('Error', 'Failed to create patient. Please try again.');
      return false;
    }

    setPublishing(true);
    const data = buildPatientData(newPatientSpecialtyColumns(form.specialty ? [form.specialty] : []));
    const now = dateToIsoString(new Date());
    const nowIso = new Date().toISOString();
    const patientId = editingDraftId || generateId();
    const draftId = editingDraftId;

    try {
      await db.writeTransaction(async (tx) => {
        // The synced patients table (uploads as POST /api/patient), then its list rows
        // (uploaded after the patient, in the order written).
        await tx.execute(
          `INSERT INTO ${TABLES.PATIENTS}
           (id, ${Object.keys(data).join(', ')}, status, priority, created_at)
           VALUES (?, ${Object.keys(data).map(() => '?').join(', ')}, ?, ?, ?)`,
          // A new patient starts at the set's first value ('Pre-Op / Not Cleared', or New in a
          // telehealth organization), as the server stores it (org-modules D5).
          [patientId, ...Object.values(data), defaultStatusFor(statusSet), 'Not Selected', now],
        );
        for (const item of items) {
          const row = syncRowFromInput(item, patientId, nowIso, generateId);
          await tx.execute(LIST_ITEM_INSERT_SQL, [
            row.id,
            ...LIST_ITEM_SYNC_COLUMNS.map((c) => row[c]),
          ]);
        }
        // Publishing a saved draft removes it from the local-only drafts table.
        if (draftId) {
          await tx.execute(`DELETE FROM ${TABLES.PATIENT_DRAFTS} WHERE id = ?`, [draftId]);
        }
      });

      resetForm();
      return true;
    } catch (err) {
      console.error('Failed to publish patient:', err);
      Alert.alert('Error', 'Failed to create patient. Please try again.');
      return false;
    } finally {
      setPublishing(false);
    }
  }, [isValid, form, service, isInitialized, buildPatientData, editingDraftId, resetForm, statusSet]);

  /** Load an existing draft into the form */
  const loadDraft = useCallback(async (draftId: string) => {
    if (!service) return;

    try {
      const rows = await service.query<any>(
        `SELECT * FROM ${TABLES.PATIENT_DRAFTS} WHERE id = ? LIMIT 1`,
        [draftId],
      );
      const row = rows[0];
      if (!row) return;

      let phone: { countryCode?: string; phoneNumber?: string } | undefined;
      try {
        if (row.phone && typeof row.phone === 'string') {
          phone = JSON.parse(row.phone);
        }
      } catch {}

      let specialties: string[] = [];
      try {
        if (row.specialties && typeof row.specialties === 'string') {
          specialties = JSON.parse(row.specialties);
        }
      } catch {}

      setForm({
        firstName: row.first_name || '',
        lastName: row.last_name || '',
        dob: dobToLocalDate(row.dob),
        language: row.language || 'English',
        chiefComplaint: row.chief_complaint || '',
        ...draftTextToFormLists(row),
        city: row.city || '',
        country: row.country || '',
        phoneCountryCode: phone?.countryCode || '+972',
        phoneNumber: phone?.phoneNumber || '',
        specialty: specialties[0] || '',
        missionId: row.mission_id || '',
        hospital: row.hospital || '',
      });
      setEditingDraftId(draftId);
      setIsDirty(false);
    } catch (err) {
      console.error('Failed to load draft:', err);
    }
  }, [service]);

  /** Delete a draft by ID */
  const deleteDraft = useCallback(
    async (draftId: string) => {
      return new Promise<boolean>((resolve) => {
        Alert.alert('Delete Draft', 'Are you sure you want to delete this draft?', [
          { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: async () => {
              try {
                await mutation.mutateAsync({
                  sql: `DELETE FROM ${TABLES.PATIENT_DRAFTS} WHERE id = ?`,
                  params: [draftId],
                });
                if (editingDraftId === draftId) {
                  resetForm();
                }
                resolve(true);
              } catch (err) {
                console.error('Failed to delete draft:', err);
                Alert.alert('Error', 'Failed to delete draft.');
                resolve(false);
              }
            },
          },
        ]);
      });
    },
    [mutation, editingDraftId, resetForm],
  );

  return {
    form,
    updateField,
    resetForm,
    isValid,
    hasContent,
    isDirty,
    editingDraftId,
    saveDraft,
    publishPatient,
    loadDraft,
    deleteDraft,
    publishing,
    loading: mutation.loading,
    error: mutation.error,
  };
}
