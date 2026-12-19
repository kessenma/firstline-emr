// apps/web/lib/backup/columnMaps.ts
// Maps PowerSync snake_case columns → Drizzle camelCase columns for each backupable table.
// Only includes columns that exist in BOTH PowerSync and Drizzle schemas.

export interface TableColumnMap {
  /** PowerSync snake_case → Drizzle camelCase */
  columns: Record<string, string>;
  /** Columns (Drizzle camelCase names) that are json() type and need JSON.parse() */
  jsonColumns: string[];
  /**
   * jsonb columns written to backups as JSON text and restored as that text,
   * unparsed: Postgres casts it on insert, while node-pg would turn a parsed
   * JS array into a Postgres array literal.
   */
  jsonTextColumns?: string[];
}

/**
 * Column mappings for all backupable tables.
 * Key = PowerSync/DB table name (snake_case).
 */
export const TABLE_COLUMN_MAPS: Record<string, TableColumnMap> = {
  patients: {
    columns: {
      id: "id",
      first_name: "firstName",
      last_name: "lastName",
      mrn: "mrn",
      phone: "phone",
      email: "email",
      telegram_chat_id: "telegramChatId",
      telegram_access_hash: "telegramAccessHash",
      bmi: "bmi",
      height_value: "heightValue",
      height_unit: "heightUnit",
      weight_value: "weightValue",
      weight_unit: "weightUnit",
      dob: "dob",
      gender: "gender",
      country: "country",
      city: "city",
      language: "language",
      occupation: "occupation",
      chief_complaint: "chiefComplaint",
      diagnosis: "diagnosis",
      diagnosis_cat: "diagnosisCat",
      icd10: "icd10",
      hospital: "hospital",
      priority: "priority",
      specialties: "specialties",
      status: "status",
      baseline_ambu: "baselineAmbu",
      pmhx: "pmhx",
      pshx: "pshx",
      famhx: "famhx",
      allergies: "allergies",
      current_meds: "currentMeds",
      prev_meds: "prevMeds",
      smoke_count: "smokeCount",
      drink_count: "drinkCount",
      other_drugs: "otherDrugs",
      coordinator_id: "coordinatorId",
      triaged_by: "triagedBy",
      care_team: "careTeam",
      is_patient: "isPatient",
      patient_relation: "patientRelation",
      gender_preference: "genderPreference",
      previously_registered: "previouslyRegistered",
      scheduled_vid_chat: "scheduledVidChat",
      surgery_date: "surgeryDate",
      dashboard_notes: "dashboardNotes",
      has_submitted_info: "hasSubmittedInfo",
      has_specialty_without_doctors: "hasSpecialtyWithoutDoctors",
      created_by_id: "createdById",
      mission_id: "missionId",
      created_at: "createdAt",
      updated_at: "updatedAt",
    },
    jsonColumns: ["phone", "triagedBy", "careTeam"],
  },

  // Server-side only until the phone syncs list items (OpenEMR plan, Phase 5).
  patient_list_items: {
    columns: {
      id: "id",
      patient_id: "patientId",
      kind: "kind",
      text: "text",
      code_system: "codeSystem",
      code: "code",
      code_display: "codeDisplay",
      status: "status",
      start_date: "startDate",
      end_date: "endDate",
      reaction: "reaction",
      severity: "severity",
      dose_text: "doseText",
      relation: "relation",
      note: "note",
      source: "source",
      recorded_by_id: "recordedById",
      recorded_by_name: "recordedByName",
      created_at: "createdAt",
      updated_at: "updatedAt",
    },
    jsonColumns: [],
  },
  // Visits and their vitals and labs (OpenEMR plan, Phase 4). `components` is jsonb.
  patient_encounters: {
    columns: {
      id: "id",
      patient_id: "patientId",
      class: "class",
      status: "status",
      start_at: "startAt",
      end_at: "endAt",
      reason_text: "reasonText",
      mission_id: "missionId",
      video_call_session_id: "videoCallSessionId",
      source: "source",
      recorded_by_id: "recordedById",
      recorded_by_name: "recordedByName",
      note: "note",
      created_at: "createdAt",
      updated_at: "updatedAt",
    },
    jsonColumns: [],
  },
  patient_observations: {
    columns: {
      id: "id",
      patient_id: "patientId",
      encounter_id: "encounterId",
      category: "category",
      code_system: "codeSystem",
      code: "code",
      code_display: "codeDisplay",
      text: "text",
      value_num: "valueNum",
      unit: "unit",
      value_text: "valueText",
      components: "components",
      reference_range_text: "referenceRangeText",
      effective_at: "effectiveAt",
      status: "status",
      note: "note",
      source: "source",
      recorded_by_id: "recordedById",
      recorded_by_name: "recordedByName",
      created_at: "createdAt",
      updated_at: "updatedAt",
    },
    jsonColumns: [],
    jsonTextColumns: ["components"],
  },
  // Server-only (lib/backup/tables.ts): one row per prescribed drug.
  rx_order_items: {
    columns: {
      id: "id",
      rx_order_id: "rxOrderId",
      patient_id: "patientId",
      position: "position",
      medication_text: "medicationText",
      code_system: "codeSystem",
      code: "code",
      code_display: "codeDisplay",
      dosage: "dosage",
      frequency: "frequency",
      diagnosis_text: "diagnosisText",
      created_at: "createdAt",
      updated_at: "updatedAt",
    },
    jsonColumns: [],
    jsonTextColumns: [],
  },
  // Data exchange (server-only; see lib/backup/tables.ts). jsonb columns travel as JSON text.
  external_identifiers: {
    columns: {
      id: "id",
      resource_type: "resourceType",
      local_id: "localId",
      system: "system",
      external_id: "externalId",
      external_alt_id: "externalAltId",
      external_version: "externalVersion",
      created_by_job_id: "createdByJobId",
      last_synced_at: "lastSyncedAt",
      created_at: "createdAt",
      updated_at: "updatedAt",
    },
    jsonColumns: [],
    jsonTextColumns: [],
  },
  imported_practitioners: {
    columns: {
      id: "id",
      source_system: "sourceSystem",
      source_id: "sourceId",
      name: "name",
      role: "role",
      email: "email",
      phone: "phone",
      record_count: "recordCount",
      linked_user_id: "linkedUserId",
      created_by_job_id: "createdByJobId",
      created_at: "createdAt",
      updated_at: "updatedAt",
    },
    jsonColumns: [],
    jsonTextColumns: [],
  },
  fhir_jobs: {
    columns: {
      id: "id",
      kind: "kind",
      status: "status",
      cursor: "cursor",
      counts: "counts",
      report: "report",
      options: "options",
      file_key: "fileKey",
      file_name: "fileName",
      file_size: "fileSize",
      connection_id: "connectionId",
      created_by_id: "createdById",
      error: "error",
      steps: "steps",
      locked_until: "lockedUntil",
      started_at: "startedAt",
      finished_at: "finishedAt",
      created_at: "createdAt",
      updated_at: "updatedAt",
    },
    jsonColumns: [],
    jsonTextColumns: ["cursor", "counts", "report", "options"],
  },
  data_exchange_log: {
    columns: {
      id: "id",
      action: "action",
      outcome: "outcome",
      user_id: "userId",
      user_name: "userName",
      connection_id: "connectionId",
      job_id: "jobId",
      counts: "counts",
      detail: "detail",
      created_at: "createdAt",
    },
    jsonColumns: [],
    jsonTextColumns: ["counts"],
  },
  notes: {
    columns: {
      id: "id",
      patient_id: "patientId",
      email: "email",
      note_type: "noteType",
      date: "date",
      author_name: "authorName",
      author_id: "authorId",
      attending_physician_id: "attendingPhysicianId",
      attending_physician_name: "attendingPhysicianName",
      content: "content",
      draft: "draft",
      last_editor_id: "lastEditorId",
      last_editor_name: "lastEditorName",
      last_editor_account_type: "lastEditorAccountType",
      last_editor_care_team_role: "lastEditorCareTeamRole",
      skip_edit_record: "skipEditRecord",
      encounter_id: "encounterId",
      created_at: "createdAt",
      updated_at: "updatedAt",
    },
    jsonColumns: ["content"],
  },

  note_edits: {
    columns: {
      id: "id",
      note_id: "noteId",
      editor_id: "editorId",
      editor_name: "editorName",
      editor_account_type: "editorAccountType",
      editor_care_team_role: "editorCareTeamRole",
      edit_type: "editType",
      content_snapshot: "contentSnapshot",
      created_at: "createdAt",
    },
    jsonColumns: ["contentSnapshot"],
  },

  med_orders: {
    columns: {
      id: "id",
      patient_id: "patientId",
      prescribing_dr: "prescribingDr",
      order_date: "orderDate",
      medications: "medications",
    },
    jsonColumns: ["medications"],
  },

  rx_orders: {
    columns: {
      id: "id",
      patient_id: "patientId",
      rx_order_id: "rxOrderId",
      doctor_specialty: "doctorSpecialty",
      prescribing_dr: "prescribingDr",
      dr_email: "drEmail",
      dr_id: "drId",
      prescribed_date: "prescribedDate",
      valid_till: "validTill",
      city: "city",
      prescriptions: "prescriptions",
      submitted: "submitted",

      // Fulfilment. Omitted until now, so a restore silently reopened every
      // dispensed and declined prescription as if the pharmacy had never
      // touched it.
      rx_status: "rxStatus",
      rx_dispenser_name: "rxDispenserName",
      rx_dispenser_contact: "rxDispenserContact",
      partial_rx_notes: "partialRxNotes",

      // Delivery + access state. Without these a restore reports every script
      // as never sent, and staff re-send scripts patients already have.
      patient_link_sent_at: "patientLinkSentAt",
      patient_link_sent_by: "patientLinkSentBy",
      patient_link_opened_at: "patientLinkOpenedAt",
      patient_link_open_count: "patientLinkOpenCount",
      patient_link_failed_count: "patientLinkFailedCount",
      patient_link_last_failed_at: "patientLinkLastFailedAt",
      patient_link_lock_state: "patientLinkLockState",
      pharmacy_link_opened_at: "pharmacyLinkOpenedAt",

      // Cancellation. A restore that drops these resurrects cancelled
      // prescriptions as live — the QR is gone but the record says active.
      cancelled_at: "cancelledAt",
      cancelled_by_role: "cancelledByRole",
      cancelled_by_user_id: "cancelledByUserId",
      cancellation_reason: "cancellationReason",
      cancellation_reason_code: "cancellationReasonCode",
      encounter_id: "encounterId",
    },
    jsonColumns: ["prescriptions"],
  },

  patient_media: {
    columns: {
      id: "id",
      patient_id: "patientId",
      url: "url",
      content_type: "contentType",
      source: "source",
      // The consult a capture came from. Calls are restored first; a link to a
      // call that isn't there (an older backup, the table not selected) is
      // cleared on restore, so the photo is kept without it.
      video_call_session_id: "videoCallSessionId",
      uploaded_at: "uploadedAt",
    },
    jsonColumns: [],
  },

  // Video calls (Q83), so a video visit keeps its call after a restore.
  // `invite_token` is left out on purpose: it is the patient's join link, a
  // credential. Restore gives each new row a fresh random one (the old link is
  // never valid again) and fills `expires_at` when a phone backup lacks it.
  video_call_sessions: {
    columns: {
      id: "id",
      patient_id: "patientId",
      room_name: "roomName",
      started_by_id: "startedById",
      expires_at: "expiresAt",
      is_revoked: "isRevoked",
      started_at: "startedAt",
      patient_joined_at: "patientJoinedAt",
      ended_at: "endedAt",
      duration_seconds: "durationSeconds",
      status: "status",
      ended_reason: "endedReason",
      call_notes: "callNotes",
      photo_consent_at: "photoConsentAt",
      photo_consent_by_id: "photoConsentById",
      photo_consent_denied_at: "photoConsentDeniedAt",
      transcription_consent: "transcriptionConsent",
      transcription_consent_at: "transcriptionConsentAt",
      transcription_consent_locale: "transcriptionConsentLocale",
      transcription_consent_prompt_version: "transcriptionConsentPromptVersion",
      created_at: "createdAt",
      updated_at: "updatedAt",
    },
    jsonColumns: [],
  },

  patient_care_team: {
    columns: {
      id: "id",
      patient_id: "patientId",
      user_id: "userId",
      role: "role",
      is_lead: "isLead",
      assigned_at: "assignedAt",
      assigned_by: "assignedBy",
      removed_at: "removedAt",
      created_at: "createdAt",
      updated_at: "updatedAt",
    },
    jsonColumns: [],
  },

  care_team_conflicts: {
    columns: {
      id: "id",
      patient_id: "patientId",
      conflicting_user_ids: "conflictingUserIds",
      status: "status",
      resolved_by: "resolvedBy",
      resolved_at: "resolvedAt",
      resolution_notes: "resolutionNotes",
      created_at: "createdAt",
    },
    jsonColumns: [],
  },

  missions: {
    columns: {
      id: "id",
      name: "name",
      country: "country",
      city: "city",
      hospitals: "hospitals",
      description: "description",
      status: "status",
      start_date: "startDate",
      end_date: "endDate",
      is_active_intake: "isActiveIntake",
      default_intake_hospital: "defaultIntakeHospital",
      urls: "urls",
      group_chat_thread_id: "groupChatThreadId",
      created_by: "createdBy",
      created_at: "createdAt",
      updated_at: "updatedAt",
    },
    jsonColumns: ["hospitals", "urls"],
  },

  mission_attachments: {
    columns: {
      id: "id",
      mission_id: "missionId",
      uploaded_by: "uploadedBy",
      file_path: "filePath",
      file_name: "fileName",
      display_name: "displayName",
      file_size: "fileSize",
      content_type: "contentType",
      upload_type: "uploadType",
      created_at: "createdAt",
    },
    jsonColumns: [],
  },

  telegram_threads: {
    columns: {
      id: "id",
      chat_id: "chatId",
      patient_id: "patientId",
      participants: "participants",
      unread_count: "unreadCount",
      status: "status",
      created_at: "createdAt",
      updated_at: "updatedAt",
    },
    jsonColumns: [],
  },

  telegram_messages: {
    columns: {
      id: "id",
      thread_id: "threadId",
      text: "text",
      sender: "sender",
      sender_id: "senderId",
      timestamp: "timestamp",
      type: "type",
      media_url: "mediaUrl",
      reply_to: "replyTo",
      forwarded_from: "forwardedFrom",
      deleted_at: "deletedAt",
      updated_at: "updatedAt",
      translated_text: "translatedText",
      is_translated: "isTranslated",
      created_at: "createdAt",
    },
    jsonColumns: [],
  },

  telegram_thread_participants: {
    columns: {
      id: "id",
      thread_id: "threadId",
      user_id: "userId",
      joined_at: "joinedAt",
    },
    jsonColumns: [],
  },

  internal_message_threads: {
    columns: {
      id: "id",
      title: "title",
      participants: "participants",
      unread_count: "unreadCount",
      status: "status",
      last_activity: "lastActivity",
      created_by: "createdBy",
      is_group_chat: "isGroupChat",
      created_at: "createdAt",
      updated_at: "updatedAt",
    },
    jsonColumns: [],
  },

  internal_message_thread_participants: {
    columns: {
      id: "id",
      thread_id: "threadId",
      user_id: "userId",
      unread_count: "unreadCount",
      last_read_at: "lastReadAt",
      joined_at: "joinedAt",
      left_at: "leftAt",
    },
    jsonColumns: [],
  },

  internal_messages: {
    columns: {
      id: "id",
      thread_id: "threadId",
      text: "text",
      sender: "sender",
      sender_id: "senderId",
      timestamp: "timestamp",
      type: "type",
      media_url: "mediaUrl",
      reply_to: "replyTo",
      forwarded_from: "forwardedFrom",
      deleted_at: "deletedAt",
      updated_at: "updatedAt",
      read: "read",
      read_at: "readAt",
      created_at: "createdAt",
    },
    jsonColumns: [],
  },

  notifications: {
    columns: {
      id: "id",
      source_id: "sourceId",
      message: "message",
      type: "type",
      subject: "subject",
      patient_id: "patientId",
      redirect_to: "redirectTo",
      created_at: "createdAt",
    },
    jsonColumns: [],
  },

  notification_recipients: {
    columns: {
      id: "id",
      notification_id: "notificationId",
      user_id: "userId",
      created_at: "createdAt",
    },
    jsonColumns: [],
  },

  admin_notifications: {
    columns: {
      id: "id",
      title: "message",
      type: "type",
      sender_id: "senderId",
      action_url: "actionUrl",
      description: "description",
      links: "links",
      images: "images",
      created_at: "createdAt",
    },
    jsonColumns: ["links", "images"],
  },

  user_feedback: {
    columns: {
      id: "id",
      user_id: "userId",
      category: "category",
      title: "title",
      description: "description",
      attachments: "attachments",
      app_sections: "appSections",
      platform: "platform",
      mobile_platform: "mobilePlatform",
      status: "status",
      sync_diagnostics: "syncDiagnostics",
      app_version: "appVersion",
      admin_notes: "adminNotes",
      thread_id: "threadId",
      reviewed_by: "reviewedBy",
      reviewed_at: "reviewedAt",
      created_at: "createdAt",
      updated_at: "updatedAt",
    },
    jsonColumns: ["attachments", "appSections", "syncDiagnostics"],
  },

  patient_follow_ups: {
    columns: {
      id: "id",
      chat_id: "chatId",
      telegram_thread_id: "telegramThreadId",
      message: "message",
      follow_up_sent_at: "followUpSentAt",
      created_at: "createdAt",
      updated_at: "updatedAt",
    },
    jsonColumns: [],
  },

  user_messages: {
    columns: {
      id: "id",
      user_id: "userId",
      last_read_at: "lastReadAt",
      unread_count: "unreadCount",
      created_at: "createdAt",
      updated_at: "updatedAt",
    },
    jsonColumns: [],
  },

  // --- Full migration tables ---

  users: {
    columns: {
      id: "id",
      email: "email",
      first_name: "firstName",
      last_name: "lastName",
      account_type: "accountType",
      password: "password",
      doctor_specialty: "doctorSpecialty",
      languages: "languages",
      countries: "countries",
      missions: "missions",
      gender: "gender",
      dob: "dob",
      image: "image",
      medical_license: "medicalLicense",
      medical_licenses: "medicalLicenses",
      authorized: "authorized",
      approval_date: "approvalDate",
      denial_date: "denialDate",
      last_login: "lastLogin",
      created_at: "createdAt",
      updated_at: "updatedAt",
    },
    jsonColumns: ["medicalLicenses"],
  },

  admins: {
    columns: {
      id: "id",
      user_id: "userId",
      first_name: "firstName",
      last_name: "lastName",
      email: "email",
      created_at: "createdAt",
    },
    jsonColumns: [],
  },

  user_settings: {
    columns: {
      id: "id",
      user_id: "userId",
      media_cache_enabled: "mediaCacheEnabled",
      media_cache_wifi_only: "mediaCacheWifiOnly",
      data_sync_wifi_only: "dataSyncWifiOnly",
      translation_model_wifi_only: "translationModelWifiOnly",
      voice_sensitivity: "voiceSensitivity",
      call_transcription_mode: "callTranscriptionMode",
      patient_chart_view: "patientChartView",
      unit_system: "unitSystem",
      push_notifications_enabled: "pushNotificationsEnabled",
      notify_internal_messages: "notifyInternalMessages",
      notify_patient_messages: "notifyPatientMessages",
      notify_patient_actions: "notifyPatientActions",
      notify_calls: "notifyCalls",
      quiet_hours_enabled: "quietHoursEnabled",
      quiet_hours_start: "quietHoursStart",
      quiet_hours_end: "quietHoursEnd",
      quiet_hours_timezone: "quietHoursTimezone",
      created_at: "createdAt",
      updated_at: "updatedAt",
    },
    jsonColumns: [],
  },

  user_profile_logs: {
    columns: {
      id: "id",
      user_id: "userId",
      changed_by: "changedBy",
      changed_at: "changedAt",
      changes: "changes",
      is_admin_action: "isAdminAction",
      created_at: "createdAt",
    },
    jsonColumns: ["changes"],
  },

  telegram_link_codes: {
    columns: {
      id: "id",
      code: "code",
      patient_id: "patientId",
      created_by_id: "createdById",
      is_used: "isUsed",
      used_at: "usedAt",
      telegram_chat_id: "telegramChatId",
      expires_at: "expiresAt",
      created_at: "createdAt",
    },
    jsonColumns: [],
  },

  mission_requests: {
    columns: {
      id: "id",
      user_id: "userId",
      mission_id: "missionId",
      status: "status",
      reviewed_by: "reviewedBy",
      reviewed_at: "reviewedAt",
      review_notes: "reviewNotes",
      created_at: "createdAt",
      updated_at: "updatedAt",
    },
    jsonColumns: [],
  },

  // --- Organization identity (lib/org) ---

  organization_profile: {
    columns: {
      id: "id",
      name: "name",
      short_name: "shortName",
      legal_name: "legalName",
      address: "address",
      contact_email: "contactEmail",
      contact_phone: "contactPhone",
      website: "website",
      logo_original_key: "logoOriginalKey",
      logo_keys: "logoKeys",
      logo_hash: "logoHash",
      primary_color: "primaryColor",
      secondary_color: "secondaryColor",
      brand_patient_pages: "brandPatientPages",
      show_powered_by: "showPoweredBy",
      phone_code_list: "phoneCodeList",
      mission_file_access: "missionFileAccess",
      updated_by: "updatedBy",
      updated_at: "updatedAt",
    },
    jsonColumns: [],
    jsonTextColumns: ["logoKeys"],
  },

  legal_documents: {
    columns: {
      id: "id",
      kind: "kind",
      language: "language",
      draft_markdown: "draftMarkdown",
      draft_checkboxes: "draftCheckboxes",
      template_id: "templateId",
      translation_checked_by: "translationCheckedBy",
      translation_checked_at: "translationCheckedAt",
      current_version_id: "currentVersionId",
      updated_by: "updatedBy",
      updated_at: "updatedAt",
    },
    jsonColumns: [],
    jsonTextColumns: ["draftCheckboxes"],
  },

  legal_document_versions: {
    columns: {
      id: "id",
      document_id: "documentId",
      version: "version",
      markdown: "markdown",
      source_markdown: "sourceMarkdown",
      source_checkboxes: "sourceCheckboxes",
      content: "content",
      checkboxes: "checkboxes",
      requires_reacceptance: "requiresReacceptance",
      translation_checked: "translationChecked",
      base_version_id: "baseVersionId",
      effective_at: "effectiveAt",
      published_by: "publishedBy",
      published_at: "publishedAt",
    },
    jsonColumns: [],
    jsonTextColumns: ["content", "checkboxes", "sourceCheckboxes"],
  },

  patient_consents: {
    columns: {
      id: "id",
      patient_id: "patientId",
      version_id: "versionId",
      template_id: "templateId",
      language: "language",
      checked: "checked",
      // intake_token_id left out: telegram_intake_tokens isn't backed up, so
      // restoring it on another server would break the foreign key.
      accepted_at: "acceptedAt",
    },
    jsonColumns: [],
    jsonTextColumns: ["checked"],
  },

  user_agreements: {
    columns: {
      id: "id",
      user_id: "userId",
      version_id: "versionId",
      kind: "kind",
      template_id: "templateId",
      platform: "platform",
      accepted_at: "acceptedAt",
    },
    jsonColumns: [],
  },

  // --- Auth credential tables ---
  // NOT part of CLINICAL_BACKUP_TABLES / FULL_MIGRATION_TABLES. These are only
  // ever exported/restored inside the encrypted "Include authentication" bundle
  // (see lib/backup/authBundle.ts), never in a plain backup. `transports` is a
  // Postgres text[] round-tripped through the json stringify/parse path.

  passkey_credentials: {
    columns: {
      id: "id",
      user_id: "userId",
      credential_id: "credentialId",
      public_key: "publicKey",
      counter: "counter",
      credential_device_type: "credentialDeviceType",
      credential_backed_up: "credentialBackedUp",
      transports: "transports",
      device_name: "deviceName",
      aaguid: "aaguid",
      is_active: "isActive",
      last_used_at: "lastUsedAt",
      created_at: "createdAt",
      updated_at: "updatedAt",
    },
    jsonColumns: ["transports"],
  },

  totp_credentials: {
    columns: {
      id: "id",
      user_id: "userId",
      encrypted_secret: "encryptedSecret",
      encryption_iv: "encryptionIv",
      encryption_tag: "encryptionTag",
      is_active: "isActive",
      is_verified: "isVerified",
      last_used_at: "lastUsedAt",
      created_at: "createdAt",
      updated_at: "updatedAt",
    },
    jsonColumns: [],
  },

  // Admin sign-in (OIDC) ID-token signing key, still encrypted with
  // TOTP_ENCRYPTION_KEY as stored. Restored by restoreStoredSigningKey
  // (lib/oidc-signing-key.ts), not by the generic restore.
  oidc_signing_keys: {
    columns: {
      id: "id",
      encrypted_private_key: "encryptedPrivateKey",
      iv: "iv",
      tag: "tag",
      created_at: "createdAt",
    },
    jsonColumns: [],
  },
};

