// apps/mobile/src/components/patient-chart/PatientChartContext.tsx
// Context provider for patient chart data and operations - mobile version
// HYBRID POWERSYNC APPROACH:
// READS: Patient data from PowerSync (offline-first, real-time updates)
// WRITES: Via API (server handles, then syncs back through PowerSync), except the clinical
// lists and the care team, which are local PowerSync writes uploaded by the connector.

import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  ReactNode,
  useMemo,
  useEffect,
} from 'react';
import { mergeChartPhotos, stillPending, type ChartPhoto } from '../../utils/chartPhotos';
import { photoQueueEvents } from '../../services/patientPhotoQueueEvents';
import { PatientInfoViewModel } from '../../viewModels/PatientInfoViewModel';
import { usePatient } from '../../hooks/usePatients';
import { usePatientListItems } from '../../hooks/usePatientListItems';
import { usePowerSyncQuery } from '../../hooks/powersync';
import { TABLES } from '../../db/powerSyncSchema';
import type { ListItemRow } from '@firstline/shared/clinical';
import type { RxOrder, CareTeamMember, CareTeamConflict } from '../../types/patient';
import type { MedOrder } from '../../types/medOrders';
import type { Note } from '../../types/notes';
import { useCareTeam } from '../../hooks/useCareTeamActions';
import { useCareTeamConflicts } from '../../hooks/useCareTeamConflicts';
import { dobToLocalDate, getAnonymizedName } from '@firstline/shared/patient-utils';
import type { VideoCallSession, VideoCallStatus } from '@firstline/shared/video-call';

// Re-export types for convenience
export interface PatientInfo {
  id: string;
  patientName: string;
  firstName?: string;
  lastName: string;
  city: string;
  gender: string;
  /** Null when the patient has no date of birth on record. Screens show "N/A", as the web chart does. */
  dob: Date | null;
  country: string;
  language: string;
  phone: {
    countryCode: string;
    phoneNumber: string;
  };
  email?: string;
  patientID: string;
  telegramChatId?: string;
  doctorEmail?: string;
  priority?: string;
  status?: string;
  chiefComplaint?: string;
  diagnosis?: string;
  hospital?: string;
  missionId?: string;
  missionName?: string;
  dashboardNotes?: string;
  /** Server-assigned record number; null until a patient created offline reaches the server. */
  mrn?: number | null;
  /** Typed height and weight, as entered with their UCUM unit (Q74). */
  heightValue: number | null;
  heightUnit: string | null;
  weightValue: number | null;
  weightUnit: string | null;
}

export interface MediaItem {
  id?: string;
  url: string;
  uploadedAt: Date;
  caption?: string;
  type?: 'image' | 'video' | 'pdf';
}

export type { Note, RxOrder, MedOrder };

// Context interface
interface PatientChartContextType {
  // Patient Info
  patientInfo: PatientInfo | null;
  patientViewModel: PatientInfoViewModel | null;
  loadingPatientInfo: boolean;
  patientError: string | null;

  // Notes
  notes: Note[];
  draftNotes: Note[];
  loadingNotes: boolean;
  notesError: string | null;

  // Medications
  rxOrders: RxOrder[];
  medOrders: MedOrder[];
  loadingMedications: boolean;
  medicationsError: string | null;

  // Clinical lists (problems, surgeries, family history, allergies, medicines), local rows
  listItems: ListItemRow[];
  loadingListItems: boolean;
  listItemsError: string | null;
  refreshListItems: () => Promise<void>;

  // Media
  photos: MediaItem[];
  loadingMedia: boolean;
  mediaError: string | null;

  // Video call log
  videoCalls: VideoCallSession[];
  loadingVideoCalls: boolean;

  // Care Team
  careTeam: CareTeamMember[];
  isCurrentUserOnTeam: boolean;
  isCurrentUserLead: boolean;
  careTeamConflicts: CareTeamConflict[];
  hasCareTeamConflict: boolean;

  // UI State
  activeTab: string;
  setActiveTab: (tab: string) => void;
  isExpanded: boolean;
  toggleExpand: () => void;

  // Actions
  fetchPatientData: () => Promise<void>;
  refreshPatientInfo: () => Promise<void>;
  refreshNotes: () => Promise<void>;
  refreshMedications: () => Promise<void>;
  refreshMedia: () => Promise<void>;