/**
 * FK dependency order for restore: parent tables first, children last.
 */
export const TABLE_RESTORE_ORDER: string[] = [
  // Level 0: No FK deps within backup set
  "users",
  "admins",
  "user_settings",
  // Level 1: Depends on users (missions also on internal_message_threads)
  "internal_message_threads",
  "missions",
  "organization_profile",
  "legal_documents",
  "patients",
  "mission_attachments",
  "mission_requests",
  "user_profile_logs",
  "user_messages",
  "user_feedback",
  "passkey_credentials",
  "totp_credentials",
  "oidc_signing_keys",
  "telegram_link_codes",
  "notifications",
  "admin_notifications",
  "telegram_threads",
  // Level 2: Depends on patients and/or threads. Calls first (visits and photos point at
  // them), then visits: notes, observations and prescriptions point at them.
  "video_call_sessions",
  "patient_encounters",
  "notes",
  "patient_list_items",
  "patient_observations",
  "med_orders",
  "rx_orders",
  "rx_order_items",
  "patient_media",
  "patient_care_team",
  "care_team_conflicts",
  "patient_follow_ups",
  "notification_recipients",
  "telegram_thread_participants",
  "internal_message_thread_participants",
  "legal_document_versions",
  // Level 3: Depends on notes or messages
  "note_edits",
  "telegram_messages",
  "internal_messages",
  "patient_consents",
  "user_agreements",
  // Data exchange (server-only)
  "external_identifiers",
  "imported_practitioners",
  "fhir_jobs",
  "data_exchange_log",
];

/**
 * Get reversed column map: Drizzle camelCase → PowerSync snake_case.
 * Used by server-side backup generator so server backups match mobile backup format.
 */
export function getReversedColumnMap(
  tableName: string,
): { columns: Record<string, string>; jsonColumns: string[]; jsonTextColumns: string[] } | null {
  const tableMap = TABLE_COLUMN_MAPS[tableName];
  if (!tableMap) return null;

  const reversed: Record<string, string> = {};
  for (const [snakeCase, camelCase] of Object.entries(tableMap.columns)) {
    reversed[camelCase] = snakeCase;
  }

  return {
    columns: reversed,
    jsonColumns: tableMap.jsonColumns,
    jsonTextColumns: tableMap.jsonTextColumns ?? [],
  };
}