  // CRUD Operations
  setPatientInfo: (info: PatientInfo | null) => void;
  addRxOrder: (order: RxOrder) => void;
  addMedOrder: (order: MedOrder) => void;
  /** A photo this phone just uploaded: listed until the sync brings its row back. */
  addUploadedPhoto: (photo: ChartPhoto) => void;
}

// Create context
const PatientChartContext = createContext<PatientChartContextType | undefined>(
  undefined,
);

// Hook to use context
export const usePatientChart = () => {
  const context = useContext(PatientChartContext);
  if (!context) {
    throw new Error('usePatientChart must be used within PatientChartProvider');
  }
  return context;
};

// Provider props
interface PatientChartProviderProps {
  children: ReactNode;
  patientId: string;
  initialTab?: string;
}

// Provider component
export const PatientChartProvider: React.FC<PatientChartProviderProps> = ({
  children,
  patientId,
  initialTab,
}) => {
  // State
  const [activeTab, setActiveTab] = useState(initialTab || 'patient-info');
  const [isExpanded, setIsExpanded] = useState(false);

  // ========================================
  // READS: Patient data from PowerSync (offline-first)
  // ========================================
  const {
    patient: powerSyncPatient,
    loading: powerSyncLoading,
    error: powerSyncError,
    refresh: powerSyncRefresh,
  } = usePatient(patientId);

  console.log('📊 [PatientChart] PowerSync patient loaded:', powerSyncPatient?.id);

  // Lookup mission name from PowerSync
  const missionQuery = usePowerSyncQuery<{ name: string }>(
    `SELECT name FROM ${TABLES.MISSIONS} WHERE id = ? LIMIT 1`,
    powerSyncPatient?.missionId ? [powerSyncPatient.missionId] : ['__none__'],
    { enabled: !!powerSyncPatient?.missionId },
  );
  const missionName = missionQuery.data?.[0]?.name || undefined;

  // Transform PowerSync data to PatientInfo format
  const patientInfo = useMemo((): PatientInfo | null => {
    if (!powerSyncPatient) return null;

    return {
      id: powerSyncPatient.id,
      patientName: getAnonymizedName(powerSyncPatient.firstName, powerSyncPatient.lastName),
      firstName: powerSyncPatient.firstName || '',
      lastName: powerSyncPatient.lastName || '',
      city: powerSyncPatient.city || '',
      country: powerSyncPatient.country || '',
      language: powerSyncPatient.language || '',
      gender: powerSyncPatient.gender || '',
      // Calendar date at local midnight: new Date(<stored timestamp>) is a day early west of UTC.
      // No date of birth (or one that cannot be read) stays null: never a made-up date.
      dob: dobToLocalDate(powerSyncPatient.dob),
      phone: {
        countryCode: powerSyncPatient.phone?.countryCode || '',
        phoneNumber: powerSyncPatient.phone?.phoneNumber || '',
      },
      email: powerSyncPatient.email || '',
      patientID: powerSyncPatient.id,
      telegramChatId: powerSyncPatient.telegramChatId || '',
      doctorEmail: powerSyncPatient.doctor?.email || '',
      priority: powerSyncPatient.priority || '',
      status: powerSyncPatient.status || '',
      chiefComplaint: powerSyncPatient.chiefComplaint || '',
      diagnosis: powerSyncPatient.diagnosis || '',
      hospital: powerSyncPatient.hospital || '',
      missionId: powerSyncPatient.missionId || undefined,
      missionName,
      dashboardNotes: powerSyncPatient.dashboardNotes || undefined,
      mrn:
        powerSyncPatient.mrn != null && Number.isFinite(Number(powerSyncPatient.mrn))
          ? Number(powerSyncPatient.mrn)
          : null,
      heightValue: powerSyncPatient.heightValue ?? null,
      heightUnit: powerSyncPatient.heightUnit ?? null,
      weightValue: powerSyncPatient.weightValue ?? null,
      weightUnit: powerSyncPatient.weightUnit ?? null,
    };
  }, [powerSyncPatient, missionName]);

  // Create PatientViewModel from PowerSync data — pass all available fields
  const patientViewModel = useMemo((): PatientInfoViewModel | null => {
    if (!powerSyncPatient) return null;
    return new PatientInfoViewModel(powerSyncPatient);
  }, [powerSyncPatient]);

  const loadingPatientInfo = powerSyncLoading;
  const patientError = powerSyncError?.message || null;

  // For setPatientInfo - data comes from PowerSync, kept for backward compatibility
  const setPatientInfoLocal = useCallback((_info: PatientInfo | null) => {
    console.log('⚠️ [PatientChart] setPatientInfo called - data should come from PowerSync');
  }, []);

  // ========================================
  // READS: Notes from PowerSync (offline-first)
  // ========================================
  const notesQuery = usePowerSyncQuery<any>(
    `SELECT * FROM ${TABLES.NOTES} WHERE patient_id = ? ORDER BY date DESC`,
    patientId ? [patientId] : [],
    { enabled: !!patientId, refetchInterval: 15000 },
  );

  const mapRowToNote = useCallback((row: any, isDraft: boolean): Note => {
    let content = row.content;
    if (typeof content === 'string') {
      try {
        content = JSON.parse(content);
      } catch (e) {
        console.warn('Failed to parse note content:', e);
        content = null;
      }
    }
    return {
      id: row.id,
      patientId: row.patient_id,
      email: row.email || '',
      noteType: row.note_type,
      date: row.date,
      authorName: row.author_name,
      authorId: row.author_id,
      attendingPhysicianId: row.attending_physician_id || null,
      attendingPhysicianName: row.attending_physician_name || null,
      content,
      draft: isDraft,
      encounterId: row.encounter_id || null,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }, []);

  const notes = useMemo((): Note[] => {
    if (!notesQuery.data) return [];
    return notesQuery.data
      .filter((row: any) => row.draft === 0 || row.draft === false)
      .map((row: any) => mapRowToNote(row, false));
  }, [notesQuery.data, mapRowToNote]);

  const draftNotes = useMemo((): Note[] => {
    if (!notesQuery.data) return [];
    return notesQuery.data
      .filter((row: any) => row.draft === 1 || row.draft === true)
      .map((row: any) => mapRowToNote(row, true));
  }, [notesQuery.data, mapRowToNote]);

  const loadingNotes = notesQuery.isLoading;
  const notesError = notesQuery.error?.message || null;

  // ========================================
  // READS: Photos from PowerSync (offline-first)
  // ========================================
  const photosQuery = usePowerSyncQuery<any>(
    `SELECT * FROM ${TABLES.PATIENT_MEDIA} WHERE patient_id = ? ORDER BY uploaded_at DESC`,
    patientId ? [patientId] : [],
    { enabled: !!patientId, refetchInterval: 30000 },
  );

  // Photos this phone uploaded that the sync hasn't brought back yet (ST-8): shown next to
  // the synced ones, never instead of them, and dropped once their row arrives.
  const [pendingPhotos, setPendingPhotos] = useState<ChartPhoto[]>([]);

  const syncedPhotos = useMemo((): MediaItem[] => {
    if (!photosQuery.data) return [];
    return photosQuery.data.map((row: any): MediaItem => ({
      id: row.id,
      url: row.url,
      uploadedAt: row.uploaded_at ? new Date(row.uploaded_at) : new Date(),
      type: row.content_type === 'application/pdf' ? 'pdf' : 'image',
    }));
  }, [photosQuery.data]);

  useEffect(() => {
    setPendingPhotos(prev => {
      if (prev.length === 0) return prev;
      const left = stillPending(prev, syncedPhotos);
      return left.length === prev.length ? prev : left;
    });
  }, [syncedPhotos]);

  const photos = useMemo(
    (): MediaItem[] => mergeChartPhotos(syncedPhotos, pendingPhotos),
    [syncedPhotos, pendingPhotos],
  );

  const addUploadedPhoto = useCallback((photo: ChartPhoto) => {
    setPendingPhotos(prev => [...prev, photo]);
  }, []);

  // A photo queued offline for this patient just reached the server (ST-9): list it too.
  useEffect(
    () =>
      photoQueueEvents.onUploaded(photo => {
        if (photo.patientId !== patientId) return;
        addUploadedPhoto({ id: photo.id, url: photo.url, uploadedAt: new Date() });
      }),
    [patientId, addUploadedPhoto],
  );

  const loadingMedia = photosQuery.isLoading;
  const mediaError = photosQuery.error?.message || null;

  // ========================================
  // READS: Video call log from PowerSync (offline-first)
  // ========================================
  // Written server-side by LiveKit webhooks; the client only ever reads it.
  // invite_token is not synced — see apps/powersync-server/config/sync-rules.yaml.
  const videoCallsQuery = usePowerSyncQuery<any>(
    `SELECT * FROM ${TABLES.VIDEO_CALL_SESSIONS} WHERE patient_id = ? ORDER BY created_at DESC`,
    patientId ? [patientId] : [],
    { enabled: !!patientId, refetchInterval: 30000 },
  );

  const videoCalls = useMemo((): VideoCallSession[] => {
    if (!videoCallsQuery.data) return [];
    return videoCallsQuery.data.map(
      (row: any): VideoCallSession => ({
        id: row.id,
        patientId: row.patient_id,
        roomName: row.room_name,
        startedById: row.started_by_id ?? null,
        // Resolved for display in CallHistoryRow via the users table; the log
        // itself only stores the id.
        startedByName: null,
        status: (row.status as VideoCallStatus) || 'pending',
        createdAt: row.created_at,
        startedAt: row.started_at ?? null,
        patientJoinedAt: row.patient_joined_at ?? null,
        endedAt: row.ended_at ?? null,
        durationSeconds:
          row.duration_seconds != null ? Number(row.duration_seconds) : null,
        endedReason: row.ended_reason ?? null,
        callNotes: row.call_notes ?? null,
      }),
    );
  }, [videoCallsQuery.data]);

  const loadingVideoCalls = videoCallsQuery.isLoading;

  // ========================================
  // READS: Rx Orders from PowerSync (offline-first)
  // ========================================
  const rxQuery = usePowerSyncQuery<any>(
    `SELECT * FROM ${TABLES.RX_ORDERS} WHERE patient_id = ? ORDER BY prescribed_date DESC`,
    patientId ? [patientId] : [],
    { enabled: !!patientId, refetchInterval: 30000 },
  );

  const rxOrders = useMemo((): RxOrder[] => {
    if (!rxQuery.data) return [];
    return rxQuery.data.map((row: any): RxOrder => {
      let prescriptions: any[] = [];
      try {
        if (row.prescriptions && typeof row.prescriptions === 'string') {
          prescriptions = JSON.parse(row.prescriptions);
        }
      } catch {}
      return {
        id: row.id,
        rxOrderId: row.rx_order_id,
        patientId: row.patient_id,
        doctorSpecialty: row.prescriber_specialty,
        prescribingDr: row.prescriber_name,
        drEmail: row.dr_email,
        drId: row.dr_id,
        prescribedDate: row.prescribed_date ? new Date(row.prescribed_date) : undefined,
        validTill: row.valid_till ? new Date(row.valid_till) : undefined,
        city: row.city,
        submitted: row.submitted === 1,
        prescriptions,
        // Carried through so the share sheet can send the same link web sends
        patientRxUrl: row.patient_rx_url ?? null,
        pharmacyQrUrl: row.pharmacy_qr_url ?? null,
        pharmacyQrCode: row.pharmacy_qr_code ?? null,
        // Delivery + access state, written server-side and synced back. The
        // send button reads these to grey itself out and to show whether the
        // patient actually opened the link.
        patientLinkSentAt: row.patient_link_sent_at ?? null,
        patientLinkSentBy: row.patient_link_sent_by ?? null,
        patientLinkOpenedAt: row.patient_link_opened_at ?? null,
        patientLinkOpenCount: row.patient_link_open_count ?? 0,
        patientLinkFailedCount: row.patient_link_failed_count ?? 0,
        patientLinkLastFailedAt: row.patient_link_last_failed_at ?? null,
        patientLinkLockState: row.patient_link_lock_state ?? 'ok',
        pharmacyLinkOpenedAt: row.pharmacy_link_opened_at ?? null,
        rxStatus: row.rx_status ?? null,
        // Cancellation state. Drives the banner and hides the send action.
        cancelledAt: row.cancelled_at ?? null,
        cancelledByRole: row.cancelled_by_role ?? null,
        cancelledByUserId: row.cancelled_by_user_id ?? null,
        cancellationReason: row.cancellation_reason ?? null,
        cancellationReasonCode: row.cancellation_reason_code ?? null,
      };
    });
  }, [rxQuery.data]);

  // ========================================
  // READS: Med Orders from PowerSync (offline-first)
  // ========================================
  const medQuery = usePowerSyncQuery<any>(
    `SELECT * FROM ${TABLES.MED_ORDERS} WHERE patient_id = ? ORDER BY order_date DESC`,
    patientId ? [patientId] : [],
    { enabled: !!patientId, refetchInterval: 30000 },
  );

  const medOrders = useMemo((): MedOrder[] => {
    if (!medQuery.data) return [];
    return medQuery.data.map((row: any): MedOrder => {
      let medications: any[] = [];
      try {
        if (row.medications && typeof row.medications === 'string') {
          medications = JSON.parse(row.medications);
        }
      } catch {}
      return {
        id: row.id,
        prescribingDr: row.prescriber_name || '',
        orderDate: row.order_date || '',
        medications,
      };
    });
  }, [medQuery.data]);

  const loadingMedications = rxQuery.isLoading || medQuery.isLoading;
  const medicationsError = rxQuery.error?.message || medQuery.error?.message || null;

  // ========================================
  // READS: Clinical lists from PowerSync (offline-first). Writes are local PowerSync writes
  // too (clinical-lists/clinicalListsStore.ts), uploaded by the connector when online.
  // ========================================
  const {
    items: listItems,
    loading: loadingListItems,
    error: listItemsError,
    refresh: refreshListItems,
  } = usePatientListItems(patientId);

  // ========================================
  // READS: Care Team from PowerSync (offline-first)
  // ========================================
  const {
    careTeam,
    isCurrentUserOnTeam,
    isCurrentUserLead,
  } = useCareTeam(patientId);

  const {
    conflicts: careTeamConflicts,
    hasConflict: hasCareTeamConflict,
  } = useCareTeamConflicts(patientId);

  // Toggle expand
  const toggleExpand = useCallback(() => {
    setIsExpanded(prev => !prev);
  }, []);

  // Refresh functions — PowerSync queries auto-update, but expose refetch for manual refresh
  const fetchPatientData = useCallback(async () => {
    await Promise.all([
      powerSyncRefresh(),
      notesQuery.refetch(),
      photosQuery.refetch(),
      rxQuery.refetch(),
      medQuery.refetch(),
      refreshListItems(),
    ]);
  }, [powerSyncRefresh, notesQuery, photosQuery, rxQuery, medQuery, refreshListItems]);

  const refreshPatientInfo = useCallback(async () => {
    await powerSyncRefresh();
  }, [powerSyncRefresh]);

  const refreshNotes = useCallback(async () => {
    await notesQuery.refetch();
  }, [notesQuery]);

  const refreshMedications = useCallback(async () => {
    await Promise.all([rxQuery.refetch(), medQuery.refetch()]);
  }, [rxQuery, medQuery]);

  const refreshMedia = useCallback(async () => {
    await photosQuery.refetch();
  }, [photosQuery]);

  // Add operations — optimistic local additions until PowerSync syncs back
  const addRxOrder = useCallback((_newRxOrder: RxOrder) => {
    // Will appear from PowerSync after server processes the write
    console.log('[PatientChart] RxOrder added, waiting for PowerSync sync');
  }, []);

  const addMedOrder = useCallback((_newMedOrder: MedOrder) => {
    console.log('[PatientChart] MedOrder added, waiting for PowerSync sync');
  }, []);

  const value: PatientChartContextType = {
    // Patient Info
    patientInfo,
    patientViewModel,
    loadingPatientInfo,
    patientError,

    // Notes
    notes,
    draftNotes,
    loadingNotes,
    notesError,

    // Medications
    rxOrders,
    medOrders,
    loadingMedications,
    medicationsError,

    // Clinical lists
    listItems,
    loadingListItems,
    listItemsError,
    refreshListItems,

    // Media
    photos,
    loadingMedia,
    mediaError,

    // Video call log
    videoCalls,
    loadingVideoCalls,

    // Care Team
    careTeam,
    isCurrentUserOnTeam,
    isCurrentUserLead,
    careTeamConflicts,
    hasCareTeamConflict,

    // UI State
    activeTab,
    setActiveTab,
    isExpanded,
    toggleExpand,

    // Actions
    fetchPatientData,
    refreshPatientInfo,
    refreshNotes,
    refreshMedications,
    refreshMedia,

    // CRUD Operations
    setPatientInfo: setPatientInfoLocal,
    addRxOrder,
    addMedOrder,
    addUploadedPhoto,
  };

  return (
    <PatientChartContext.Provider value={value}>
      {children}
    </PatientChartContext.Provider>
  );
};

export default PatientChartContext;
