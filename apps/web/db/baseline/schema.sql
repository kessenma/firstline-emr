-- Firstline fresh-install baseline schema. GENERATED: do not edit by hand.
-- Regenerate in the same commit as every new migration:
--   cd apps/web && pnpm db:baseline
-- Applied by scripts/check-migrations.ts --apply on an EMPTY database only.
-- covers-journal-through: 0121_whats_new_seen

CREATE TYPE "public"."account_type" AS ENUM('Doctor', 'Triage');
CREATE TYPE "public"."email_type" AS ENUM('follow-up', 'reminder');
CREATE TYPE "public"."gender" AS ENUM('Male', 'Female');
CREATE TYPE "public"."admin_notification_type" AS ENUM('announcement', 'alert', 'reminder');
CREATE TYPE "public"."baseline_ambu" AS ENUM('Not Selected', 'Independent', 'Boot', 'Crutches', 'Walker', 'Non-Ambulatory');
CREATE TYPE "public"."patient_gender" AS ENUM('Male', 'Female', 'Other', 'Prefer not to say');
CREATE TYPE "public"."priority" AS ENUM('Not Selected', 'Routine', 'Moderate', 'Urgent', 'Emergency');
CREATE TYPE "public"."rx_order_status" AS ENUM('not reviewed', 'partially filled', 'declined', 'completed');
CREATE TYPE "public"."status" AS ENUM('Pre-Op / Not Cleared', 'Pre-Op / Cleared', 'Peri-Op / In Surgery', 'Post-Op / In-Patient', 'Post-Op / Discharged', 'New', 'In care', 'Follow-up', 'Closed');
CREATE TYPE "public"."note_edit_type" AS ENUM('created', 'updated', 'published');
CREATE TYPE "public"."note_type" AS ENUM('procedure', 'subjective', 'blank', 'triage', 'patient_call');
CREATE TYPE "public"."device_environment" AS ENUM('dev', 'prod');
CREATE TYPE "public"."device_platform" AS ENUM('ios', 'android', 'ios_voip');
CREATE TYPE "public"."notification_method" AS ENUM('in-app', 'email');
CREATE TYPE "public"."notification_type" AS ENUM('message', 'alert', 'profile_update_approved', 'profile_update_denied', 'profile_update_request', 'patient_update', 'system_notification', 'new_user_signup', 'specialty_no_doctors', 'missed_call');
CREATE TYPE "public"."message_type" AS ENUM('text', 'image', 'video', 'file', 'reply', 'forward', 'audio');
CREATE TYPE "public"."thread_status" AS ENUM('active', 'archived');
CREATE TYPE "public"."internal_message_type" AS ENUM('text', 'image', 'video', 'file', 'reply', 'forward', 'audio', 'patient-card', 'lead-request', 'call-summary');
CREATE TYPE "public"."internal_thread_status" AS ENUM('active', 'archived');
CREATE TYPE "public"."intake_mode" AS ENUM('default', 'custom');
CREATE TYPE "public"."admin_approval_field" AS ENUM('doctorSpecialty', 'accountType', 'providerKind', 'trainingStage');
CREATE TYPE "public"."profile_request_status" AS ENUM('pending', 'approved', 'denied', 'withdrawn', 'closed');
CREATE TYPE "public"."request_status" AS ENUM('pending', 'approved', 'denied');
CREATE TYPE "public"."mission_status" AS ENUM('planned', 'active', 'completed');
CREATE TYPE "public"."mission_attachment_type" AS ENUM('admin_document', 'member_photo');
CREATE TYPE "public"."care_team_role" AS ENUM('surgeon', 'assistant', 'consulting', 'triage', 'coordinator');
CREATE TYPE "public"."conflict_status" AS ENUM('unresolved', 'resolved');
CREATE TYPE "public"."feedback_category" AS ENUM('feature_request', 'bug', 'question', 'admin_assistance', 'ui_improvement', 'praise', 'other', 'offline_access');
CREATE TYPE "public"."feedback_platform" AS ENUM('mobile', 'web', 'both');
CREATE TYPE "public"."feedback_status" AS ENUM('open', 'in_review', 'resolved', 'closed');
CREATE TYPE "public"."mobile_platform" AS ENUM('android', 'ios');
CREATE TYPE "public"."pending_link_status" AS ENUM('pending', 'matched', 'expired', 'rejected');
CREATE TYPE "public"."video_call_status" AS ENUM('pending', 'active', 'completed', 'missed', 'expired');
CREATE TYPE "public"."backup_mode" AS ENUM('clinical', 'full_migration');
CREATE TYPE "public"."backup_source" AS ENUM('mobile', 'server');
CREATE TYPE "public"."backup_status" AS ENUM('uploading', 'processing', 'available', 'restoring', 'failed', 'expired');
CREATE TYPE "public"."conflict_strategy" AS ENUM('skip', 'overwrite', 'newer_wins');
CREATE TYPE "public"."restore_status" AS ENUM('pending', 'in_progress', 'completed', 'failed');
CREATE TYPE "public"."call_kind" AS ENUM('audio', 'video');
CREATE TYPE "public"."call_participant_role" AS ENUM('caller', 'callee');
CREATE TYPE "public"."call_participant_status" AS ENUM('ringing', 'accepted', 'declined', 'missed', 'left', 'failed');
CREATE TYPE "public"."call_status" AS ENUM('ringing', 'active', 'completed', 'missed', 'declined', 'canceled', 'failed');
CREATE TYPE "public"."legal_document_kind" AS ENUM('staff_terms', 'staff_privacy', 'patient_agreement', 'patient_privacy');
CREATE TYPE "public"."fhir_job_kind" AS ENUM('export_all', 'import_file', 'pull', 'send', 'api_export');
CREATE TYPE "public"."fhir_job_status" AS ENUM('queued', 'running', 'awaiting_confirmation', 'applying', 'done', 'failed', 'cancelled', 'undone');
CREATE TYPE "public"."list_item_kind" AS ENUM('problem', 'surgery', 'family_history', 'allergy', 'medication');
CREATE TYPE "public"."list_item_source" AS ENUM('clinician', 'patient', 'legacy_text', 'legacy_app', 'import');
CREATE TYPE "public"."list_item_status" AS ENUM('active', 'inactive', 'entered_in_error');
CREATE TYPE "public"."encounter_class" AS ENUM('AMB', 'VR', 'HH', 'FLD');
CREATE TYPE "public"."encounter_source" AS ENUM('clinician', 'video_call', 'import', 'legacy_visits');
CREATE TYPE "public"."encounter_status" AS ENUM('planned', 'in_progress', 'finished', 'cancelled', 'entered_in_error');
CREATE TYPE "public"."observation_category" AS ENUM('vital_signs', 'laboratory');
CREATE TYPE "public"."observation_source" AS ENUM('clinician', 'import', 'legacy_visits');
CREATE TYPE "public"."observation_status" AS ENUM('final', 'amended', 'entered_in_error');
CREATE TYPE "public"."case_entry_status" AS ENUM('final', 'entered_in_error');
CREATE TYPE "public"."case_staffing_mode" AS ENUM('provider', 'surgeon_led', 'local_only');
CREATE TYPE "public"."surgical_case_status" AS ENUM('planned', 'running', 'recovery', 'signed');
CREATE SEQUENCE "public"."patients_mrn_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;
CREATE TABLE "security_questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"question" varchar(500) NOT NULL,
	"answer" varchar(500) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "user_follow_up_emails" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"sent_by_admin_id" uuid,
	"sent_by_admin_email" varchar(255),
	"sent_by_admin_name" varchar(255),
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	"email_type" "email_type" DEFAULT 'follow-up' NOT NULL
);

CREATE TABLE "users" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" varchar(255) NOT NULL,
	"first_name" varchar(255) NOT NULL,
	"last_name" varchar(255) NOT NULL,
	"account_type" "account_type" NOT NULL,
	"password" varchar(255),
	"doctor_specialty" text[],
	"languages" text[],
	"countries" text[],
	"missions" text[],
	"gender" "gender",
	"dob" timestamp with time zone,
	"image" text,
	"medical_license" text,
	"medical_licenses" json,
	"authorized" boolean,
	"approval_date" timestamp with time zone,
	"denial_date" timestamp with time zone,
	"temp_password_reset_code" varchar(255),
	"temp_code_expiry" timestamp with time zone,
	"admin_reset_password_link" text,
	"admin_reset_link_expiry" timestamp with time zone,
	"password_reset_count" integer DEFAULT 0,
	"is_admin_created" boolean DEFAULT false,
	"account_confirmed" boolean DEFAULT true,
	"admin_created_by" json,
	"admin_created_date" timestamp with time zone,
	"email_sent_date" timestamp with time zone,
	"confirmation_token" varchar(255),
	"confirmation_token_expiry" timestamp with time zone,
	"verification_code" varchar(10),
	"verification_code_expiry" timestamp with time zone,
	"token_session_expiry" timestamp with time zone,
	"two_factor_status" varchar(20),
	"two_factor_grace_deadline" timestamp with time zone,
	"token_version" integer DEFAULT 0 NOT NULL,
	"web_session_version" integer DEFAULT 0 NOT NULL,
	"provider_kind_id" uuid,
	"provider_kind_other" varchar(60),
	"training_stage" varchar(16),
	"demo_visitor_id" uuid,
	"last_login" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email"),
	CONSTRAINT "users_training_stage_known" CHECK ("users"."training_stage" IS NULL OR "users"."training_stage" IN ('qualified', 'in_training', 'student')),
	CONSTRAINT "users_training_stage_needs_kind" CHECK ("users"."training_stage" IS NULL OR "users"."provider_kind_id" IS NOT NULL),
	CONSTRAINT "users_provider_kind_other_needs_kind" CHECK ("users"."provider_kind_other" IS NULL OR "users"."provider_kind_id" IS NOT NULL)
);

CREATE TABLE "admins" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"demo_space" uuid,
	"user_id" uuid NOT NULL,
	"first_name" varchar(255) NOT NULL,
	"last_name" varchar(255) NOT NULL,
	"email" varchar(255) NOT NULL,
	"admin_start_date" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "admins_user_id_unique" UNIQUE("user_id")
);

CREATE TABLE "admin_notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sender_id" uuid,
	"message" text NOT NULL,
	"type" "admin_notification_type" DEFAULT 'announcement' NOT NULL,
	"email_sent" boolean DEFAULT false NOT NULL,
	"action_url" text,
	"description" text,
	"links" json,
	"images" json,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "patient_media" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"url" text NOT NULL,
	"content_type" varchar(100),
	"source" varchar(32),
	"video_call_session_id" uuid,
	"case_id" uuid,
	"uploaded_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "patients" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"first_name" varchar(255),
	"last_name" varchar(255),
	"mrn" integer DEFAULT nextval('patients_mrn_seq'),
	"phone" json,
	"email" varchar(255),
	"telegram_chat_id" varchar(255),
	"telegram_access_hash" varchar(255),
	"bmi" varchar(50),
	"height_value" numeric,
	"height_unit" varchar(32),
	"weight_value" numeric,
	"weight_unit" varchar(32),
	"dob" timestamp with time zone,
	"gender" "patient_gender",
	"country" varchar(255),
	"city" varchar(255),
	"language" varchar(100),
	"occupation" varchar(255),
	"chief_complaint" text,
	"diagnosis" text,
	"diagnosis_cat" varchar(255),
	"icd10" varchar(255),
	"hospital" varchar(255),
	"priority" "priority" DEFAULT 'Not Selected',
	"specialties" text[],
	"status" "status" DEFAULT 'Pre-Op / Not Cleared',
	"baseline_ambu" "baseline_ambu",
	"pmhx" text,
	"pshx" text,
	"famhx" text,
	"allergies" text,
	"current_meds" text,
	"prev_meds" text,
	"smoke_count" varchar(100),
	"drink_count" varchar(100),
	"other_drugs" text,
	"coordinator_id" uuid,
	"triaged_by" json,
	"care_team" json DEFAULT '[]'::json,
	"is_patient" boolean,
	"patient_relation" varchar(255),
	"gender_preference" varchar(50),
	"previously_registered" varchar(50),
	"scheduled_vid_chat" timestamp with time zone,
	"surgery_date" timestamp with time zone,
	"planned_operation" text,
	"planned_minutes" integer,
	"mission_id" uuid,
	"dashboard_notes" text,
	"has_submitted_info" boolean DEFAULT false,
	"has_specialty_without_doctors" boolean DEFAULT false,
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "patients_mrn_unique" UNIQUE("mrn")
);

CREATE TABLE "rx_order_access" (
	"rx_order_id" uuid PRIMARY KEY NOT NULL,
	"code_hash" text NOT NULL,
	"code_salt" text NOT NULL,
	"consecutive_failures" integer DEFAULT 0 NOT NULL,
	"lifetime_failures" integer DEFAULT 0 NOT NULL,
	"retry_after" timestamp with time zone,
	"pharmacy_failures" integer DEFAULT 0 NOT NULL,
	"pharmacy_retry_after" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"rotated_at" timestamp with time zone,
	"expires_at" timestamp with time zone
);

CREATE TABLE "rx_order_access_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rx_order_id" uuid NOT NULL,
	"gate" text NOT NULL,
	"succeeded" boolean NOT NULL,
	"ip_hash" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "rx_orders" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"rx_order_id" varchar(255) NOT NULL,
	"doctor_specialty" varchar(255),
	"prescribing_dr" varchar(255) NOT NULL,
	"prescriber_kind" text,
	"dr_email" varchar(255) NOT NULL,
	"dr_id" varchar(255) NOT NULL,
	"prescribed_date" timestamp with time zone NOT NULL,
	"valid_till" timestamp with time zone NOT NULL,
	"city" varchar(255) NOT NULL,
	"prescriptions" json NOT NULL,
	"patient_rx_url" text,
	"pharmacy_qr_code" text,
	"pharmacy_qr_url" text,
	"rx_dispenser_name" varchar(255),
	"rx_dispenser_contact" varchar(255),
	"rx_status" "rx_order_status",
	"submitted" boolean DEFAULT false,
	"partial_rx_notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"patient_link_sent_at" timestamp with time zone,
	"patient_link_sent_by" uuid,
	"patient_link_opened_at" timestamp with time zone,
	"patient_link_open_count" integer DEFAULT 0 NOT NULL,
	"patient_link_failed_count" integer DEFAULT 0 NOT NULL,
	"patient_link_last_failed_at" timestamp with time zone,
	"patient_link_lock_state" text DEFAULT 'ok' NOT NULL,
	"pharmacy_link_opened_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"cancelled_by_role" text,
	"cancelled_by_user_id" uuid,
	"cancellation_reason" text,
	"cancellation_reason_code" text,
	"encounter_id" uuid
);

CREATE TABLE "note_edits" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"note_id" uuid NOT NULL,
	"patient_id" uuid,
	"editor_id" uuid,
	"editor_name" varchar(255),
	"editor_account_type" varchar(50),
	"editor_care_team_role" varchar(50),
	"edit_type" "note_edit_type" NOT NULL,
	"content_snapshot" json,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "notes" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"email" varchar(255) NOT NULL,
	"note_type" "note_type" NOT NULL,
	"date" timestamp with time zone DEFAULT now() NOT NULL,
	"author_name" varchar(255),
	"author_id" uuid,
	"attending_physician_id" uuid,
	"attending_physician_name" varchar(255),
	"content" json,
	"draft" boolean DEFAULT true NOT NULL,
	"encounter_id" uuid,
	"last_editor_id" uuid,
	"last_editor_name" varchar(255),
	"last_editor_account_type" varchar(50),
	"last_editor_care_team_role" varchar(50),
	"skip_edit_record" boolean DEFAULT false,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "med_orders" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"oid" varchar(255),
	"doctor_specialty" varchar(255) NOT NULL,
	"prescribing_dr" varchar(255) NOT NULL,
	"prescriber_kind" text,
	"dr_email" varchar(255) NOT NULL,
	"dr_id" uuid NOT NULL,
	"order_date" timestamp with time zone DEFAULT now() NOT NULL,
	"patient_name" varchar(255) NOT NULL,
	"patient_phone" varchar(50) NOT NULL,
	"patient_city" varchar(255) NOT NULL,
	"patient_country" varchar(255) NOT NULL,
	"patient_id" uuid NOT NULL,
	"validated" boolean DEFAULT false NOT NULL,
	"medications" json NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "user_settings" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"last_view" varchar(500) DEFAULT '/',
	"last_view_saved_at" varchar(255),
	"last_view_session_id" varchar(255),
	"save_last_page" boolean DEFAULT false,
	"theme_mode" varchar(20) DEFAULT 'system',
	"unit_system" varchar(10) DEFAULT 'metric' NOT NULL,
	"number_format" varchar(10) DEFAULT 'point' NOT NULL,
	"date_format" varchar(10) DEFAULT 'month' NOT NULL,
	"push_notifications_enabled" boolean DEFAULT true,
	"notify_internal_messages" boolean DEFAULT true,
	"notify_patient_messages" boolean DEFAULT true,
	"notify_patient_actions" boolean DEFAULT true,
	"notify_calls" boolean DEFAULT true,
	"notify_case_list" boolean DEFAULT true,
	"start_screen" varchar(16) DEFAULT 'dashboard' NOT NULL,
	"time_format" varchar(8) DEFAULT 'auto' NOT NULL,
	"time_zone_mode" varchar(8) DEFAULT 'mission' NOT NULL,
	"home_time_zone" varchar(64),
	"quiet_hours_enabled" boolean DEFAULT false,
	"quiet_hours_start" varchar(10),
	"quiet_hours_end" varchar(10),
	"quiet_hours_timezone" varchar(100),
	"media_cache_enabled" boolean DEFAULT true,
	"media_cache_wifi_only" boolean DEFAULT true,
	"data_sync_wifi_only" boolean DEFAULT false,
	"translation_model_wifi_only" boolean DEFAULT true,
	"voice_sensitivity" varchar(20) DEFAULT 'adaptive',
	"call_transcription_mode" varchar(16) DEFAULT 'off',
	"code_list_notices_dismissed_at" timestamp with time zone,
	"whats_new_seen" text,
	"patient_chart_view" varchar(30) DEFAULT 'tabs',
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_settings_user_id_unique" UNIQUE("user_id")
);

CREATE TABLE "push_devices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"platform" "device_platform" NOT NULL,
	"token" text NOT NULL,
	"environment" "device_environment" DEFAULT 'prod' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"device_id" varchar(255),
	"device_model" varchar(100),
	"app_version" varchar(50),
	"build_number" varchar(50),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "push_devices_token_platform_env_unique" UNIQUE("token","platform","environment")
);

CREATE TABLE "notification_recipients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"notification_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source_id" uuid,
	"message" text NOT NULL,
	"type" "notification_type" DEFAULT 'message' NOT NULL,
	"subject" varchar(500),
	"patient_id" uuid,
	"redirect_to" varchar(500),
	"category" varchar(50),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "user_notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"notification_id" uuid NOT NULL,
	"read" boolean DEFAULT false NOT NULL,
	"read_at" timestamp with time zone,
	"dismissed" boolean DEFAULT false NOT NULL,
	"dismissed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "patient_follow_ups" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"chat_id" varchar(255) NOT NULL,
	"telegram_thread_id" uuid NOT NULL,
	"message" text DEFAULT '',
	"follow_up_sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "telegram_thread_participants" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"thread_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "telegram_threads" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"chat_id" varchar(255) NOT NULL,
	"patient_id" uuid,
	"participants" text[],
	"unread_count" integer DEFAULT 0 NOT NULL,
	"status" "thread_status" DEFAULT 'active' NOT NULL,
	"messages" json DEFAULT '[]'::json,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "telegram_threads_chat_id_unique" UNIQUE("chat_id")
);

CREATE TABLE "internal_message_thread_participants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"thread_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"unread_count" integer DEFAULT 0 NOT NULL,
	"last_read_at" timestamp with time zone,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	"left_at" timestamp with time zone
);

CREATE TABLE "internal_message_threads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" varchar(255) DEFAULT '',
	"participants" text[] NOT NULL,
	"unread_count" integer DEFAULT 0 NOT NULL,
	"status" "internal_thread_status" DEFAULT 'active' NOT NULL,
	"messages" json DEFAULT '[]'::json,
	"last_activity" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"is_group_chat" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "internal_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"thread_id" uuid NOT NULL,
	"text" text DEFAULT '' NOT NULL,
	"sender" text NOT NULL,
	"sender_id" uuid NOT NULL,
	"timestamp" timestamp with time zone DEFAULT now() NOT NULL,
	"type" "internal_message_type" DEFAULT 'text' NOT NULL,
	"media_url" text DEFAULT '',
	"reply_to" text,
	"forwarded_from" text DEFAULT '',
	"deleted_at" timestamp with time zone,
	"updated_at" timestamp with time zone,
	"read" boolean DEFAULT false NOT NULL,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "telegram_messages" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"thread_id" uuid NOT NULL,
	"text" text DEFAULT '' NOT NULL,
	"sender" text NOT NULL,
	"sender_id" text,
	"timestamp" timestamp with time zone DEFAULT now() NOT NULL,
	"type" "message_type" DEFAULT 'text' NOT NULL,
	"media_url" text DEFAULT '',
	"reply_to" text,
	"forwarded_from" text DEFAULT '',
	"deleted_at" timestamp with time zone,
	"updated_at" timestamp with time zone,
	"translated_text" text,
	"is_translated" boolean DEFAULT false,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "patient_intakes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"intake_message" text DEFAULT 'Welcome! Please complete your registration:',
	"confirmation_message" text DEFAULT 'Thank you for joining! We''ll guide you through the next steps.',
	"updated_by" uuid,
	"mode" "intake_mode" DEFAULT 'default' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "telegram_intake_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token" varchar(255) NOT NULL,
	"patient_id" uuid NOT NULL,
	"telegram_chat_id" varchar(255) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"is_valid" boolean DEFAULT true NOT NULL,
	"submitted" boolean DEFAULT false NOT NULL,
	"submitted_at" timestamp with time zone,
	CONSTRAINT "telegram_intake_tokens_token_unique" UNIQUE("token")
);

CREATE TABLE "user_profile_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"changed_by" uuid NOT NULL,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"changes" json NOT NULL,
	"is_admin_action" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "user_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"last_read_at" timestamp with time zone DEFAULT now() NOT NULL,
	"unread_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_messages_user_id_unique" UNIQUE("user_id")
);

CREATE TABLE "code_concepts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"system" text NOT NULL,
	"code" varchar(64) NOT NULL,
	"display" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "cpt_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(10) NOT NULL,
	"description" varchar(1000) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "icd10_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(10) NOT NULL,
	"description" varchar(1000) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "user_profile_update_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"field_name" "admin_approval_field" NOT NULL,
	"current_value" json,
	"requested_value" json NOT NULL,
	"status" "profile_request_status" DEFAULT 'pending' NOT NULL,
	"user_email" varchar(255) NOT NULL,
	"user_name" varchar(500) NOT NULL,
	"reviewed_by" uuid,
	"reviewed_by_email" varchar(255),
	"reviewed_by_name" varchar(500),
	"reviewed_at" timestamp with time zone,
	"review_notes" text,
	"closed_match" boolean,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "passkey_credentials" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"credential_id" text NOT NULL,
	"public_key" text NOT NULL,
	"counter" bigint DEFAULT 0 NOT NULL,
	"credential_device_type" varchar(32),
	"credential_backed_up" boolean DEFAULT false,
	"transports" text[],
	"device_name" varchar(255),
	"aaguid" varchar(36),
	"is_active" boolean DEFAULT true NOT NULL,
	"last_used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "passkey_credentials_credential_id_unique" UNIQUE("credential_id")
);

CREATE TABLE "totp_credentials" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"encrypted_secret" text NOT NULL,
	"encryption_iv" text NOT NULL,
	"encryption_tag" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"is_verified" boolean DEFAULT false NOT NULL,
	"last_used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "two_factor_recovery_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" varchar(20) NOT NULL,
	"code_hash" text NOT NULL,
	"created_by" uuid,
	"expires_at" timestamp with time zone,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "two_factor_reset_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"requested_by" uuid,
	"approved_by" uuid,
	"declined_by" uuid,
	"status" varchar(16) DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL
);

CREATE TABLE "sign_in_limits" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" varchar(20) NOT NULL,
	"failures" integer DEFAULT 0 NOT NULL,
	"blocked_until" timestamp with time zone,
	"window_started_at" timestamp with time zone,
	"last_failure_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "staff_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" varchar(8) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_active_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"idle_minutes" integer,
	"ended_at" timestamp with time zone,
	"end_reason" varchar(24),
	"device_label" varchar(80),
	"last_ip" varchar(45),
	"app_version" varchar(50),
	"app_platform" varchar(8),
	"app_build" integer,
	"data_shape" integer,
	CONSTRAINT "staff_sessions_app_platform_check" CHECK ("staff_sessions"."app_platform" in ('ios', 'android'))
);

CREATE TABLE "oidc_access_tokens" (
	"id" varchar(255) PRIMARY KEY NOT NULL,
	"grant_id" varchar(255),
	"payload" jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);

CREATE TABLE "oidc_authorization_codes" (
	"id" varchar(255) PRIMARY KEY NOT NULL,
	"grant_id" varchar(255),
	"payload" jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone
);

CREATE TABLE "oidc_backchannel_auth_requests" (
	"id" varchar(255) PRIMARY KEY NOT NULL,
	"payload" jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);

CREATE TABLE "oidc_client_credentials" (
	"id" varchar(255) PRIMARY KEY NOT NULL,
	"payload" jsonb NOT NULL,
	"expires_at" timestamp with time zone
);

CREATE TABLE "oidc_device_codes" (
	"id" varchar(255) PRIMARY KEY NOT NULL,
	"user_code" varchar(255),
	"grant_id" varchar(255),
	"payload" jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone
);

CREATE TABLE "oidc_grants" (
	"id" varchar(255) PRIMARY KEY NOT NULL,
	"payload" jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);

CREATE TABLE "oidc_interactions" (
	"id" varchar(255) PRIMARY KEY NOT NULL,
	"payload" jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);

CREATE TABLE "oidc_pushed_authorization_requests" (
	"id" varchar(255) PRIMARY KEY NOT NULL,
	"payload" jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);

CREATE TABLE "oidc_refresh_tokens" (
	"id" varchar(255) PRIMARY KEY NOT NULL,
	"grant_id" varchar(255),
	"payload" jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone
);

CREATE TABLE "oidc_replay_detection" (
	"id" varchar(255) PRIMARY KEY NOT NULL,
	"payload" jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);

CREATE TABLE "oidc_sessions" (
	"id" varchar(255) PRIMARY KEY NOT NULL,
	"grant_id" varchar(255),
	"payload" jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);

CREATE TABLE "oidc_signing_keys" (
	"id" varchar(64) PRIMARY KEY NOT NULL,
	"encrypted_private_key" text NOT NULL,
	"iv" text NOT NULL,
	"tag" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "missions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(255) NOT NULL,
	"country" varchar(255) NOT NULL,
	"city" varchar(255),
	"hospitals" json DEFAULT '[]'::json,
	"description" text,
	"status" "mission_status" DEFAULT 'planned' NOT NULL,
	"start_date" timestamp with time zone,
	"end_date" timestamp with time zone,
	"default_intake_hospital" varchar(255),
	"is_active_intake" boolean DEFAULT false NOT NULL,
	"group_chat_thread_id" uuid,
	"created_by" uuid,
	"urls" json DEFAULT '[]'::json,
	"kind" varchar(16) DEFAULT 'mission' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "missions_kind_check" CHECK ("missions"."kind" in ('mission', 'program'))
);

CREATE TABLE "mission_attachments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mission_id" uuid NOT NULL,
	"uploaded_by" uuid NOT NULL,
	"file_path" varchar(500) NOT NULL,
	"file_name" varchar(255) NOT NULL,
	"display_name" varchar(255) NOT NULL,
	"file_size" integer,
	"content_type" varchar(100) NOT NULL,
	"upload_type" "mission_attachment_type" DEFAULT 'admin_document' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "mission_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"mission_id" uuid NOT NULL,
	"status" "request_status" DEFAULT 'pending' NOT NULL,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"review_notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "care_team_conflicts" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"conflicting_user_ids" text[] NOT NULL,
	"status" "conflict_status" DEFAULT 'unresolved' NOT NULL,
	"resolved_by" uuid,
	"resolved_at" timestamp with time zone,
	"resolution_notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "patient_care_team" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "care_team_role" NOT NULL,
	"is_lead" boolean DEFAULT false NOT NULL,
	"assigned_at" timestamp with time zone DEFAULT now() NOT NULL,
	"assigned_by" uuid,
	"removed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "patient_drafts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"first_name" varchar(255),
	"last_name" varchar(255),
	"phone" json,
	"email" varchar(255),
	"dob" timestamp with time zone,
	"gender" varchar(50),
	"country" varchar(255),
	"city" varchar(255),
	"language" varchar(100),
	"chief_complaint" text,
	"allergies" text,
	"current_meds" text,
	"pmhx" text,
	"pshx" text,
	"famhx" text,
	"specialties" text[],
	"hospital" varchar(255),
	"mission_id" uuid,
	"created_by_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "user_feedback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"category" "feedback_category" NOT NULL,
	"title" varchar(255) NOT NULL,
	"description" text NOT NULL,
	"attachments" json DEFAULT '[]'::json,
	"app_sections" json DEFAULT '[]'::json,
	"platform" "feedback_platform" NOT NULL,
	"mobile_platform" "mobile_platform",
	"status" "feedback_status" DEFAULT 'open' NOT NULL,
	"sync_diagnostics" json,
	"app_version" varchar(50),
	"admin_notes" text,
	"thread_id" uuid,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "pending_link_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(10) NOT NULL,
	"telegram_chat_id" varchar(255) NOT NULL,
	"status" "pending_link_status" DEFAULT 'pending' NOT NULL,
	"attempted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone
);

CREATE TABLE "telegram_link_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(10) NOT NULL,
	"patient_id" uuid NOT NULL,
	"created_by_id" uuid,
	"is_used" boolean DEFAULT false NOT NULL,
	"used_at" timestamp with time zone,
	"telegram_chat_id" varchar(255),
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "telegram_link_codes_code_unique" UNIQUE("code")
);

CREATE TABLE "video_call_sessions" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"room_name" varchar(128) NOT NULL,
	"started_by_id" uuid,
	"invite_token" varchar(64) NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"is_revoked" boolean DEFAULT false NOT NULL,
	"started_at" timestamp with time zone,
	"patient_joined_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"duration_seconds" integer,
	"status" "video_call_status" DEFAULT 'pending' NOT NULL,
	"ended_reason" varchar(64),
	"call_notes" text,
	"photo_consent_at" timestamp with time zone,
	"photo_consent_by_id" uuid,
	"photo_consent_denied_at" timestamp with time zone,
	"transcription_consent" varchar(16),
	"transcription_consent_at" timestamp with time zone,
	"transcription_consent_locale" varchar(16),
	"transcription_consent_prompt_version" varchar(32),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "video_call_sessions_invite_token_unique" UNIQUE("invite_token")
);

CREATE TABLE "backup_restores" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"backup_id" uuid NOT NULL,
	"restored_by" uuid NOT NULL,
	"status" "restore_status" DEFAULT 'pending' NOT NULL,
	"conflict_strategy" "conflict_strategy" NOT NULL,
	"tables_restored" json,
	"total_inserted" integer DEFAULT 0,
	"total_updated" integer DEFAULT 0,
	"total_skipped" integer DEFAULT 0,
	"total_failed" integer DEFAULT 0,
	"error_log" json,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "backups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_by" uuid NOT NULL,
	"file_name" varchar(255) NOT NULL,
	"file_path" text NOT NULL,
	"file_size" bigint NOT NULL,
	"status" "backup_status" DEFAULT 'uploading' NOT NULL,
	"backup_mode" "backup_mode" DEFAULT 'clinical' NOT NULL,
	"backup_source" "backup_source" DEFAULT 'mobile' NOT NULL,
	"tables" json NOT NULL,
	"total_records" integer NOT NULL,
	"checksum" varchar(64),
	"device_info" json,
	"encrypted" boolean DEFAULT false NOT NULL,
	"includes_auth" boolean DEFAULT false NOT NULL,
	"auth_dump_path" text,
	"auth_meta" json,
	"error_message" text,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "call_participants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"call_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "call_participant_role" NOT NULL,
	"status" "call_participant_status" DEFAULT 'ringing' NOT NULL,
	"invited_at" timestamp with time zone DEFAULT now() NOT NULL,
	"joined_at" timestamp with time zone,
	"left_at" timestamp with time zone,
	"client_platform" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "call_participants_call_user_unique" UNIQUE("call_id","user_id")
);

CREATE TABLE "calls" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"room_name" text NOT NULL,
	"kind" "call_kind" DEFAULT 'audio' NOT NULL,
	"status" "call_status" DEFAULT 'ringing' NOT NULL,
	"initiator_id" uuid NOT NULL,
	"is_group_call" boolean DEFAULT false NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"answered_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"duration_seconds" integer,
	"end_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "calls_room_name_unique" UNIQUE("room_name")
);

CREATE TABLE "legal_document_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"markdown" text NOT NULL,
	"source_markdown" text NOT NULL,
	"source_checkboxes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"content" jsonb NOT NULL,
	"checkboxes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"requires_reacceptance" boolean DEFAULT false NOT NULL,
	"translation_checked" boolean DEFAULT true NOT NULL,
	"base_version_id" uuid,
	"effective_at" timestamp with time zone NOT NULL,
	"published_by" uuid,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "legal_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" "legal_document_kind" NOT NULL,
	"language" varchar(20) NOT NULL,
	"draft_markdown" text DEFAULT '' NOT NULL,
	"draft_checkboxes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"template_id" varchar(60),
	"translation_checked_by" uuid,
	"translation_checked_at" timestamp with time zone,
	"current_version_id" uuid,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "organization_profile" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"name" varchar(200),
	"short_name" varchar(40),
	"legal_name" varchar(200),
	"address" text,
	"contact_email" varchar(320),
	"contact_phone" varchar(50),
	"website" varchar(500),
	"logo_original_key" text,
	"logo_keys" jsonb,
	"logo_hash" varchar(16),
	"primary_color" varchar(7),
	"secondary_color" varchar(7),
	"brand_patient_pages" boolean DEFAULT false NOT NULL,
	"show_powered_by" boolean DEFAULT true NOT NULL,
	"phone_code_list" varchar(16) DEFAULT 'common' NOT NULL,
	"mission_file_access" varchar(16) DEFAULT 'open_missions' NOT NULL,
	"surgery_clearance" varchar(16) DEFAULT 'triage' NOT NULL,
	"push_detail_level" varchar(20) DEFAULT 'minimal' NOT NULL,
	"block_screenshots" boolean DEFAULT true NOT NULL,
	"leads_delete_patients" boolean DEFAULT false NOT NULL,
	"chart_access_retention_days" integer,
	"two_factor_reset_policy" varchar(16) DEFAULT 'any_admin' NOT NULL,
	"arabic_month_names" varchar(10) DEFAULT 'gulf' NOT NULL,
	"patient_languages_off" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"work_style" varchar(16) DEFAULT 'missions' NOT NULL,
	"mission_word" varchar(16) DEFAULT 'mission' NOT NULL,
	"cycle_start_month" smallint DEFAULT 1 NOT NULL,
	"time_zone" varchar(64),
	"month_names" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"anesthesia_leads_edit_lists" boolean DEFAULT false NOT NULL,
	"module_preset" varchar(16),
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organization_profile_single_row" CHECK ("organization_profile"."id" = 1),
	CONSTRAINT "organization_profile_work_style_check" CHECK ("organization_profile"."work_style" in ('missions', 'programs', 'both')),
	CONSTRAINT "organization_profile_mission_word_check" CHECK ("organization_profile"."mission_word" in ('mission', 'program', 'project', 'deployment', 'service')),
	CONSTRAINT "organization_profile_cycle_start_month_check" CHECK ("organization_profile"."cycle_start_month" between 1 and 12),
	CONSTRAINT "organization_profile_module_preset_check" CHECK ("organization_profile"."module_preset" is null or "organization_profile"."module_preset" in ('surgical', 'telehealth', 'both'))
);

CREATE TABLE "patient_consents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"version_id" uuid,
	"template_id" varchar(60),
	"language" varchar(20) NOT NULL,
	"checked" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"draft_text" boolean DEFAULT false NOT NULL,
	"intake_token_id" uuid,
	"accepted_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "user_agreements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"version_id" uuid,
	"kind" "legal_document_kind" NOT NULL,
	"template_id" varchar(60),
	"platform" varchar(20) NOT NULL,
	"accepted_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "notification_deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"channel" varchar(20) DEFAULT 'staff_bot' NOT NULL,
	"user_id" uuid NOT NULL,
	"notification_id" uuid,
	"kind" varchar(40) NOT NULL,
	"dedupe_key" varchar(200),
	"collapse_key" varchar(200),
	"priority" smallint DEFAULT 1 NOT NULL,
	"text" text,
	"button_url" varchar(500),
	"target_path" varchar(500),
	"button_label" varchar(64),
	"callback_buttons" jsonb,
	"silent" boolean DEFAULT false NOT NULL,
	"action" varchar(10) DEFAULT 'send' NOT NULL,
	"target_delivery_id" uuid,
	"status" varchar(12) DEFAULT 'pending' NOT NULL,
	"drop_reason" varchar(20),
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"locked_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"chat_id" bigint,
	"provider_message_id" bigint,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone,
	CONSTRAINT "notification_deliveries_dedupe_key_unique" UNIQUE("dedupe_key")
);

CREATE TABLE "patient_message_notices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"chat_id" varchar(255) NOT NULL,
	"user_id" uuid NOT NULL,
	"notified_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "staff_bot_link_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" varchar(64) NOT NULL,
	"code_hash" varchar(64) NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"claimed_at" timestamp with time zone,
	"telegram_user_id" bigint,
	"chat_id" bigint,
	"telegram_username" varchar(64),
	"telegram_first_name" varchar(128),
	"bot_id" bigint,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_bot_link_tokens_token_hash_unique" UNIQUE("token_hash")
);

CREATE TABLE "staff_bot_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"telegram_user_id" bigint NOT NULL,
	"chat_id" bigint NOT NULL,
	"telegram_username" varchar(64),
	"telegram_first_name" varchar(128),
	"bot_id" bigint NOT NULL,
	"status" varchar(20) DEFAULT 'active' NOT NULL,
	"confirmed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_delivery_at" timestamp with time zone,
	"last_error" text,
	"last_error_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_bot_links_user_id_unique" UNIQUE("user_id"),
	CONSTRAINT "staff_bot_links_telegram_user_id_unique" UNIQUE("telegram_user_id")
);

CREATE TABLE "staff_bot_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"mode" varchar(20),
	"detail_level" varchar(20) DEFAULT 'minimal' NOT NULL,
	"quiet_hours_behavior" varchar(10) DEFAULT 'drop' NOT NULL,
	"calls_enabled" boolean DEFAULT false NOT NULL,
	"delete_on_read" boolean DEFAULT false NOT NULL,
	"sign_in_approval" boolean DEFAULT true NOT NULL,
	"org_display_name" varchar(200),
	"updated_by" uuid,
	"bot_id" bigint,
	"bot_username" varchar(64),
	"bot_token_hint" varchar(16),
	"bot_heartbeat_at" timestamp with time zone,
	"bot_last_error" text,
	"bot_last_error_at" timestamp with time zone,
	"apns_configured" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "staff_confirmations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" varchar(30) NOT NULL,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"match_number" smallint NOT NULL,
	"choices" jsonb NOT NULL,
	"context" jsonb NOT NULL,
	"login_token_hash" varchar(64),
	"delivery_id" uuid,
	"reason" varchar(20),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"decided_at" timestamp with time zone,
	"decided_via" varchar(20)
);

CREATE TABLE "org_modules" (
	"key" varchar(64) PRIMARY KEY NOT NULL,
	"id" uuid NOT NULL,
	"enabled" boolean NOT NULL,
	"changed_by_id" uuid,
	"changed_by_name" text,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "org_modules_id_unique" UNIQUE("id"),
	CONSTRAINT "org_modules_id_from_key" CHECK ("org_modules"."id" = md5('firstline:org_module:' || "org_modules"."key")::uuid)
);

CREATE TABLE "medgemma_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"runs_on" varchar(20) DEFAULT 'own_machine' NOT NULL,
	"schedule_hours" integer DEFAULT 1 NOT NULL,
	"suggest_now_fast" boolean DEFAULT false NOT NULL,
	"triage_specialty_on" boolean DEFAULT true NOT NULL,
	"look_first_on" boolean DEFAULT true NOT NULL,
	"hide_buttons" boolean DEFAULT false NOT NULL,
	"next_run_at" timestamp with time zone,
	"run_requested_at" timestamp with time zone,
	"running_since" timestamp with time zone,
	"last_run_at" timestamp with time zone,
	"last_run_finished_at" timestamp with time zone,
	"last_run_count" integer,
	"last_run_ms" integer,
	"last_error" varchar(300),
	"last_error_at" timestamp with time zone,
	"last_postponed_at" timestamp with time zone,
	"last_postponed_detail" varchar(200),
	"waited_notice_on" varchar(10),
	"hold_until" timestamp with time zone,
	"hold_reason" varchar(80),
	"hold_commit" varchar(40),
	"paused_reason" varchar(20),
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "medgemma_suggestions" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request" varchar(40) NOT NULL,
	"patient_id" uuid NOT NULL,
	"fingerprint" varchar(64) NOT NULL,
	"state" varchar(20) NOT NULL,
	"why" varchar(20),
	"suggestions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"reason" text,
	"confidence" integer,
	"model" varchar(200),
	"runs_on" varchar(20),
	"source" varchar(20) NOT NULL,
	"attempts" integer DEFAULT 1 NOT NULL,
	"duration_ms" integer,
	"made_at" timestamp with time zone DEFAULT now() NOT NULL,
	"outcome" varchar(20),
	"outcome_specialty" text,
	"outcome_by" uuid,
	"outcome_at" timestamp with time zone
);

CREATE TABLE "push_gateway_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"gateway_url" text,
	"install_id" varchar(64),
	"key_encrypted" text,
	"key_iv" varchar(32),
	"key_tag" varchar(32),
	"registered_at" timestamp with time zone,
	"challenge_token" varchar(128),
	"challenge_expires_at" timestamp with time zone,
	"last_check_at" timestamp with time zone,
	"last_check_ok" boolean,
	"last_check_detail" varchar(200),
	"last_problem" varchar(40),
	"last_problem_detail" varchar(200),
	"last_problem_at" timestamp with time zone,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "admin_setup_checklist" (
	"item_key" varchar(64) PRIMARY KEY NOT NULL,
	"done_at" timestamp with time zone DEFAULT now() NOT NULL,
	"done_by" uuid
);

CREATE TABLE "cli_assertions" (
	"key_id" uuid NOT NULL,
	"jti" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "cli_assertions_key_id_jti_pk" PRIMARY KEY("key_id","jti")
);

CREATE TABLE "cli_keys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"scopes" text[] DEFAULT '{}'::text[] NOT NULL,
	"public_jwk" jsonb,
	"fingerprint" text,
	"pair_handle" varchar(8),
	"pair_secret_hash" text,
	"pair_expires_at" timestamp with time zone,
	"pair_failures" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"expiry_notice_stage" smallint DEFAULT 0 NOT NULL,
	"rate_tokens" double precision DEFAULT 30 NOT NULL,
	"rate_at" timestamp with time zone,
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"paired_at" timestamp with time zone,
	"last_used_at" timestamp with time zone,
	"last_used_ip" text,
	"last_cli_version" varchar(32),
	"revoked_at" timestamp with time zone,
	"revoked_by_id" uuid,
	CONSTRAINT "cli_keys_scopes_known" CHECK ("cli_keys"."scopes" <@ ARRAY['export', 'import', 'openemr', 'api-clients', 'notices:send']::text[]),
	CONSTRAINT "cli_keys_expiry_notice_stage" CHECK ("cli_keys"."expiry_notice_stage" BETWEEN 0 AND 4)
);

CREATE TABLE "cli_tokens" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"key_id" uuid NOT NULL,
	"scopes" text[] DEFAULT '{}'::text[] NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "data_exchange_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"action" varchar(32) NOT NULL,
	"outcome" varchar(16) DEFAULT 'succeeded' NOT NULL,
	"user_id" uuid,
	"user_name" text,
	"connection_id" uuid,
	"api_client_id" uuid,
	"cli_key_id" uuid,
	"job_id" uuid,
	"counts" jsonb,
	"detail" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "external_identifiers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"resource_type" varchar(64) NOT NULL,
	"local_id" uuid NOT NULL,
	"system" text NOT NULL,
	"external_id" text NOT NULL,
	"external_alt_id" text,
	"external_version" text,
	"created_by_job_id" uuid,
	"last_synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "fhir_api_assertions" (
	"client_id" uuid NOT NULL,
	"jti" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "fhir_api_assertions_client_id_jti_pk" PRIMARY KEY("client_id","jti")
);

CREATE TABLE "fhir_api_clients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"contact" text,
	"jwks" jsonb,
	"jwks_url" text,
	"allow_private_address" boolean DEFAULT false NOT NULL,
	"resource_types" text[] DEFAULT '{}'::text[] NOT NULL,
	"bulk_allowed" boolean DEFAULT true NOT NULL,
	"patient_scope" varchar(16) DEFAULT 'missions' NOT NULL,
	"mission_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"rate_tokens" double precision DEFAULT 60 NOT NULL,
	"rate_at" timestamp with time zone,
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	"revoked_by_id" uuid,
	"last_used_at" timestamp with time zone,
	"last_token_at" timestamp with time zone,
	CONSTRAINT "fhir_api_clients_one_key_source" CHECK (("fhir_api_clients"."jwks" IS NULL) <> ("fhir_api_clients"."jwks_url" IS NULL)),
	CONSTRAINT "fhir_api_clients_patient_scope" CHECK ("fhir_api_clients"."patient_scope" IN ('all', 'missions'))
);

CREATE TABLE "fhir_api_tokens" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"client_id" uuid NOT NULL,
	"scopes" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "fhir_api_usage" (
	"client_id" uuid NOT NULL,
	"hour" timestamp with time zone NOT NULL,
	"interaction" varchar(16) NOT NULL,
	"resource_type" varchar(64) DEFAULT '-' NOT NULL,
	"requests" integer DEFAULT 0 NOT NULL,
	"resources" integer DEFAULT 0 NOT NULL,
	"refused" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "fhir_api_usage_client_id_hour_interaction_resource_type_pk" PRIMARY KEY("client_id","hour","interaction","resource_type")
);

CREATE TABLE "fhir_auto_send" (
	"connection_id" uuid PRIMARY KEY NOT NULL,
	"mode" varchar(16) DEFAULT 'off' NOT NULL,
	"mission_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"on_since" timestamp with time zone,
	"start_choice" varchar(16),
	"start_job_id" uuid,
	"paused_reason" varchar(16),
	"paused_at" timestamp with time zone,
	"quiet_seconds" integer DEFAULT 900 NOT NULL,
	"max_wait_seconds" integer DEFAULT 3600 NOT NULL,
	"changed_by_id" uuid,
	"changed_at" timestamp with time zone,
	"retry_at" timestamp with time zone,
	"failures" integer DEFAULT 0 NOT NULL,
	"stuck_since" timestamp with time zone,
	"stuck_notified_at" timestamp with time zone,
	"scanned_until" timestamp with time zone,
	"lease_until" timestamp with time zone,
	"last_tick_at" timestamp with time zone,
	"ticker_seen_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "fhir_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"singleton" boolean DEFAULT true NOT NULL,
	"base_url" text NOT NULL,
	"private_network" boolean DEFAULT false NOT NULL,
	"ca_certificate" text,
	"pinned_certificate_sha256" text,
	"pinned_certificate_expires_at" timestamp with time zone,
	"server_software" text,
	"server_version" text,
	"fhir_version" text,
	"capabilities" jsonb,
	"pull_client_id" text,
	"pull_key_id" text,
	"pull_private_key_enc" text,
	"pull_public_jwk" jsonb,
	"send_client_id" text,
	"send_client_secret_enc" text,
	"refresh_token_enc" text,
	"refresh_token_expires_at" timestamp with time zone,
	"granted_scopes" text,
	"send_signed_in_as" text,
	"document_category" text DEFAULT 'medical_record' NOT NULL,
	"last_pull_at" timestamp with time zone,
	"last_send_at" timestamp with time zone,
	"last_ok_at" timestamp with time zone,
	"last_error" text,
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fhir_connections_one_trust_choice" CHECK ("fhir_connections"."ca_certificate" IS NULL OR "fhir_connections"."pinned_certificate_sha256" IS NULL)
);

CREATE TABLE "fhir_deleted_resources" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"resource_type" varchar(64) NOT NULL,
	"resource_id" text NOT NULL,
	"patient_id" uuid,
	"mission_id" uuid,
	"deleted_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "fhir_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" "fhir_job_kind" NOT NULL,
	"status" "fhir_job_status" DEFAULT 'queued' NOT NULL,
	"cursor" jsonb,
	"counts" jsonb,
	"report" jsonb,
	"options" jsonb,
	"file_key" text,
	"file_name" text,
	"file_size" integer,
	"connection_id" uuid,
	"api_client_id" uuid,
	"cli_key_id" uuid,
	"admin_notice_at" timestamp with time zone,
	"created_by_id" uuid,
	"error" text,
	"steps" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "fhir_outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"connection_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"state" varchar(24) DEFAULT 'waiting' NOT NULL,
	"first_changed_at" timestamp with time zone NOT NULL,
	"changed_at" timestamp with time zone NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"locked_by" varchar(48),
	"sent_through" timestamp with time zone,
	"last_sent_at" timestamp with time zone,
	"last_source" varchar(16),
	"last_result" jsonb,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "imported_practitioners" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source_system" text NOT NULL,
	"source_id" text NOT NULL,
	"name" text NOT NULL,
	"role" text,
	"email" text,
	"phone" text,
	"record_count" integer DEFAULT 0 NOT NULL,
	"linked_user_id" uuid,
	"created_by_job_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "chart_access_grants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"revoked_by" uuid,
	"revoke_reason" text
);

CREATE TABLE "chart_access_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"action" varchar(16) NOT NULL,
	"source" varchar(8) NOT NULL,
	"reason" text,
	"occurred_at" timestamp with time zone NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"client_event_id" varchar(64)
);

CREATE TABLE "patient_access" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"reason" varchar(16) NOT NULL,
	"look_until" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "sync_scope" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"scope" varchar(8) NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "patient_list_items" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"kind" "list_item_kind" NOT NULL,
	"text" text NOT NULL,
	"code_system" text,
	"code" varchar(64),
	"code_display" text,
	"status" "list_item_status" DEFAULT 'active' NOT NULL,
	"start_date" date,
	"end_date" date,
	"reaction" varchar(255),
	"severity" varchar(16),
	"dose_text" varchar(255),
	"relation" varchar(255),
	"note" text,
	"source" "list_item_source" DEFAULT 'clinician' NOT NULL,
	"recorded_by_id" uuid,
	"recorded_by_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "patient_encounters" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"class" "encounter_class" NOT NULL,
	"status" "encounter_status" NOT NULL,
	"start_at" timestamp with time zone NOT NULL,
	"end_at" timestamp with time zone,
	"reason_text" text,
	"mission_id" uuid,
	"video_call_session_id" uuid,
	"source" "encounter_source" DEFAULT 'clinician' NOT NULL,
	"recorded_by_id" uuid,
	"recorded_by_name" text,
	"note" text,
	"removed_at" timestamp with time zone,
	"removed_by_id" uuid,
	"removed_from_status" "encounter_status",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "patient_encounters_video_call_session_id_unique" UNIQUE("video_call_session_id")
);

CREATE TABLE "patient_observations" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"encounter_id" uuid,
	"category" "observation_category" NOT NULL,
	"code_system" text,
	"code" varchar(64),
	"code_display" text,
	"text" text NOT NULL,
	"value_num" numeric,
	"unit" varchar(32),
	"value_text" text,
	"components" jsonb,
	"reference_range_text" text,
	"effective_at" timestamp with time zone NOT NULL,
	"status" "observation_status" DEFAULT 'final' NOT NULL,
	"note" text,
	"source" "observation_source" DEFAULT 'clinician' NOT NULL,
	"recorded_by_id" uuid,
	"recorded_by_name" text,
	"removed_at" timestamp with time zone,
	"removed_by_id" uuid,
	"removed_from_status" "observation_status",
	"removed_with_visit" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "rx_order_items" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY NOT NULL,
	"rx_order_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"medication_text" text NOT NULL,
	"code_system" text,
	"code" varchar(64),
	"code_display" text,
	"dosage" text,
	"frequency" text,
	"diagnosis_text" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "demo_state" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"seed_version" varchar(64) NOT NULL,
	"seeded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_reset_at" timestamp with time zone,
	"last_activity_at" timestamp with time zone,
	"last_write_at" timestamp with time zone,
	"entries_today" integer DEFAULT 0 NOT NULL,
	"entries_day" date,
	"ip_key" varchar(64),
	"ip_key_day" date,
	CONSTRAINT "demo_state_single_row" CHECK ("demo_state"."id" = 1)
);

CREATE TABLE "demo_visitors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key_hash" varchar(64),
	"role" varchar(16) NOT NULL,
	"ip_hash" varchar(32),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"left_at" timestamp with time zone,
	"setup" varchar(16)
);

CREATE TABLE "demo_patient_pool" (
	"case_key" varchar(16) PRIMARY KEY NOT NULL,
	"kind" varchar(16) NOT NULL,
	"text" jsonb NOT NULL,
	"facts" jsonb NOT NULL,
	"labels" jsonb NOT NULL,
	"data_version" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "demo_patient_pool_kind" CHECK ("demo_patient_pool"."kind" in ('telehealth', 'surgical'))
);

CREATE TABLE "demo_pool_draws" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"space" uuid NOT NULL,
	"case_key" varchar(16) NOT NULL,
	"choice" varchar(8) NOT NULL,
	"language" varchar(8) NOT NULL,
	"patient_id" uuid,
	"drawn_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "anesthesia_assessments" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY NOT NULL,
	"patient_id" uuid NOT NULL,
	"case_id" uuid,
	"happened_at" timestamp with time zone NOT NULL,
	"entered_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"author_id" uuid,
	"author_name" text NOT NULL,
	"device_id" varchar(128) NOT NULL,
	"uploaded_by_id" uuid,
	"status" "case_entry_status" DEFAULT 'final' NOT NULL,
	"struck_at" timestamp with time zone,
	"struck_by_id" uuid,
	"struck_by_name" text,
	"replaces" uuid,
	"asa_class" smallint,
	"asa_emergency" boolean DEFAULT false NOT NULL,
	"airway" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"last_solids_at" timestamp with time zone,
	"last_clear_fluids_at" timestamp with time zone,
	"history" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"plan" text,
	"consent_noted" boolean DEFAULT false NOT NULL,
	"ready" boolean DEFAULT false NOT NULL,
	"note" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "case_checklist" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY NOT NULL,
	"case_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"happened_at" timestamp with time zone NOT NULL,
	"entered_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"author_id" uuid,
	"author_name" text NOT NULL,
	"device_id" varchar(128) NOT NULL,
	"uploaded_by_id" uuid,
	"status" "case_entry_status" DEFAULT 'final' NOT NULL,
	"struck_at" timestamp with time zone,
	"struck_by_id" uuid,
	"struck_by_name" text,
	"replaces" uuid,
	"addendum" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"pause" varchar(32) NOT NULL,
	"answers" jsonb DEFAULT '{}'::jsonb NOT NULL
);

CREATE TABLE "case_controlled_drugs" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY NOT NULL,
	"case_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"happened_at" timestamp with time zone NOT NULL,
	"entered_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"author_id" uuid,
	"author_name" text NOT NULL,
	"device_id" varchar(128) NOT NULL,
	"uploaded_by_id" uuid,
	"status" "case_entry_status" DEFAULT 'final' NOT NULL,
	"struck_at" timestamp with time zone,
	"struck_by_id" uuid,
	"struck_by_name" text,
	"replaces" uuid,
	"addendum" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"drug" text NOT NULL,
	"drug_key" varchar(64),
	"drawn_up" numeric,
	"wasted" numeric,
	"unit" varchar(32) NOT NULL,
	"witness_user_id" uuid,
	"witness_name" text
);

CREATE TABLE "case_doses" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY NOT NULL,
	"case_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"happened_at" timestamp with time zone NOT NULL,
	"entered_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"author_id" uuid,
	"author_name" text NOT NULL,
	"device_id" varchar(128) NOT NULL,
	"uploaded_by_id" uuid,
	"status" "case_entry_status" DEFAULT 'final' NOT NULL,
	"struck_at" timestamp with time zone,
	"struck_by_id" uuid,
	"struck_by_name" text,
	"replaces" uuid,
	"addendum" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"drug" text NOT NULL,
	"drug_key" varchar(64),
	"strength" text,
	"dose" numeric NOT NULL,
	"unit" varchar(32) NOT NULL,
	"route" varchar(64),
	"called_out_by" text,
	"read_back" boolean DEFAULT false NOT NULL,
	"with_epinephrine" boolean DEFAULT false NOT NULL,
	"volume_ml" numeric,
	"mg_per_ml" numeric
);

CREATE TABLE "case_events" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY NOT NULL,
	"case_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"happened_at" timestamp with time zone NOT NULL,
	"entered_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"author_id" uuid,
	"author_name" text NOT NULL,
	"device_id" varchar(128) NOT NULL,
	"uploaded_by_id" uuid,
	"status" "case_entry_status" DEFAULT 'final' NOT NULL,
	"struck_at" timestamp with time zone,
	"struck_by_id" uuid,
	"struck_by_name" text,
	"replaces" uuid,
	"addendum" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"kind" varchar(40) NOT NULL,
	"detail" text
);

CREATE TABLE "case_fluids" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY NOT NULL,
	"case_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"happened_at" timestamp with time zone NOT NULL,
	"entered_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"author_id" uuid,
	"author_name" text NOT NULL,
	"device_id" varchar(128) NOT NULL,
	"uploaded_by_id" uuid,
	"status" "case_entry_status" DEFAULT 'final' NOT NULL,
	"struck_at" timestamp with time zone,
	"struck_by_id" uuid,
	"struck_by_name" text,
	"replaces" uuid,
	"addendum" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"kind" varchar(32) NOT NULL,
	"label" text,
	"volume_ml" numeric NOT NULL
);

CREATE TABLE "case_readings" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY NOT NULL,
	"case_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"happened_at" timestamp with time zone NOT NULL,
	"entered_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"author_id" uuid,
	"author_name" text NOT NULL,
	"device_id" varchar(128) NOT NULL,
	"uploaded_by_id" uuid,
	"status" "case_entry_status" DEFAULT 'final' NOT NULL,
	"struck_at" timestamp with time zone,
	"struck_by_id" uuid,
	"struck_by_name" text,
	"replaces" uuid,
	"addendum" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"pulse" numeric,
	"systolic" numeric,
	"diastolic" numeric,
	"spo2" numeric,
	"etco2" numeric,
	"respiration" numeric,
	"temperature" numeric,
	"responds_to_voice" varchar(8)
);

CREATE TABLE "case_staff" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY NOT NULL,
	"case_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"user_id" uuid,
	"name" text NOT NULL,
	"role" varchar(32) NOT NULL,
	"provider_type" varchar(32),
	"from_at" timestamp with time zone NOT NULL,
	"until_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"author_id" uuid,
	"author_name" text NOT NULL,
	"device_id" varchar(128) NOT NULL,
	"uploaded_by_id" uuid,
	"status" "case_entry_status" DEFAULT 'final' NOT NULL,
	"struck_at" timestamp with time zone,
	"struck_by_id" uuid,
	"struck_by_name" text,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "case_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" varchar(64) NOT NULL,
	"name" text NOT NULL,
	"technique" text,
	"steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"drug_buttons" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"reminders" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"updated_by_id" uuid,
	"updated_by_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "case_templates_key_unique" UNIQUE("key")
);

CREATE TABLE "drug_list" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" varchar(64) NOT NULL,
	"name" text NOT NULL,
	"strengths" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"unit" varchar(32) NOT NULL,
	"route" varchar(64) NOT NULL,
	"drug_class" varchar(64),
	"controlled" boolean DEFAULT false NOT NULL,
	"antibiotic" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"updated_by_id" uuid,
	"updated_by_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "drug_list_key_unique" UNIQUE("key")
);

CREATE TABLE "la_limit_tables" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"table_id" varchar(32),
	"own_rows" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"picked_by_id" uuid,
	"picked_by_name" text,
	"picked_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "org_feature_flags" (
	"key" varchar(64) PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"changed_by_id" uuid,
	"changed_by_name" text,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "patient_clearances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"kind" varchar(32) NOT NULL,
	"cleared" boolean NOT NULL,
	"marked_by_id" uuid,
	"marked_by_name" text,
	"marked_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "surgical_cases" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY NOT NULL,
	"patient_id" uuid NOT NULL,
	"encounter_id" uuid,
	"mission_id" uuid,
	"hospital" varchar(255),
	"operation" text NOT NULL,
	"staffing_mode" "case_staffing_mode",
	"technique" text DEFAULT '' NOT NULL,
	"template_key" varchar(64) DEFAULT '' NOT NULL,
	"monitors" jsonb,
	"skipped_steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"no_separate_watcher" boolean DEFAULT false NOT NULL,
	"status" "surgical_case_status" DEFAULT 'running' NOT NULL,
	"charting_user_id" uuid,
	"charting_user_name" text,
	"charting_device_id" varchar(128),
	"charting_since" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"created_by_id" uuid,
	"created_by_name" text NOT NULL,
	"device_id" varchar(128) NOT NULL,
	"signed_at" timestamp with time zone,
	"signed_by_id" uuid,
	"signed_by_name" text,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"planned_on" date,
	"room" varchar(64),
	"list_position" integer,
	"planned_minutes" integer,
	"standby" boolean DEFAULT false NOT NULL,
	"confirmed_at" timestamp with time zone,
	"confirmed_by_id" uuid,
	"confirmed_by_name" text,
	"cancelled_at" timestamp with time zone,
	"cancelled_by_id" uuid,
	"cancelled_by_name" text,
	"cancel_reason" text,
	"plan_changed_at" timestamp with time zone,
	"plan_changed_by_name" text,
	"started_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"kind" varchar(16) DEFAULT 'operation' NOT NULL,
	"short_kind" varchar(32)
);

CREATE TABLE "anesthesia_list_changes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"list" varchar(16) NOT NULL,
	"row_key" varchar(64) NOT NULL,
	"change" varchar(16) NOT NULL,
	"before" jsonb,
	"after" jsonb,
	"by_id" uuid,
	"by_name" text,
	"by_as" varchar(16) NOT NULL,
	"mission_id" uuid,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "anesthesia_request_events" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"what" varchar(16) NOT NULL,
	"by_id" uuid,
	"by_name" text,
	"to_id" uuid,
	"to_name" text,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "anesthesia_requests" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"mission_id" uuid,
	"scope_key" varchar(40) NOT NULL,
	"reason" varchar(32) NOT NULL,
	"reason_other" varchar(80),
	"urgency" varchar(8) NOT NULL,
	"wanted_on" date,
	"asked_by_id" uuid,
	"asked_by_name" text NOT NULL,
	"asked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"held_by_id" uuid,
	"held_by_name" text,
	"held_since" timestamp with time zone,
	"told_again_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"closed_by_id" uuid,
	"closed_by_name" text,
	"close_reason" varchar(16),
	"case_id" uuid,
	"recipient_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "case_handoffs" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY NOT NULL,
	"case_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"happened_at" timestamp with time zone NOT NULL,
	"entered_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"author_id" uuid,
	"author_name" text NOT NULL,
	"device_id" varchar(128) NOT NULL,
	"uploaded_by_id" uuid,
	"status" "case_entry_status" DEFAULT 'final' NOT NULL,
	"struck_at" timestamp with time zone,
	"struck_by_id" uuid,
	"struck_by_name" text,
	"replaces" uuid,
	"addendum" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"went_to" varchar(64) NOT NULL,
	"went_to_label" varchar(80) NOT NULL,
	"went_to_note" text,
	"receiver_user_id" uuid,
	"receiver_name" text,
	"receiver_role" varchar(64)
);

CREATE TABLE "case_infusion_steps" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY NOT NULL,
	"case_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"happened_at" timestamp with time zone NOT NULL,
	"entered_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"author_id" uuid,
	"author_name" text NOT NULL,
	"device_id" varchar(128) NOT NULL,
	"uploaded_by_id" uuid,
	"status" "case_entry_status" DEFAULT 'final' NOT NULL,
	"struck_at" timestamp with time zone,
	"struck_by_id" uuid,
	"struck_by_name" text,
	"replaces" uuid,
	"addendum" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"infusion_id" uuid NOT NULL,
	"step" varchar(8) NOT NULL,
	"drug" text NOT NULL,
	"drug_key" varchar(64),
	"strength" text,
	"route" varchar(64),
	"rate" numeric,
	"rate_unit" varchar(32),
	"total" numeric,
	"total_unit" varchar(32),
	"total_source" varchar(8)
);

CREATE TABLE "mission_anesthesia_settings" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mission_id" uuid,
	"scope_key" varchar(40) NOT NULL,
	"drip_figure" boolean DEFAULT false NOT NULL,
	"list_last_round" boolean DEFAULT true NOT NULL,
	"recovery_round_minutes" integer DEFAULT 15 NOT NULL,
	"destinations" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sheet_keepers" varchar(16) DEFAULT 'lead' NOT NULL,
	"updated_by_id" uuid,
	"updated_by_name" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mission_anesthesia_settings_scope_space" UNIQUE NULLS NOT DISTINCT("scope_key","demo_space")
);

CREATE TABLE "mission_drug_sheet_changes" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"row_id" uuid NOT NULL,
	"mission_id" uuid,
	"part" varchar(8) NOT NULL,
	"before" jsonb,
	"after" jsonb,
	"by_id" uuid,
	"by_name" text,
	"typed_at" timestamp with time zone,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"via" varchar(8) NOT NULL,
	"kept" boolean DEFAULT true NOT NULL
);

CREATE TABLE "mission_drug_sheet_rows" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mission_id" uuid,
	"scope_key" varchar(40) NOT NULL,
	"drug_key" varchar(64),
	"name" varchar(255) NOT NULL,
	"strength" text,
	"amount_unit" varchar(16),
	"on_site" varchar(16) DEFAULT 'not_known' NOT NULL,
	"amount" numeric(9, 2),
	"amount_note" varchar(40),
	"on_site_by_name" text,
	"on_site_at" timestamp with time zone,
	"needed" boolean DEFAULT false NOT NULL,
	"needed_amount" numeric(9, 2),
	"needed_note" varchar(40),
	"needed_by_name" text,
	"needed_at" timestamp with time zone,
	"note" varchar(200),
	"source" varchar(16) DEFAULT 'team' NOT NULL,
	"reported_by_name" text,
	"updated_by_id" uuid,
	"updated_by_name" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mission_drug_sheet_rows_drug_space" UNIQUE NULLS NOT DISTINCT("scope_key","name","strength","demo_space")
);

CREATE TABLE "mission_drug_report_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"report_id" uuid NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip_hash" text,
	"what" varchar(16) NOT NULL,
	"earlier" jsonb
);

CREATE TABLE "mission_drug_reports" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mission_id" uuid,
	"scope_key" varchar(40) NOT NULL,
	"link_hash" text NOT NULL,
	"code_hash" text NOT NULL,
	"code_salt" text NOT NULL,
	"for_name" varchar(120) NOT NULL,
	"for_role" varchar(80),
	"made_by_id" uuid,
	"made_by_name" text,
	"made_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"consecutive_failures" integer DEFAULT 0 NOT NULL,
	"lifetime_failures" integer DEFAULT 0 NOT NULL,
	"retry_after" timestamp with time zone,
	"lines" jsonb,
	"sender_name" varchar(120),
	"sender_role" varchar(80),
	"sent_at" timestamp with time zone,
	"send_count" integer DEFAULT 0 NOT NULL,
	"taken" jsonb,
	"state" varchar(16) DEFAULT 'open' NOT NULL,
	"reviewed_by_id" uuid,
	"reviewed_by_name" text,
	"reviewed_at" timestamp with time zone,
	CONSTRAINT "mission_drug_reports_link" UNIQUE("link_hash")
);

CREATE TABLE "case_assignments" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"case_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"mission_id" uuid,
	"scope_key" varchar(40) NOT NULL,
	"user_id" uuid,
	"name" text NOT NULL,
	"local_staff_id" uuid,
	"role" varchar(32) NOT NULL,
	"state" varchar(8) DEFAULT 'on' NOT NULL,
	"via" varchar(16) DEFAULT 'planner' NOT NULL,
	"added_by_id" uuid,
	"added_by_name" text,
	"published_at" timestamp with time zone,
	"removed_at" timestamp with time zone,
	"removed_by_id" uuid,
	"removed_by_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "case_calls" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"case_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"mission_id" uuid,
	"scope_key" varchar(40) NOT NULL,
	"gap" varchar(16) NOT NULL,
	"sent_by_id" uuid,
	"sent_by_name" text,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	"recipient_count" integer DEFAULT 0 NOT NULL,
	"closed_at" timestamp with time zone,
	"closed_by_id" uuid,
	"closed_by_name" text,
	"close_reason" varchar(16)
);

CREATE TABLE "case_list_drafts" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mission_id" uuid,
	"scope_key" varchar(40) NOT NULL,
	"day" date NOT NULL,
	"data" jsonb NOT NULL,
	"edited_by_id" uuid,
	"edited_by_name" text,
	"edited_at" timestamp with time zone DEFAULT now() NOT NULL,
	"edited_on" varchar(8) DEFAULT 'web' NOT NULL,
	"reminded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "case_list_drafts_scope_day_space" UNIQUE NULLS NOT DISTINCT("scope_key","day","demo_space")
);

CREATE TABLE "case_list_publications" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mission_id" uuid,
	"scope_key" varchar(40) NOT NULL,
	"day" date NOT NULL,
	"published_by_id" uuid,
	"published_by_name" text,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL,
	"summary" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"sent_to_chat" boolean DEFAULT false NOT NULL
);

CREATE TABLE "case_room_teams" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mission_id" uuid,
	"scope_key" varchar(40) NOT NULL,
	"day" date NOT NULL,
	"room" varchar(64) NOT NULL,
	"role" varchar(16) NOT NULL,
	"user_id" uuid,
	"local_staff_id" uuid,
	"name" text NOT NULL,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_by_id" uuid,
	"published_by_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "case_room_teams_slot_space" UNIQUE NULLS NOT DISTINCT("scope_key","day","room","role","demo_space")
);

CREATE TABLE "mission_case_settings" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mission_id" uuid,
	"scope_key" varchar(40) NOT NULL,
	"style" varchar(16) DEFAULT 'pick_own' NOT NULL,
	"itinerary" varchar(16) DEFAULT 'on_ground' NOT NULL,
	"day_arranged_by" varchar(8) DEFAULT 'on_case' NOT NULL,
	"anesthesia_source" varchar(16) DEFAULT 'visiting' NOT NULL,
	"time_zone" varchar(64),
	"rooms" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"reminder_time" varchar(5) DEFAULT '17:00' NOT NULL,
	"reminder_push" boolean DEFAULT true NOT NULL,
	"day_start" varchar(5) DEFAULT '08:00' NOT NULL,
	"day_end" varchar(5) DEFAULT '16:00' NOT NULL,
	"assistant_rules" jsonb DEFAULT '{"complexEarly":{"on":true,"weight":3},"keepStandby":{"on":true,"weight":3},"day1OlderFirst":{"on":true,"weight":3},"youngestFirst":{"on":true,"weight":3},"balanceSurgeons":{"on":true,"weight":3}}'::jsonb NOT NULL,
	"people_mode" varchar(16) DEFAULT 'room_teams' NOT NULL,
	"packing" varchar(8) DEFAULT 'spread' NOT NULL,
	"fill_target_percent" integer DEFAULT 80 NOT NULL,
	"use_clearing_plan" boolean DEFAULT true NOT NULL,
	"specialty_minutes" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"no_list_reminded_on" date,
	"pre_arrival_reminded_at" timestamp with time zone,
	"updated_by_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mission_case_settings_scope_space" UNIQUE NULLS NOT DISTINCT("scope_key","demo_space")
);

CREATE TABLE "mission_local_staff" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mission_id" uuid,
	"scope_key" varchar(40) NOT NULL,
	"name" text NOT NULL,
	"role" varchar(64),
	"active" boolean DEFAULT true NOT NULL,
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "mission_roles" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mission_id" uuid,
	"scope_key" varchar(40) NOT NULL,
	"user_id" uuid NOT NULL,
	"role" varchar(16) NOT NULL,
	"added_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mission_roles_scope_user_role_space" UNIQUE NULLS NOT DISTINCT("scope_key","user_id","role","demo_space")
);

CREATE TABLE "team_members" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" varchar(16) DEFAULT 'mission' NOT NULL,
	"mission_id" uuid,
	"user_id" uuid NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	"left_at" timestamp with time zone,
	"added_by_id" uuid,
	"added_by_name" text,
	"left_by_id" uuid,
	"how" varchar(16) DEFAULT 'admin' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "team_members_parent" CHECK ("team_members"."kind" <> 'mission' OR "team_members"."mission_id" IS NOT NULL)
);

CREATE TABLE "patient_specialties" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"specialty_id" uuid NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"demo_space" uuid
);

CREATE TABLE "specialties" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"field_id" uuid NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"on_patients" boolean DEFAULT true NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"retired_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "specialties_key_unique" UNIQUE("key")
);

CREATE TABLE "specialty_fields" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"beta" boolean DEFAULT false NOT NULL,
	"in_use" boolean DEFAULT false NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "specialty_fields_key_unique" UNIQUE("key")
);

CREATE TABLE "user_specialties" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"specialty_id" uuid NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"demo_space" uuid
);

CREATE TABLE "provider_kinds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" varchar(64) NOT NULL,
	"name" varchar(120) NOT NULL,
	"field_id" uuid,
	"audience" varchar(16) DEFAULT 'both' NOT NULL,
	"who_group" varchar(32),
	"sort" integer DEFAULT 0 NOT NULL,
	"retired_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "provider_kinds_key_unique" UNIQUE("key"),
	CONSTRAINT "provider_kinds_audience_known" CHECK ("provider_kinds"."audience" IN ('clinician', 'triage', 'both'))
);

CREATE TABLE "portal_code_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"chat_id" varchar(255) NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "portal_message_meta" (
	"message_id" uuid PRIMARY KEY NOT NULL,
	"via" varchar(16) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "portal_mission_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mission_id" uuid NOT NULL,
	"mode" varchar(16) DEFAULT 'telegram' NOT NULL,
	"idle_minutes" integer,
	"max_hours" integer,
	"notice_choice" varchar(16),
	"notice_based_on" varchar(16),
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "portal_notice_texts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"scope_key" varchar(40) NOT NULL,
	"language" varchar(16) NOT NULL,
	"text" text NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "portal_notices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"chat_id" varchar(255) NOT NULL,
	"kind" varchar(16) NOT NULL,
	"status" varchar(16) DEFAULT 'pending' NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"first_event_at" timestamp with time zone DEFAULT now() NOT NULL,
	"event_count" integer DEFAULT 1 NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"sent_at" timestamp with time zone,
	"telegram_message_id" bigint,
	"error_code" varchar(32),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "portal_pairings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" char(6) NOT NULL,
	"browser_secret_hash" text NOT NULL,
	"device_label" varchar(80) NOT NULL,
	"status" varchar(16) DEFAULT 'pending' NOT NULL,
	"chat_id" varchar(255),
	"patient_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);

CREATE TABLE "portal_patient_state" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"channel_choice" varchar(16),
	"choice_at" timestamp with time zone,
	"choice_via" varchar(8),
	"read_through" timestamp with time zone,
	"last_opened_at" timestamp with time zone,
	"last_doorbell_at" timestamp with time zone,
	"doorbell_state" varchar(8) DEFAULT 'ok' NOT NULL,
	"portal_reply_at" timestamp with time zone
);

CREATE TABLE "portal_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" text NOT NULL,
	"patient_id" uuid NOT NULL,
	"chat_id" varchar(255) NOT NULL,
	"device_label" varchar(80) NOT NULL,
	"language" varchar(16),
	"idle_minutes" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_visible_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"end_reason" varchar(32),
	CONSTRAINT "portal_sessions_token_hash_unique" UNIQUE("token_hash")
);

CREATE TABLE "portal_settings" (
	"id" varchar(8) PRIMARY KEY DEFAULT 'org' NOT NULL,
	"default_mode" varchar(16) DEFAULT 'telegram' NOT NULL,
	"idle_minutes" integer DEFAULT 30 NOT NULL,
	"max_hours" integer DEFAULT 12 NOT NULL,
	"notice_choice" varchar(16) DEFAULT 'plain' NOT NULL,
	"notice_based_on" varchar(16),
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "portal_settings_one_row" CHECK ("portal_settings"."id" = 'org')
);

CREATE TABLE "portal_signin_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" text NOT NULL,
	"patient_id" uuid NOT NULL,
	"chat_id" varchar(255) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "portal_signin_links_token_hash_unique" UNIQUE("token_hash")
);

CREATE TABLE "chart_changes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor" varchar(16) NOT NULL,
	"actor_user_id" uuid,
	"actor_name" text,
	"via" varchar(16) NOT NULL,
	"target" varchar(16) NOT NULL,
	"target_id" uuid,
	"item_kind" varchar(32),
	"action" varchar(16) NOT NULL,
	"changes" jsonb DEFAULT '[]'::jsonb NOT NULL
);

CREATE TABLE "test_accounts" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"label" varchar(24) NOT NULL,
	"expires_at" timestamp with time zone,
	"created_by" uuid,
	"created_by_key" uuid,
	"created_by_name" text,
	"created_by_key_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone
);

ALTER TABLE "security_questions" ADD CONSTRAINT "security_questions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "user_follow_up_emails" ADD CONSTRAINT "user_follow_up_emails_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "user_follow_up_emails" ADD CONSTRAINT "user_follow_up_emails_sent_by_admin_id_users_id_fk" FOREIGN KEY ("sent_by_admin_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "users" ADD CONSTRAINT "users_provider_kind_id_provider_kinds_id_fk" FOREIGN KEY ("provider_kind_id") REFERENCES "public"."provider_kinds"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "admins" ADD CONSTRAINT "admins_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "admin_notifications" ADD CONSTRAINT "admin_notifications_sender_id_users_id_fk" FOREIGN KEY ("sender_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "patient_media" ADD CONSTRAINT "patient_media_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "patient_media" ADD CONSTRAINT "patient_media_video_call_session_id_video_call_sessions_id_fk" FOREIGN KEY ("video_call_session_id") REFERENCES "public"."video_call_sessions"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "patient_media" ADD CONSTRAINT "patient_media_case_id_surgical_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."surgical_cases"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "patients" ADD CONSTRAINT "patients_coordinator_id_users_id_fk" FOREIGN KEY ("coordinator_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "patients" ADD CONSTRAINT "patients_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "patients" ADD CONSTRAINT "patients_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "rx_order_access" ADD CONSTRAINT "rx_order_access_rx_order_id_rx_orders_id_fk" FOREIGN KEY ("rx_order_id") REFERENCES "public"."rx_orders"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "rx_order_access_attempts" ADD CONSTRAINT "rx_order_access_attempts_rx_order_id_rx_orders_id_fk" FOREIGN KEY ("rx_order_id") REFERENCES "public"."rx_orders"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "rx_orders" ADD CONSTRAINT "rx_orders_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "rx_orders" ADD CONSTRAINT "rx_orders_encounter_id_patient_encounters_id_fk" FOREIGN KEY ("encounter_id") REFERENCES "public"."patient_encounters"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "note_edits" ADD CONSTRAINT "note_edits_note_id_notes_id_fk" FOREIGN KEY ("note_id") REFERENCES "public"."notes"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "note_edits" ADD CONSTRAINT "note_edits_editor_id_users_id_fk" FOREIGN KEY ("editor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "notes" ADD CONSTRAINT "notes_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "notes" ADD CONSTRAINT "notes_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "notes" ADD CONSTRAINT "notes_attending_physician_id_users_id_fk" FOREIGN KEY ("attending_physician_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "notes" ADD CONSTRAINT "notes_encounter_id_patient_encounters_id_fk" FOREIGN KEY ("encounter_id") REFERENCES "public"."patient_encounters"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "med_orders" ADD CONSTRAINT "med_orders_dr_id_users_id_fk" FOREIGN KEY ("dr_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "med_orders" ADD CONSTRAINT "med_orders_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "user_settings" ADD CONSTRAINT "user_settings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "push_devices" ADD CONSTRAINT "push_devices_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "notification_recipients" ADD CONSTRAINT "notification_recipients_notification_id_notifications_id_fk" FOREIGN KEY ("notification_id") REFERENCES "public"."notifications"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "notification_recipients" ADD CONSTRAINT "notification_recipients_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "user_notifications" ADD CONSTRAINT "user_notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "user_notifications" ADD CONSTRAINT "user_notifications_notification_id_notifications_id_fk" FOREIGN KEY ("notification_id") REFERENCES "public"."notifications"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "patient_follow_ups" ADD CONSTRAINT "patient_follow_ups_telegram_thread_id_telegram_threads_id_fk" FOREIGN KEY ("telegram_thread_id") REFERENCES "public"."telegram_threads"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "telegram_thread_participants" ADD CONSTRAINT "telegram_thread_participants_thread_id_telegram_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."telegram_threads"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "telegram_thread_participants" ADD CONSTRAINT "telegram_thread_participants_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "telegram_threads" ADD CONSTRAINT "telegram_threads_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "internal_message_thread_participants" ADD CONSTRAINT "internal_message_thread_participants_thread_id_internal_message_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."internal_message_threads"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "internal_message_thread_participants" ADD CONSTRAINT "internal_message_thread_participants_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "internal_message_threads" ADD CONSTRAINT "internal_message_threads_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "internal_messages" ADD CONSTRAINT "internal_messages_thread_id_internal_message_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."internal_message_threads"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "internal_messages" ADD CONSTRAINT "internal_messages_sender_id_users_id_fk" FOREIGN KEY ("sender_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "telegram_messages" ADD CONSTRAINT "telegram_messages_thread_id_telegram_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."telegram_threads"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "patient_intakes" ADD CONSTRAINT "patient_intakes_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "telegram_intake_tokens" ADD CONSTRAINT "telegram_intake_tokens_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "user_profile_logs" ADD CONSTRAINT "user_profile_logs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "user_profile_logs" ADD CONSTRAINT "user_profile_logs_changed_by_users_id_fk" FOREIGN KEY ("changed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "user_messages" ADD CONSTRAINT "user_messages_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "user_profile_update_requests" ADD CONSTRAINT "user_profile_update_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "user_profile_update_requests" ADD CONSTRAINT "user_profile_update_requests_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "passkey_credentials" ADD CONSTRAINT "passkey_credentials_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "totp_credentials" ADD CONSTRAINT "totp_credentials_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "two_factor_recovery_codes" ADD CONSTRAINT "two_factor_recovery_codes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "two_factor_recovery_codes" ADD CONSTRAINT "two_factor_recovery_codes_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "two_factor_reset_requests" ADD CONSTRAINT "two_factor_reset_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "two_factor_reset_requests" ADD CONSTRAINT "two_factor_reset_requests_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "two_factor_reset_requests" ADD CONSTRAINT "two_factor_reset_requests_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "two_factor_reset_requests" ADD CONSTRAINT "two_factor_reset_requests_declined_by_users_id_fk" FOREIGN KEY ("declined_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "staff_sessions" ADD CONSTRAINT "staff_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "missions" ADD CONSTRAINT "missions_group_chat_thread_id_internal_message_threads_id_fk" FOREIGN KEY ("group_chat_thread_id") REFERENCES "public"."internal_message_threads"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "missions" ADD CONSTRAINT "missions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "mission_attachments" ADD CONSTRAINT "mission_attachments_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "mission_attachments" ADD CONSTRAINT "mission_attachments_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "mission_requests" ADD CONSTRAINT "mission_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "mission_requests" ADD CONSTRAINT "mission_requests_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "mission_requests" ADD CONSTRAINT "mission_requests_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "care_team_conflicts" ADD CONSTRAINT "care_team_conflicts_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "care_team_conflicts" ADD CONSTRAINT "care_team_conflicts_resolved_by_users_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "patient_care_team" ADD CONSTRAINT "patient_care_team_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "patient_care_team" ADD CONSTRAINT "patient_care_team_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "patient_care_team" ADD CONSTRAINT "patient_care_team_assigned_by_users_id_fk" FOREIGN KEY ("assigned_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "patient_drafts" ADD CONSTRAINT "patient_drafts_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "patient_drafts" ADD CONSTRAINT "patient_drafts_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "user_feedback" ADD CONSTRAINT "user_feedback_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "user_feedback" ADD CONSTRAINT "user_feedback_thread_id_internal_message_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."internal_message_threads"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "user_feedback" ADD CONSTRAINT "user_feedback_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "telegram_link_codes" ADD CONSTRAINT "telegram_link_codes_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "telegram_link_codes" ADD CONSTRAINT "telegram_link_codes_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "video_call_sessions" ADD CONSTRAINT "video_call_sessions_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "video_call_sessions" ADD CONSTRAINT "video_call_sessions_started_by_id_users_id_fk" FOREIGN KEY ("started_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "video_call_sessions" ADD CONSTRAINT "video_call_sessions_photo_consent_by_id_users_id_fk" FOREIGN KEY ("photo_consent_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "backup_restores" ADD CONSTRAINT "backup_restores_backup_id_backups_id_fk" FOREIGN KEY ("backup_id") REFERENCES "public"."backups"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "backup_restores" ADD CONSTRAINT "backup_restores_restored_by_users_id_fk" FOREIGN KEY ("restored_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "backups" ADD CONSTRAINT "backups_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "call_participants" ADD CONSTRAINT "call_participants_call_id_calls_id_fk" FOREIGN KEY ("call_id") REFERENCES "public"."calls"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "call_participants" ADD CONSTRAINT "call_participants_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "calls" ADD CONSTRAINT "calls_initiator_id_users_id_fk" FOREIGN KEY ("initiator_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "legal_document_versions" ADD CONSTRAINT "legal_document_versions_document_id_legal_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."legal_documents"("id") ON DELETE restrict ON UPDATE no action;
ALTER TABLE "legal_document_versions" ADD CONSTRAINT "legal_document_versions_published_by_users_id_fk" FOREIGN KEY ("published_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "legal_documents" ADD CONSTRAINT "legal_documents_translation_checked_by_users_id_fk" FOREIGN KEY ("translation_checked_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "legal_documents" ADD CONSTRAINT "legal_documents_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "organization_profile" ADD CONSTRAINT "organization_profile_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "patient_consents" ADD CONSTRAINT "patient_consents_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "patient_consents" ADD CONSTRAINT "patient_consents_version_id_legal_document_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."legal_document_versions"("id") ON DELETE restrict ON UPDATE no action;
ALTER TABLE "patient_consents" ADD CONSTRAINT "patient_consents_intake_token_id_telegram_intake_tokens_id_fk" FOREIGN KEY ("intake_token_id") REFERENCES "public"."telegram_intake_tokens"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "user_agreements" ADD CONSTRAINT "user_agreements_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "user_agreements" ADD CONSTRAINT "user_agreements_version_id_legal_document_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."legal_document_versions"("id") ON DELETE restrict ON UPDATE no action;
ALTER TABLE "notification_deliveries" ADD CONSTRAINT "notification_deliveries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "notification_deliveries" ADD CONSTRAINT "notification_deliveries_notification_id_notifications_id_fk" FOREIGN KEY ("notification_id") REFERENCES "public"."notifications"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "patient_message_notices" ADD CONSTRAINT "patient_message_notices_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "staff_bot_link_tokens" ADD CONSTRAINT "staff_bot_link_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "staff_bot_links" ADD CONSTRAINT "staff_bot_links_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "staff_bot_settings" ADD CONSTRAINT "staff_bot_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "staff_confirmations" ADD CONSTRAINT "staff_confirmations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "org_modules" ADD CONSTRAINT "org_modules_changed_by_id_users_id_fk" FOREIGN KEY ("changed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "medgemma_settings" ADD CONSTRAINT "medgemma_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "medgemma_suggestions" ADD CONSTRAINT "medgemma_suggestions_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "medgemma_suggestions" ADD CONSTRAINT "medgemma_suggestions_outcome_by_users_id_fk" FOREIGN KEY ("outcome_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "push_gateway_settings" ADD CONSTRAINT "push_gateway_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "admin_setup_checklist" ADD CONSTRAINT "admin_setup_checklist_done_by_users_id_fk" FOREIGN KEY ("done_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "cli_assertions" ADD CONSTRAINT "cli_assertions_key_id_cli_keys_id_fk" FOREIGN KEY ("key_id") REFERENCES "public"."cli_keys"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "cli_keys" ADD CONSTRAINT "cli_keys_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "cli_keys" ADD CONSTRAINT "cli_keys_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "cli_keys" ADD CONSTRAINT "cli_keys_revoked_by_id_users_id_fk" FOREIGN KEY ("revoked_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "cli_tokens" ADD CONSTRAINT "cli_tokens_key_id_cli_keys_id_fk" FOREIGN KEY ("key_id") REFERENCES "public"."cli_keys"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "data_exchange_log" ADD CONSTRAINT "data_exchange_log_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "data_exchange_log" ADD CONSTRAINT "data_exchange_log_api_client_id_fhir_api_clients_id_fk" FOREIGN KEY ("api_client_id") REFERENCES "public"."fhir_api_clients"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "data_exchange_log" ADD CONSTRAINT "data_exchange_log_cli_key_id_cli_keys_id_fk" FOREIGN KEY ("cli_key_id") REFERENCES "public"."cli_keys"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "fhir_api_assertions" ADD CONSTRAINT "fhir_api_assertions_client_id_fhir_api_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."fhir_api_clients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "fhir_api_clients" ADD CONSTRAINT "fhir_api_clients_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "fhir_api_clients" ADD CONSTRAINT "fhir_api_clients_revoked_by_id_users_id_fk" FOREIGN KEY ("revoked_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "fhir_api_tokens" ADD CONSTRAINT "fhir_api_tokens_client_id_fhir_api_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."fhir_api_clients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "fhir_api_usage" ADD CONSTRAINT "fhir_api_usage_client_id_fhir_api_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."fhir_api_clients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "fhir_auto_send" ADD CONSTRAINT "fhir_auto_send_connection_id_fhir_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."fhir_connections"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "fhir_auto_send" ADD CONSTRAINT "fhir_auto_send_changed_by_id_users_id_fk" FOREIGN KEY ("changed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "fhir_connections" ADD CONSTRAINT "fhir_connections_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "fhir_jobs" ADD CONSTRAINT "fhir_jobs_api_client_id_fhir_api_clients_id_fk" FOREIGN KEY ("api_client_id") REFERENCES "public"."fhir_api_clients"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "fhir_jobs" ADD CONSTRAINT "fhir_jobs_cli_key_id_cli_keys_id_fk" FOREIGN KEY ("cli_key_id") REFERENCES "public"."cli_keys"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "fhir_jobs" ADD CONSTRAINT "fhir_jobs_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "fhir_outbox" ADD CONSTRAINT "fhir_outbox_connection_id_fhir_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."fhir_connections"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "fhir_outbox" ADD CONSTRAINT "fhir_outbox_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "imported_practitioners" ADD CONSTRAINT "imported_practitioners_linked_user_id_users_id_fk" FOREIGN KEY ("linked_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "chart_access_grants" ADD CONSTRAINT "chart_access_grants_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "chart_access_grants" ADD CONSTRAINT "chart_access_grants_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "chart_access_grants" ADD CONSTRAINT "chart_access_grants_revoked_by_users_id_fk" FOREIGN KEY ("revoked_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "patient_access" ADD CONSTRAINT "patient_access_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "patient_access" ADD CONSTRAINT "patient_access_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "sync_scope" ADD CONSTRAINT "sync_scope_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "patient_list_items" ADD CONSTRAINT "patient_list_items_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "patient_list_items" ADD CONSTRAINT "patient_list_items_recorded_by_id_users_id_fk" FOREIGN KEY ("recorded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "patient_encounters" ADD CONSTRAINT "patient_encounters_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "patient_encounters" ADD CONSTRAINT "patient_encounters_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "patient_encounters" ADD CONSTRAINT "patient_encounters_video_call_session_id_video_call_sessions_id_fk" FOREIGN KEY ("video_call_session_id") REFERENCES "public"."video_call_sessions"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "patient_encounters" ADD CONSTRAINT "patient_encounters_recorded_by_id_users_id_fk" FOREIGN KEY ("recorded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "patient_encounters" ADD CONSTRAINT "patient_encounters_removed_by_id_users_id_fk" FOREIGN KEY ("removed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "patient_observations" ADD CONSTRAINT "patient_observations_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "patient_observations" ADD CONSTRAINT "patient_observations_encounter_id_patient_encounters_id_fk" FOREIGN KEY ("encounter_id") REFERENCES "public"."patient_encounters"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "patient_observations" ADD CONSTRAINT "patient_observations_recorded_by_id_users_id_fk" FOREIGN KEY ("recorded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "patient_observations" ADD CONSTRAINT "patient_observations_removed_by_id_users_id_fk" FOREIGN KEY ("removed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "rx_order_items" ADD CONSTRAINT "rx_order_items_rx_order_id_rx_orders_id_fk" FOREIGN KEY ("rx_order_id") REFERENCES "public"."rx_orders"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "rx_order_items" ADD CONSTRAINT "rx_order_items_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "anesthesia_assessments" ADD CONSTRAINT "anesthesia_assessments_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "anesthesia_assessments" ADD CONSTRAINT "anesthesia_assessments_case_id_surgical_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."surgical_cases"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "anesthesia_assessments" ADD CONSTRAINT "anesthesia_assessments_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "anesthesia_assessments" ADD CONSTRAINT "anesthesia_assessments_uploaded_by_id_users_id_fk" FOREIGN KEY ("uploaded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "anesthesia_assessments" ADD CONSTRAINT "anesthesia_assessments_struck_by_id_users_id_fk" FOREIGN KEY ("struck_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_checklist" ADD CONSTRAINT "case_checklist_case_id_surgical_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."surgical_cases"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "case_checklist" ADD CONSTRAINT "case_checklist_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "case_checklist" ADD CONSTRAINT "case_checklist_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_checklist" ADD CONSTRAINT "case_checklist_uploaded_by_id_users_id_fk" FOREIGN KEY ("uploaded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_checklist" ADD CONSTRAINT "case_checklist_struck_by_id_users_id_fk" FOREIGN KEY ("struck_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_controlled_drugs" ADD CONSTRAINT "case_controlled_drugs_case_id_surgical_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."surgical_cases"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "case_controlled_drugs" ADD CONSTRAINT "case_controlled_drugs_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "case_controlled_drugs" ADD CONSTRAINT "case_controlled_drugs_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_controlled_drugs" ADD CONSTRAINT "case_controlled_drugs_uploaded_by_id_users_id_fk" FOREIGN KEY ("uploaded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_controlled_drugs" ADD CONSTRAINT "case_controlled_drugs_struck_by_id_users_id_fk" FOREIGN KEY ("struck_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_controlled_drugs" ADD CONSTRAINT "case_controlled_drugs_witness_user_id_users_id_fk" FOREIGN KEY ("witness_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_doses" ADD CONSTRAINT "case_doses_case_id_surgical_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."surgical_cases"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "case_doses" ADD CONSTRAINT "case_doses_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "case_doses" ADD CONSTRAINT "case_doses_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_doses" ADD CONSTRAINT "case_doses_uploaded_by_id_users_id_fk" FOREIGN KEY ("uploaded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_doses" ADD CONSTRAINT "case_doses_struck_by_id_users_id_fk" FOREIGN KEY ("struck_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_events" ADD CONSTRAINT "case_events_case_id_surgical_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."surgical_cases"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "case_events" ADD CONSTRAINT "case_events_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "case_events" ADD CONSTRAINT "case_events_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_events" ADD CONSTRAINT "case_events_uploaded_by_id_users_id_fk" FOREIGN KEY ("uploaded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_events" ADD CONSTRAINT "case_events_struck_by_id_users_id_fk" FOREIGN KEY ("struck_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_fluids" ADD CONSTRAINT "case_fluids_case_id_surgical_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."surgical_cases"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "case_fluids" ADD CONSTRAINT "case_fluids_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "case_fluids" ADD CONSTRAINT "case_fluids_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_fluids" ADD CONSTRAINT "case_fluids_uploaded_by_id_users_id_fk" FOREIGN KEY ("uploaded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_fluids" ADD CONSTRAINT "case_fluids_struck_by_id_users_id_fk" FOREIGN KEY ("struck_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_readings" ADD CONSTRAINT "case_readings_case_id_surgical_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."surgical_cases"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "case_readings" ADD CONSTRAINT "case_readings_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "case_readings" ADD CONSTRAINT "case_readings_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_readings" ADD CONSTRAINT "case_readings_uploaded_by_id_users_id_fk" FOREIGN KEY ("uploaded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_readings" ADD CONSTRAINT "case_readings_struck_by_id_users_id_fk" FOREIGN KEY ("struck_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_staff" ADD CONSTRAINT "case_staff_case_id_surgical_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."surgical_cases"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "case_staff" ADD CONSTRAINT "case_staff_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "case_staff" ADD CONSTRAINT "case_staff_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_staff" ADD CONSTRAINT "case_staff_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_staff" ADD CONSTRAINT "case_staff_uploaded_by_id_users_id_fk" FOREIGN KEY ("uploaded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_staff" ADD CONSTRAINT "case_staff_struck_by_id_users_id_fk" FOREIGN KEY ("struck_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_templates" ADD CONSTRAINT "case_templates_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "drug_list" ADD CONSTRAINT "drug_list_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "la_limit_tables" ADD CONSTRAINT "la_limit_tables_picked_by_id_users_id_fk" FOREIGN KEY ("picked_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "org_feature_flags" ADD CONSTRAINT "org_feature_flags_changed_by_id_users_id_fk" FOREIGN KEY ("changed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "patient_clearances" ADD CONSTRAINT "patient_clearances_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "patient_clearances" ADD CONSTRAINT "patient_clearances_marked_by_id_users_id_fk" FOREIGN KEY ("marked_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "surgical_cases" ADD CONSTRAINT "surgical_cases_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "surgical_cases" ADD CONSTRAINT "surgical_cases_encounter_id_patient_encounters_id_fk" FOREIGN KEY ("encounter_id") REFERENCES "public"."patient_encounters"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "surgical_cases" ADD CONSTRAINT "surgical_cases_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "surgical_cases" ADD CONSTRAINT "surgical_cases_charting_user_id_users_id_fk" FOREIGN KEY ("charting_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "surgical_cases" ADD CONSTRAINT "surgical_cases_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "surgical_cases" ADD CONSTRAINT "surgical_cases_signed_by_id_users_id_fk" FOREIGN KEY ("signed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "surgical_cases" ADD CONSTRAINT "surgical_cases_confirmed_by_id_users_id_fk" FOREIGN KEY ("confirmed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "surgical_cases" ADD CONSTRAINT "surgical_cases_cancelled_by_id_users_id_fk" FOREIGN KEY ("cancelled_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "anesthesia_list_changes" ADD CONSTRAINT "anesthesia_list_changes_by_id_users_id_fk" FOREIGN KEY ("by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "anesthesia_list_changes" ADD CONSTRAINT "anesthesia_list_changes_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "anesthesia_request_events" ADD CONSTRAINT "anesthesia_request_events_request_id_anesthesia_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."anesthesia_requests"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "anesthesia_request_events" ADD CONSTRAINT "anesthesia_request_events_by_id_users_id_fk" FOREIGN KEY ("by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "anesthesia_request_events" ADD CONSTRAINT "anesthesia_request_events_to_id_users_id_fk" FOREIGN KEY ("to_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "anesthesia_requests" ADD CONSTRAINT "anesthesia_requests_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "anesthesia_requests" ADD CONSTRAINT "anesthesia_requests_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "anesthesia_requests" ADD CONSTRAINT "anesthesia_requests_asked_by_id_users_id_fk" FOREIGN KEY ("asked_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "anesthesia_requests" ADD CONSTRAINT "anesthesia_requests_held_by_id_users_id_fk" FOREIGN KEY ("held_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "anesthesia_requests" ADD CONSTRAINT "anesthesia_requests_closed_by_id_users_id_fk" FOREIGN KEY ("closed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "anesthesia_requests" ADD CONSTRAINT "anesthesia_requests_case_id_surgical_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."surgical_cases"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_handoffs" ADD CONSTRAINT "case_handoffs_case_id_surgical_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."surgical_cases"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "case_handoffs" ADD CONSTRAINT "case_handoffs_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "case_handoffs" ADD CONSTRAINT "case_handoffs_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_handoffs" ADD CONSTRAINT "case_handoffs_uploaded_by_id_users_id_fk" FOREIGN KEY ("uploaded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_handoffs" ADD CONSTRAINT "case_handoffs_struck_by_id_users_id_fk" FOREIGN KEY ("struck_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_handoffs" ADD CONSTRAINT "case_handoffs_receiver_user_id_users_id_fk" FOREIGN KEY ("receiver_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_infusion_steps" ADD CONSTRAINT "case_infusion_steps_case_id_surgical_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."surgical_cases"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "case_infusion_steps" ADD CONSTRAINT "case_infusion_steps_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "case_infusion_steps" ADD CONSTRAINT "case_infusion_steps_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_infusion_steps" ADD CONSTRAINT "case_infusion_steps_uploaded_by_id_users_id_fk" FOREIGN KEY ("uploaded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_infusion_steps" ADD CONSTRAINT "case_infusion_steps_struck_by_id_users_id_fk" FOREIGN KEY ("struck_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "mission_anesthesia_settings" ADD CONSTRAINT "mission_anesthesia_settings_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "mission_anesthesia_settings" ADD CONSTRAINT "mission_anesthesia_settings_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "mission_drug_sheet_changes" ADD CONSTRAINT "mission_drug_sheet_changes_row_id_mission_drug_sheet_rows_id_fk" FOREIGN KEY ("row_id") REFERENCES "public"."mission_drug_sheet_rows"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "mission_drug_sheet_changes" ADD CONSTRAINT "mission_drug_sheet_changes_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "mission_drug_sheet_changes" ADD CONSTRAINT "mission_drug_sheet_changes_by_id_users_id_fk" FOREIGN KEY ("by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "mission_drug_sheet_rows" ADD CONSTRAINT "mission_drug_sheet_rows_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "mission_drug_sheet_rows" ADD CONSTRAINT "mission_drug_sheet_rows_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "mission_drug_report_attempts" ADD CONSTRAINT "mission_drug_report_attempts_report_id_mission_drug_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."mission_drug_reports"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "mission_drug_reports" ADD CONSTRAINT "mission_drug_reports_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "mission_drug_reports" ADD CONSTRAINT "mission_drug_reports_made_by_id_users_id_fk" FOREIGN KEY ("made_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "mission_drug_reports" ADD CONSTRAINT "mission_drug_reports_reviewed_by_id_users_id_fk" FOREIGN KEY ("reviewed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_assignments" ADD CONSTRAINT "case_assignments_case_id_surgical_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."surgical_cases"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "case_assignments" ADD CONSTRAINT "case_assignments_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "case_assignments" ADD CONSTRAINT "case_assignments_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_assignments" ADD CONSTRAINT "case_assignments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_assignments" ADD CONSTRAINT "case_assignments_local_staff_id_mission_local_staff_id_fk" FOREIGN KEY ("local_staff_id") REFERENCES "public"."mission_local_staff"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_assignments" ADD CONSTRAINT "case_assignments_added_by_id_users_id_fk" FOREIGN KEY ("added_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_assignments" ADD CONSTRAINT "case_assignments_removed_by_id_users_id_fk" FOREIGN KEY ("removed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_calls" ADD CONSTRAINT "case_calls_case_id_surgical_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."surgical_cases"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "case_calls" ADD CONSTRAINT "case_calls_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "case_calls" ADD CONSTRAINT "case_calls_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_calls" ADD CONSTRAINT "case_calls_sent_by_id_users_id_fk" FOREIGN KEY ("sent_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_calls" ADD CONSTRAINT "case_calls_closed_by_id_users_id_fk" FOREIGN KEY ("closed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_list_drafts" ADD CONSTRAINT "case_list_drafts_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "case_list_drafts" ADD CONSTRAINT "case_list_drafts_edited_by_id_users_id_fk" FOREIGN KEY ("edited_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_list_publications" ADD CONSTRAINT "case_list_publications_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "case_list_publications" ADD CONSTRAINT "case_list_publications_published_by_id_users_id_fk" FOREIGN KEY ("published_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_room_teams" ADD CONSTRAINT "case_room_teams_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "case_room_teams" ADD CONSTRAINT "case_room_teams_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_room_teams" ADD CONSTRAINT "case_room_teams_local_staff_id_mission_local_staff_id_fk" FOREIGN KEY ("local_staff_id") REFERENCES "public"."mission_local_staff"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "case_room_teams" ADD CONSTRAINT "case_room_teams_published_by_id_users_id_fk" FOREIGN KEY ("published_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "mission_case_settings" ADD CONSTRAINT "mission_case_settings_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "mission_case_settings" ADD CONSTRAINT "mission_case_settings_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "mission_local_staff" ADD CONSTRAINT "mission_local_staff_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "mission_local_staff" ADD CONSTRAINT "mission_local_staff_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "mission_roles" ADD CONSTRAINT "mission_roles_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "mission_roles" ADD CONSTRAINT "mission_roles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "mission_roles" ADD CONSTRAINT "mission_roles_added_by_id_users_id_fk" FOREIGN KEY ("added_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_added_by_id_users_id_fk" FOREIGN KEY ("added_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_left_by_id_users_id_fk" FOREIGN KEY ("left_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "patient_specialties" ADD CONSTRAINT "patient_specialties_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "patient_specialties" ADD CONSTRAINT "patient_specialties_specialty_id_specialties_id_fk" FOREIGN KEY ("specialty_id") REFERENCES "public"."specialties"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "specialties" ADD CONSTRAINT "specialties_field_id_specialty_fields_id_fk" FOREIGN KEY ("field_id") REFERENCES "public"."specialty_fields"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "user_specialties" ADD CONSTRAINT "user_specialties_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "user_specialties" ADD CONSTRAINT "user_specialties_specialty_id_specialties_id_fk" FOREIGN KEY ("specialty_id") REFERENCES "public"."specialties"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "portal_message_meta" ADD CONSTRAINT "portal_message_meta_message_id_telegram_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."telegram_messages"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "portal_mission_settings" ADD CONSTRAINT "portal_mission_settings_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "portal_mission_settings" ADD CONSTRAINT "portal_mission_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "portal_notice_texts" ADD CONSTRAINT "portal_notice_texts_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "portal_notices" ADD CONSTRAINT "portal_notices_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "portal_pairings" ADD CONSTRAINT "portal_pairings_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "portal_patient_state" ADD CONSTRAINT "portal_patient_state_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "portal_sessions" ADD CONSTRAINT "portal_sessions_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "portal_settings" ADD CONSTRAINT "portal_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "portal_signin_links" ADD CONSTRAINT "portal_signin_links_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "chart_changes" ADD CONSTRAINT "chart_changes_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "chart_changes" ADD CONSTRAINT "chart_changes_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "test_accounts" ADD CONSTRAINT "test_accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "test_accounts" ADD CONSTRAINT "test_accounts_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "test_accounts" ADD CONSTRAINT "test_accounts_created_by_key_cli_keys_id_fk" FOREIGN KEY ("created_by_key") REFERENCES "public"."cli_keys"("id") ON DELETE set null ON UPDATE no action;
CREATE INDEX "security_questions_user_id_idx" ON "security_questions" USING btree ("user_id");
CREATE INDEX "user_follow_up_emails_user_id_idx" ON "user_follow_up_emails" USING btree ("user_id");
CREATE INDEX "user_follow_up_emails_sent_by_admin_id_idx" ON "user_follow_up_emails" USING btree ("sent_by_admin_id");
CREATE INDEX "users_email_idx" ON "users" USING btree ("email");
CREATE INDEX "users_account_type_idx" ON "users" USING btree ("account_type");
CREATE INDEX "users_authorized_idx" ON "users" USING btree ("authorized");
CREATE INDEX "users_authorized_approval_date_idx" ON "users" USING btree ("authorized","approval_date");
CREATE INDEX "users_demo_visitor_id_idx" ON "users" USING btree ("demo_visitor_id");
CREATE INDEX "users_demo_space_idx" ON "users" USING btree ("demo_space") WHERE "users"."demo_space" is not null;
CREATE INDEX "admins_user_id_idx" ON "admins" USING btree ("user_id");
CREATE INDEX "admins_email_idx" ON "admins" USING btree ("email");
CREATE INDEX "admin_notifications_sender_id_idx" ON "admin_notifications" USING btree ("sender_id");
CREATE INDEX "admin_notifications_type_idx" ON "admin_notifications" USING btree ("type");
CREATE INDEX "admin_notifications_created_at_idx" ON "admin_notifications" USING btree ("created_at");
CREATE INDEX "admin_notifications_email_sent_idx" ON "admin_notifications" USING btree ("email_sent");
CREATE INDEX "patient_media_patient_id_idx" ON "patient_media" USING btree ("patient_id");
CREATE INDEX "patient_media_video_call_session_id_idx" ON "patient_media" USING btree ("video_call_session_id");
CREATE INDEX "patient_media_case_id_idx" ON "patient_media" USING btree ("case_id") WHERE "patient_media"."case_id" IS NOT NULL;
CREATE INDEX "patients_email_idx" ON "patients" USING btree ("email");
CREATE INDEX "patients_status_idx" ON "patients" USING btree ("status");
CREATE INDEX "patients_coordinator_id_idx" ON "patients" USING btree ("coordinator_id");
CREATE INDEX "patients_telegram_chat_id_idx" ON "patients" USING btree ("telegram_chat_id");
CREATE INDEX "patients_mission_id_idx" ON "patients" USING btree ("mission_id");
CREATE INDEX "patients_status_coordinator_idx" ON "patients" USING btree ("status","coordinator_id");
CREATE INDEX "patients_created_at_idx" ON "patients" USING btree ("created_at");
CREATE INDEX "patients_status_created_at_idx" ON "patients" USING btree ("status","created_at");
CREATE INDEX "patients_created_by_id_idx" ON "patients" USING btree ("created_by_id");
CREATE INDEX "patients_updated_at_idx" ON "patients" USING btree ("updated_at");
CREATE INDEX "patients_demo_space_idx" ON "patients" USING btree ("demo_space") WHERE "patients"."demo_space" is not null;
CREATE INDEX "rx_order_access_attempts_order_time_idx" ON "rx_order_access_attempts" USING btree ("rx_order_id","created_at");
CREATE INDEX "rx_order_access_attempts_ip_time_idx" ON "rx_order_access_attempts" USING btree ("ip_hash","created_at");
CREATE INDEX "rx_orders_patient_id_idx" ON "rx_orders" USING btree ("patient_id");
CREATE INDEX "rx_orders_rx_order_id_idx" ON "rx_orders" USING btree ("rx_order_id");
CREATE INDEX "rx_orders_updated_at_idx" ON "rx_orders" USING btree ("updated_at");
CREATE INDEX "note_edits_note_id_idx" ON "note_edits" USING btree ("note_id");
CREATE INDEX "note_edits_editor_id_idx" ON "note_edits" USING btree ("editor_id");
CREATE INDEX "note_edits_created_at_idx" ON "note_edits" USING btree ("created_at");
CREATE INDEX "notes_patient_id_idx" ON "notes" USING btree ("patient_id");
CREATE INDEX "notes_email_idx" ON "notes" USING btree ("email");
CREATE INDEX "notes_note_type_idx" ON "notes" USING btree ("note_type");
CREATE INDEX "notes_author_id_idx" ON "notes" USING btree ("author_id");
CREATE INDEX "notes_draft_idx" ON "notes" USING btree ("draft");
CREATE INDEX "notes_updated_at_idx" ON "notes" USING btree ("updated_at");
CREATE INDEX "med_orders_patient_id_idx" ON "med_orders" USING btree ("patient_id");
CREATE INDEX "med_orders_dr_id_idx" ON "med_orders" USING btree ("dr_id");
CREATE INDEX "med_orders_validated_idx" ON "med_orders" USING btree ("validated");
CREATE INDEX "med_orders_order_date_idx" ON "med_orders" USING btree ("order_date");
CREATE INDEX "med_orders_updated_at_idx" ON "med_orders" USING btree ("updated_at");
CREATE INDEX "user_settings_user_id_idx" ON "user_settings" USING btree ("user_id");
CREATE INDEX "push_devices_user_id_active_idx" ON "push_devices" USING btree ("user_id","is_active");
CREATE INDEX "push_devices_token_idx" ON "push_devices" USING btree ("token");
CREATE INDEX "push_devices_last_seen_idx" ON "push_devices" USING btree ("last_seen_at");
CREATE INDEX "notification_recipients_notification_id_idx" ON "notification_recipients" USING btree ("notification_id");
CREATE INDEX "notification_recipients_user_id_idx" ON "notification_recipients" USING btree ("user_id");
CREATE INDEX "notifications_source_id_idx" ON "notifications" USING btree ("source_id");
CREATE INDEX "notifications_patient_id_idx" ON "notifications" USING btree ("patient_id");
CREATE INDEX "notifications_type_idx" ON "notifications" USING btree ("type");
CREATE INDEX "notifications_created_at_idx" ON "notifications" USING btree ("created_at");
CREATE INDEX "user_notifications_user_id_idx" ON "user_notifications" USING btree ("user_id");
CREATE INDEX "user_notifications_notification_id_idx" ON "user_notifications" USING btree ("notification_id");
CREATE INDEX "user_notifications_read_idx" ON "user_notifications" USING btree ("read");
CREATE INDEX "user_notifications_dismissed_idx" ON "user_notifications" USING btree ("dismissed");
CREATE INDEX "user_notifications_user_read_idx" ON "user_notifications" USING btree ("user_id","read");
CREATE INDEX "patient_follow_ups_chat_id_idx" ON "patient_follow_ups" USING btree ("chat_id");
CREATE INDEX "patient_follow_ups_telegram_thread_id_idx" ON "patient_follow_ups" USING btree ("telegram_thread_id");
CREATE INDEX "patient_follow_ups_follow_up_sent_at_idx" ON "patient_follow_ups" USING btree ("follow_up_sent_at");
CREATE INDEX "telegram_thread_participants_thread_id_idx" ON "telegram_thread_participants" USING btree ("thread_id");
CREATE INDEX "telegram_thread_participants_user_id_idx" ON "telegram_thread_participants" USING btree ("user_id");
CREATE INDEX "telegram_thread_participants_thread_user_idx" ON "telegram_thread_participants" USING btree ("thread_id","user_id");
CREATE INDEX "telegram_threads_chat_id_idx" ON "telegram_threads" USING btree ("chat_id");
CREATE INDEX "telegram_threads_patient_id_idx" ON "telegram_threads" USING btree ("patient_id");
CREATE INDEX "telegram_threads_status_idx" ON "telegram_threads" USING btree ("status");
CREATE INDEX "telegram_threads_participants_idx" ON "telegram_threads" USING btree ("participants");
CREATE INDEX "internal_message_thread_participants_thread_id_idx" ON "internal_message_thread_participants" USING btree ("thread_id");
CREATE INDEX "internal_message_thread_participants_user_id_idx" ON "internal_message_thread_participants" USING btree ("user_id");
CREATE INDEX "internal_message_thread_participants_thread_user_idx" ON "internal_message_thread_participants" USING btree ("thread_id","user_id");
CREATE INDEX "internal_message_threads_participants_idx" ON "internal_message_threads" USING btree ("participants");
CREATE INDEX "internal_message_threads_status_idx" ON "internal_message_threads" USING btree ("status");
CREATE INDEX "internal_message_threads_last_activity_idx" ON "internal_message_threads" USING btree ("last_activity");
CREATE INDEX "internal_message_threads_created_by_idx" ON "internal_message_threads" USING btree ("created_by");
CREATE INDEX "internal_messages_thread_id_idx" ON "internal_messages" USING btree ("thread_id");
CREATE INDEX "internal_messages_sender_id_idx" ON "internal_messages" USING btree ("sender_id");
CREATE INDEX "internal_messages_timestamp_idx" ON "internal_messages" USING btree ("timestamp");
CREATE INDEX "internal_messages_thread_timestamp_idx" ON "internal_messages" USING btree ("thread_id","timestamp");
CREATE INDEX "telegram_messages_thread_id_idx" ON "telegram_messages" USING btree ("thread_id");
CREATE INDEX "telegram_messages_sender_id_idx" ON "telegram_messages" USING btree ("sender_id");
CREATE INDEX "telegram_messages_timestamp_idx" ON "telegram_messages" USING btree ("timestamp");
CREATE INDEX "telegram_messages_thread_timestamp_idx" ON "telegram_messages" USING btree ("thread_id","timestamp");
CREATE INDEX "patient_intakes_updated_by_idx" ON "patient_intakes" USING btree ("updated_by");
CREATE INDEX "patient_intakes_mode_idx" ON "patient_intakes" USING btree ("mode");
CREATE INDEX "telegram_intake_tokens_token_idx" ON "telegram_intake_tokens" USING btree ("token");
CREATE INDEX "telegram_intake_tokens_patient_id_idx" ON "telegram_intake_tokens" USING btree ("patient_id");
CREATE INDEX "telegram_intake_tokens_telegram_chat_id_idx" ON "telegram_intake_tokens" USING btree ("telegram_chat_id");
CREATE INDEX "telegram_intake_tokens_is_valid_idx" ON "telegram_intake_tokens" USING btree ("is_valid");
CREATE INDEX "telegram_intake_tokens_submitted_idx" ON "telegram_intake_tokens" USING btree ("submitted");
CREATE INDEX "telegram_intake_tokens_expires_at_idx" ON "telegram_intake_tokens" USING btree ("expires_at");
CREATE INDEX "user_profile_logs_user_id_idx" ON "user_profile_logs" USING btree ("user_id");
CREATE INDEX "user_profile_logs_changed_by_idx" ON "user_profile_logs" USING btree ("changed_by");
CREATE INDEX "user_profile_logs_changed_at_idx" ON "user_profile_logs" USING btree ("changed_at");
CREATE INDEX "user_profile_logs_is_admin_action_idx" ON "user_profile_logs" USING btree ("is_admin_action");
CREATE INDEX "user_profile_logs_user_changed_at_idx" ON "user_profile_logs" USING btree ("user_id","changed_at");
CREATE INDEX "user_messages_user_id_idx" ON "user_messages" USING btree ("user_id");
CREATE INDEX "user_messages_unread_count_idx" ON "user_messages" USING btree ("unread_count");
CREATE UNIQUE INDEX "code_concepts_system_code_unique" ON "code_concepts" USING btree ("system","code");
CREATE INDEX "code_concepts_display_search_idx" ON "code_concepts" USING gin (to_tsvector('simple', "display"));
CREATE INDEX "cpt_codes_code_idx" ON "cpt_codes" USING btree ("code");
CREATE INDEX "cpt_codes_description_idx" ON "cpt_codes" USING btree ("description");
CREATE INDEX "icd10_codes_code_idx" ON "icd10_codes" USING btree ("code");
CREATE INDEX "icd10_codes_description_idx" ON "icd10_codes" USING btree ("description");
CREATE INDEX "profile_update_requests_user_id_idx" ON "user_profile_update_requests" USING btree ("user_id");
CREATE INDEX "profile_update_requests_status_idx" ON "user_profile_update_requests" USING btree ("status");
CREATE INDEX "profile_update_requests_field_name_idx" ON "user_profile_update_requests" USING btree ("field_name");
CREATE INDEX "profile_update_requests_user_id_status_idx" ON "user_profile_update_requests" USING btree ("user_id","status");
CREATE INDEX "passkey_credentials_user_id_active_idx" ON "passkey_credentials" USING btree ("user_id","is_active");
CREATE INDEX "passkey_credentials_credential_id_idx" ON "passkey_credentials" USING btree ("credential_id");
CREATE INDEX "totp_credentials_user_id_active_idx" ON "totp_credentials" USING btree ("user_id","is_active");
CREATE INDEX "two_factor_recovery_codes_user_id_idx" ON "two_factor_recovery_codes" USING btree ("user_id");
CREATE INDEX "two_factor_reset_requests_user_id_idx" ON "two_factor_reset_requests" USING btree ("user_id");
CREATE INDEX "two_factor_reset_requests_status_idx" ON "two_factor_reset_requests" USING btree ("status");
CREATE INDEX "sign_in_limits_expires_at_idx" ON "sign_in_limits" USING btree ("expires_at");
CREATE INDEX "staff_sessions_open_user_id_idx" ON "staff_sessions" USING btree ("user_id") WHERE "staff_sessions"."ended_at" is null;
CREATE INDEX "oidc_access_tokens_expires_idx" ON "oidc_access_tokens" USING btree ("expires_at");
CREATE INDEX "oidc_access_tokens_grant_id_idx" ON "oidc_access_tokens" USING btree ("grant_id");
CREATE INDEX "oidc_auth_codes_expires_idx" ON "oidc_authorization_codes" USING btree ("expires_at");
CREATE INDEX "oidc_auth_codes_grant_id_idx" ON "oidc_authorization_codes" USING btree ("grant_id");
CREATE INDEX "oidc_backchannel_auth_requests_expires_idx" ON "oidc_backchannel_auth_requests" USING btree ("expires_at");
CREATE INDEX "oidc_client_credentials_expires_idx" ON "oidc_client_credentials" USING btree ("expires_at");
CREATE INDEX "oidc_device_codes_expires_idx" ON "oidc_device_codes" USING btree ("expires_at");
CREATE INDEX "oidc_device_codes_user_code_idx" ON "oidc_device_codes" USING btree ("user_code");
CREATE INDEX "oidc_device_codes_grant_id_idx" ON "oidc_device_codes" USING btree ("grant_id");
CREATE INDEX "oidc_grants_expires_idx" ON "oidc_grants" USING btree ("expires_at");
CREATE INDEX "oidc_interactions_expires_idx" ON "oidc_interactions" USING btree ("expires_at");
CREATE INDEX "oidc_pushed_auth_requests_expires_idx" ON "oidc_pushed_authorization_requests" USING btree ("expires_at");
CREATE INDEX "oidc_refresh_tokens_expires_idx" ON "oidc_refresh_tokens" USING btree ("expires_at");
CREATE INDEX "oidc_refresh_tokens_grant_id_idx" ON "oidc_refresh_tokens" USING btree ("grant_id");
CREATE INDEX "oidc_replay_detection_expires_idx" ON "oidc_replay_detection" USING btree ("expires_at");
CREATE INDEX "oidc_sessions_expires_idx" ON "oidc_sessions" USING btree ("expires_at");
CREATE INDEX "oidc_sessions_grant_id_idx" ON "oidc_sessions" USING btree ("grant_id");
CREATE INDEX "missions_status_idx" ON "missions" USING btree ("status");
CREATE INDEX "missions_active_intake_idx" ON "missions" USING btree ("is_active_intake");
CREATE INDEX "missions_created_at_idx" ON "missions" USING btree ("created_at");
CREATE INDEX "mission_attachments_mission_id_idx" ON "mission_attachments" USING btree ("mission_id");
CREATE INDEX "mission_attachments_uploaded_by_idx" ON "mission_attachments" USING btree ("uploaded_by");
CREATE INDEX "mission_attachments_upload_type_idx" ON "mission_attachments" USING btree ("upload_type");
CREATE INDEX "mission_requests_user_id_idx" ON "mission_requests" USING btree ("user_id");
CREATE INDEX "mission_requests_mission_id_idx" ON "mission_requests" USING btree ("mission_id");
CREATE INDEX "mission_requests_status_idx" ON "mission_requests" USING btree ("status");
CREATE INDEX "mission_requests_user_mission_status_idx" ON "mission_requests" USING btree ("user_id","mission_id","status");
CREATE INDEX "ctc_patient_id_idx" ON "care_team_conflicts" USING btree ("patient_id");
CREATE INDEX "ctc_status_idx" ON "care_team_conflicts" USING btree ("status");
CREATE INDEX "ctc_created_at_idx" ON "care_team_conflicts" USING btree ("created_at");
CREATE INDEX "pct_patient_id_idx" ON "patient_care_team" USING btree ("patient_id");
CREATE INDEX "pct_user_id_idx" ON "patient_care_team" USING btree ("user_id");
CREATE INDEX "pct_is_lead_idx" ON "patient_care_team" USING btree ("patient_id","is_lead");
CREATE INDEX "pct_removed_at_idx" ON "patient_care_team" USING btree ("removed_at");
CREATE UNIQUE INDEX "pct_patient_user_active_idx" ON "patient_care_team" USING btree ("patient_id","user_id") WHERE "patient_care_team"."removed_at" is null;
CREATE INDEX "patient_drafts_created_by_id_idx" ON "patient_drafts" USING btree ("created_by_id");
CREATE INDEX "patient_drafts_updated_at_idx" ON "patient_drafts" USING btree ("updated_at");
CREATE INDEX "uf_user_id_idx" ON "user_feedback" USING btree ("user_id");
CREATE INDEX "uf_status_idx" ON "user_feedback" USING btree ("status");
CREATE INDEX "uf_category_idx" ON "user_feedback" USING btree ("category");
CREATE INDEX "uf_created_at_idx" ON "user_feedback" USING btree ("created_at");
CREATE INDEX "pending_link_attempts_code_idx" ON "pending_link_attempts" USING btree ("code");
CREATE INDEX "pending_link_attempts_status_idx" ON "pending_link_attempts" USING btree ("status");
CREATE INDEX "pending_link_attempts_telegram_chat_id_idx" ON "pending_link_attempts" USING btree ("telegram_chat_id");
CREATE INDEX "telegram_link_codes_code_idx" ON "telegram_link_codes" USING btree ("code");
CREATE INDEX "telegram_link_codes_patient_id_idx" ON "telegram_link_codes" USING btree ("patient_id");
CREATE INDEX "telegram_link_codes_is_used_idx" ON "telegram_link_codes" USING btree ("is_used");
CREATE INDEX "telegram_link_codes_created_by_id_idx" ON "telegram_link_codes" USING btree ("created_by_id");
CREATE INDEX "video_call_sessions_invite_token_idx" ON "video_call_sessions" USING btree ("invite_token");
CREATE INDEX "video_call_sessions_patient_id_idx" ON "video_call_sessions" USING btree ("patient_id");
CREATE INDEX "video_call_sessions_room_name_idx" ON "video_call_sessions" USING btree ("room_name");
CREATE INDEX "video_call_sessions_status_idx" ON "video_call_sessions" USING btree ("status");
CREATE INDEX "video_call_sessions_started_by_id_idx" ON "video_call_sessions" USING btree ("started_by_id");
CREATE INDEX "br_backup_id_idx" ON "backup_restores" USING btree ("backup_id");
CREATE INDEX "br_restored_by_idx" ON "backup_restores" USING btree ("restored_by");
CREATE INDEX "br_status_idx" ON "backup_restores" USING btree ("status");
CREATE INDEX "bk_created_by_idx" ON "backups" USING btree ("created_by");
CREATE INDEX "bk_status_idx" ON "backups" USING btree ("status");
CREATE INDEX "bk_created_at_idx" ON "backups" USING btree ("created_at");
CREATE INDEX "call_participants_user_invited_idx" ON "call_participants" USING btree ("user_id","invited_at");
CREATE INDEX "call_participants_call_idx" ON "call_participants" USING btree ("call_id");
CREATE INDEX "calls_initiator_idx" ON "calls" USING btree ("initiator_id");
CREATE INDEX "calls_started_at_idx" ON "calls" USING btree ("started_at");
CREATE INDEX "calls_status_started_idx" ON "calls" USING btree ("status","started_at");
CREATE UNIQUE INDEX "legal_document_versions_document_version_idx" ON "legal_document_versions" USING btree ("document_id","version");
CREATE UNIQUE INDEX "legal_documents_kind_language_idx" ON "legal_documents" USING btree ("kind","language");
CREATE INDEX "patient_consents_patient_idx" ON "patient_consents" USING btree ("patient_id");
CREATE UNIQUE INDEX "user_agreements_user_version_idx" ON "user_agreements" USING btree ("user_id","version_id");
CREATE INDEX "user_agreements_user_idx" ON "user_agreements" USING btree ("user_id");
CREATE INDEX "notification_deliveries_queue_idx" ON "notification_deliveries" USING btree ("status","priority","next_attempt_at");
CREATE INDEX "notification_deliveries_user_idx" ON "notification_deliveries" USING btree ("user_id","created_at");
CREATE INDEX "notification_deliveries_collapse_idx" ON "notification_deliveries" USING btree ("collapse_key");
CREATE INDEX "notification_deliveries_created_idx" ON "notification_deliveries" USING btree ("created_at");
CREATE UNIQUE INDEX "patient_message_notices_chat_user_idx" ON "patient_message_notices" USING btree ("chat_id","user_id");
CREATE INDEX "staff_bot_link_tokens_user_idx" ON "staff_bot_link_tokens" USING btree ("user_id");
CREATE INDEX "staff_bot_link_tokens_code_idx" ON "staff_bot_link_tokens" USING btree ("code_hash");
CREATE INDEX "staff_bot_links_status_idx" ON "staff_bot_links" USING btree ("status");
CREATE INDEX "staff_confirmations_user_idx" ON "staff_confirmations" USING btree ("user_id","created_at");
CREATE INDEX "medgemma_suggestions_patient_idx" ON "medgemma_suggestions" USING btree ("patient_id","made_at");
CREATE INDEX "medgemma_suggestions_request_outcome_idx" ON "medgemma_suggestions" USING btree ("request","outcome");
CREATE INDEX "cli_assertions_expires_idx" ON "cli_assertions" USING btree ("expires_at");
CREATE INDEX "cli_keys_user_idx" ON "cli_keys" USING btree ("user_id");
CREATE UNIQUE INDEX "cli_keys_pair_handle_unique" ON "cli_keys" USING btree ("pair_handle");
CREATE INDEX "cli_keys_expires_idx" ON "cli_keys" USING btree ("expires_at");
CREATE INDEX "cli_tokens_key_idx" ON "cli_tokens" USING btree ("key_id","created_at");
CREATE INDEX "cli_tokens_expires_idx" ON "cli_tokens" USING btree ("expires_at");
CREATE INDEX "data_exchange_log_created_idx" ON "data_exchange_log" USING btree ("created_at");
CREATE INDEX "data_exchange_log_action_idx" ON "data_exchange_log" USING btree ("action");
CREATE UNIQUE INDEX "external_identifiers_local_unique" ON "external_identifiers" USING btree ("resource_type","local_id","system");
CREATE UNIQUE INDEX "external_identifiers_external_unique" ON "external_identifiers" USING btree ("system","resource_type","external_id");
CREATE INDEX "external_identifiers_job_idx" ON "external_identifiers" USING btree ("created_by_job_id");
CREATE INDEX "fhir_api_assertions_expires_idx" ON "fhir_api_assertions" USING btree ("expires_at");
CREATE INDEX "fhir_api_tokens_client_idx" ON "fhir_api_tokens" USING btree ("client_id","created_at");
CREATE INDEX "fhir_api_tokens_expires_idx" ON "fhir_api_tokens" USING btree ("expires_at");
CREATE INDEX "fhir_api_usage_hour_idx" ON "fhir_api_usage" USING btree ("hour");
CREATE UNIQUE INDEX "fhir_connections_singleton" ON "fhir_connections" USING btree ("singleton");
CREATE INDEX "fhir_deleted_resources_deleted_idx" ON "fhir_deleted_resources" USING btree ("deleted_at");
CREATE INDEX "fhir_deleted_resources_mission_idx" ON "fhir_deleted_resources" USING btree ("mission_id","deleted_at");
CREATE INDEX "fhir_deleted_resources_resource_idx" ON "fhir_deleted_resources" USING btree ("resource_type","resource_id");
CREATE INDEX "fhir_jobs_status_idx" ON "fhir_jobs" USING btree ("status");
CREATE INDEX "fhir_jobs_created_idx" ON "fhir_jobs" USING btree ("created_at");
CREATE INDEX "fhir_jobs_api_client_idx" ON "fhir_jobs" USING btree ("api_client_id","status");
CREATE UNIQUE INDEX "fhir_outbox_connection_patient_unique" ON "fhir_outbox" USING btree ("connection_id","patient_id");
CREATE INDEX "fhir_outbox_due_idx" ON "fhir_outbox" USING btree ("connection_id","state","due_at");
CREATE INDEX "fhir_outbox_patient_idx" ON "fhir_outbox" USING btree ("patient_id");
CREATE UNIQUE INDEX "imported_practitioners_source_unique" ON "imported_practitioners" USING btree ("source_system","source_id");
CREATE INDEX "imported_practitioners_job_idx" ON "imported_practitioners" USING btree ("created_by_job_id");
CREATE INDEX "chart_access_grants_patient_idx" ON "chart_access_grants" USING btree ("patient_id","expires_at");
CREATE INDEX "chart_access_grants_user_idx" ON "chart_access_grants" USING btree ("user_id","expires_at");
CREATE INDEX "chart_access_log_patient_idx" ON "chart_access_log" USING btree ("patient_id","occurred_at");
CREATE INDEX "chart_access_log_user_idx" ON "chart_access_log" USING btree ("user_id","occurred_at");
CREATE INDEX "chart_access_log_occurred_idx" ON "chart_access_log" USING btree ("occurred_at");
CREATE UNIQUE INDEX "chart_access_log_client_event_idx" ON "chart_access_log" USING btree ("user_id","client_event_id") WHERE "chart_access_log"."client_event_id" IS NOT NULL;
CREATE UNIQUE INDEX "patient_access_user_patient_idx" ON "patient_access" USING btree ("user_id","patient_id");
CREATE INDEX "patient_access_patient_idx" ON "patient_access" USING btree ("patient_id");
CREATE INDEX "patient_access_look_until_idx" ON "patient_access" USING btree ("look_until");
CREATE INDEX "patient_list_items_patient_kind_idx" ON "patient_list_items" USING btree ("patient_id","kind");
CREATE INDEX "patient_list_items_updated_at_idx" ON "patient_list_items" USING btree ("updated_at");
CREATE INDEX "patient_encounters_patient_start_idx" ON "patient_encounters" USING btree ("patient_id","start_at");
CREATE INDEX "patient_encounters_updated_at_idx" ON "patient_encounters" USING btree ("updated_at");
CREATE INDEX "patient_observations_patient_category_effective_idx" ON "patient_observations" USING btree ("patient_id","category","effective_at");
CREATE INDEX "patient_observations_encounter_idx" ON "patient_observations" USING btree ("encounter_id");
CREATE INDEX "patient_observations_updated_at_idx" ON "patient_observations" USING btree ("updated_at");
CREATE UNIQUE INDEX "rx_order_items_order_position_idx" ON "rx_order_items" USING btree ("rx_order_id","position");
CREATE INDEX "rx_order_items_patient_idx" ON "rx_order_items" USING btree ("patient_id");
CREATE INDEX "rx_order_items_updated_at_idx" ON "rx_order_items" USING btree ("updated_at");
CREATE UNIQUE INDEX "demo_visitors_key_role_idx" ON "demo_visitors" USING btree ("key_hash","role") WHERE "demo_visitors"."key_hash" is not null;
CREATE INDEX "demo_visitors_ip_created_idx" ON "demo_visitors" USING btree ("ip_hash","created_at");
CREATE INDEX "demo_visitors_last_seen_idx" ON "demo_visitors" USING btree ("last_seen_at");
CREATE INDEX "demo_patient_pool_kind_idx" ON "demo_patient_pool" USING btree ("kind");
CREATE UNIQUE INDEX "demo_pool_draws_space_case_idx" ON "demo_pool_draws" USING btree ("space","case_key");
CREATE INDEX "demo_pool_draws_space_drawn_idx" ON "demo_pool_draws" USING btree ("space","drawn_at");
CREATE INDEX "anesthesia_assessments_patient_happened_idx" ON "anesthesia_assessments" USING btree ("patient_id","happened_at");
CREATE INDEX "anesthesia_assessments_case_idx" ON "anesthesia_assessments" USING btree ("case_id");
CREATE UNIQUE INDEX "anesthesia_assessments_replaces_idx" ON "anesthesia_assessments" USING btree ("replaces") WHERE "anesthesia_assessments"."replaces" IS NOT NULL;
CREATE INDEX "case_checklist_case_happened_idx" ON "case_checklist" USING btree ("case_id","happened_at");
CREATE UNIQUE INDEX "case_checklist_replaces_idx" ON "case_checklist" USING btree ("replaces") WHERE "case_checklist"."replaces" IS NOT NULL;
CREATE INDEX "case_controlled_drugs_case_happened_idx" ON "case_controlled_drugs" USING btree ("case_id","happened_at");
CREATE UNIQUE INDEX "case_controlled_drugs_replaces_idx" ON "case_controlled_drugs" USING btree ("replaces") WHERE "case_controlled_drugs"."replaces" IS NOT NULL;
CREATE INDEX "case_doses_case_happened_idx" ON "case_doses" USING btree ("case_id","happened_at");
CREATE UNIQUE INDEX "case_doses_replaces_idx" ON "case_doses" USING btree ("replaces") WHERE "case_doses"."replaces" IS NOT NULL;
CREATE INDEX "case_events_case_happened_idx" ON "case_events" USING btree ("case_id","happened_at");
CREATE UNIQUE INDEX "case_events_replaces_idx" ON "case_events" USING btree ("replaces") WHERE "case_events"."replaces" IS NOT NULL;
CREATE INDEX "case_fluids_case_happened_idx" ON "case_fluids" USING btree ("case_id","happened_at");
CREATE UNIQUE INDEX "case_fluids_replaces_idx" ON "case_fluids" USING btree ("replaces") WHERE "case_fluids"."replaces" IS NOT NULL;
CREATE INDEX "case_readings_case_happened_idx" ON "case_readings" USING btree ("case_id","happened_at");
CREATE UNIQUE INDEX "case_readings_replaces_idx" ON "case_readings" USING btree ("replaces") WHERE "case_readings"."replaces" IS NOT NULL;
CREATE INDEX "case_staff_case_idx" ON "case_staff" USING btree ("case_id");
CREATE INDEX "la_limit_tables_picked_at_idx" ON "la_limit_tables" USING btree ("picked_at");
CREATE INDEX "patient_clearances_patient_idx" ON "patient_clearances" USING btree ("patient_id","kind","marked_at");
CREATE INDEX "surgical_cases_patient_created_idx" ON "surgical_cases" USING btree ("patient_id","created_at");
CREATE INDEX "surgical_cases_status_idx" ON "surgical_cases" USING btree ("status");
CREATE INDEX "surgical_cases_mission_day_idx" ON "surgical_cases" USING btree ("mission_id","planned_on");
CREATE INDEX "anesthesia_list_changes_row_idx" ON "anesthesia_list_changes" USING btree ("list","row_key","at");
CREATE INDEX "anesthesia_request_events_request_idx" ON "anesthesia_request_events" USING btree ("request_id","at");
CREATE UNIQUE INDEX "anesthesia_requests_open_idx" ON "anesthesia_requests" USING btree ("patient_id") WHERE "anesthesia_requests"."closed_at" is null;
CREATE INDEX "anesthesia_requests_scope_open_idx" ON "anesthesia_requests" USING btree ("scope_key") WHERE "anesthesia_requests"."closed_at" is null;
CREATE INDEX "case_handoffs_case_happened_idx" ON "case_handoffs" USING btree ("case_id","happened_at");
CREATE UNIQUE INDEX "case_handoffs_replaces_idx" ON "case_handoffs" USING btree ("replaces") WHERE "case_handoffs"."replaces" IS NOT NULL;
CREATE INDEX "case_infusion_steps_case_happened_idx" ON "case_infusion_steps" USING btree ("case_id","happened_at");
CREATE UNIQUE INDEX "case_infusion_steps_replaces_idx" ON "case_infusion_steps" USING btree ("replaces") WHERE "case_infusion_steps"."replaces" IS NOT NULL;
CREATE INDEX "case_infusion_steps_infusion_idx" ON "case_infusion_steps" USING btree ("infusion_id");
CREATE INDEX "mission_drug_sheet_changes_row_idx" ON "mission_drug_sheet_changes" USING btree ("row_id","at");
CREATE INDEX "mission_drug_report_attempts_report_idx" ON "mission_drug_report_attempts" USING btree ("report_id","at");
CREATE INDEX "mission_drug_report_attempts_ip_idx" ON "mission_drug_report_attempts" USING btree ("ip_hash","at");
CREATE INDEX "mission_drug_reports_scope_idx" ON "mission_drug_reports" USING btree ("scope_key","made_at");
CREATE INDEX "case_assignments_case_idx" ON "case_assignments" USING btree ("case_id");
CREATE INDEX "case_assignments_user_idx" ON "case_assignments" USING btree ("user_id","removed_at");
CREATE UNIQUE INDEX "case_assignments_case_user_live_idx" ON "case_assignments" USING btree ("case_id","user_id") WHERE "case_assignments"."removed_at" is null and "case_assignments"."user_id" is not null;
CREATE INDEX "case_calls_case_idx" ON "case_calls" USING btree ("case_id");
CREATE UNIQUE INDEX "case_calls_open_idx" ON "case_calls" USING btree ("case_id","gap") WHERE "case_calls"."closed_at" is null;
CREATE INDEX "case_list_publications_scope_day_idx" ON "case_list_publications" USING btree ("scope_key","day","published_at");
CREATE INDEX "case_room_teams_mission_day_idx" ON "case_room_teams" USING btree ("mission_id","day");
CREATE INDEX "mission_local_staff_scope_idx" ON "mission_local_staff" USING btree ("scope_key");
CREATE INDEX "mission_roles_user_idx" ON "mission_roles" USING btree ("user_id");
CREATE UNIQUE INDEX "team_members_current_idx" ON "team_members" USING btree ("kind","mission_id","user_id") WHERE "team_members"."left_at" is null;
CREATE INDEX "team_members_user_idx" ON "team_members" USING btree ("user_id","left_at");
CREATE INDEX "team_members_mission_idx" ON "team_members" USING btree ("mission_id","left_at");
CREATE UNIQUE INDEX "patient_specialties_pair_idx" ON "patient_specialties" USING btree ("patient_id","specialty_id");
CREATE INDEX "patient_specialties_specialty_idx" ON "patient_specialties" USING btree ("specialty_id");
CREATE INDEX "patient_specialties_demo_space_idx" ON "patient_specialties" USING btree ("demo_space") WHERE "patient_specialties"."demo_space" is not null;
CREATE UNIQUE INDEX "specialties_name_idx" ON "specialties" USING btree (md5(lower(btrim("name", E' \t\r\n'))));
CREATE INDEX "specialties_field_idx" ON "specialties" USING btree ("field_id");
CREATE UNIQUE INDEX "user_specialties_pair_idx" ON "user_specialties" USING btree ("user_id","specialty_id");
CREATE INDEX "user_specialties_specialty_idx" ON "user_specialties" USING btree ("specialty_id");
CREATE INDEX "portal_code_attempts_chat_idx" ON "portal_code_attempts" USING btree ("chat_id","at");
CREATE UNIQUE INDEX "portal_mission_settings_mission_idx" ON "portal_mission_settings" USING btree ("mission_id");
CREATE UNIQUE INDEX "portal_notice_texts_scope_language_idx" ON "portal_notice_texts" USING btree ("scope_key","language");
CREATE UNIQUE INDEX "portal_notices_pending_doorbell_idx" ON "portal_notices" USING btree ("patient_id") WHERE "portal_notices"."kind" = 'doorbell' AND "portal_notices"."status" = 'pending';
CREATE INDEX "portal_notices_due_idx" ON "portal_notices" USING btree ("status","due_at");
CREATE UNIQUE INDEX "portal_pairings_live_code_idx" ON "portal_pairings" USING btree ("code") WHERE "portal_pairings"."status" IN ('pending', 'claimed');
CREATE UNIQUE INDEX "portal_patient_state_patient_idx" ON "portal_patient_state" USING btree ("patient_id");
CREATE INDEX "portal_sessions_live_patient_idx" ON "portal_sessions" USING btree ("patient_id") WHERE "portal_sessions"."ended_at" IS NULL;
CREATE INDEX "portal_signin_links_live_patient_idx" ON "portal_signin_links" USING btree ("patient_id") WHERE "portal_signin_links"."used_at" IS NULL AND "portal_signin_links"."revoked_at" IS NULL;
CREATE INDEX "chart_changes_patient_idx" ON "chart_changes" USING btree ("patient_id","occurred_at");
CREATE INDEX "chart_changes_target_idx" ON "chart_changes" USING btree ("target_id");
CREATE INDEX "test_accounts_label_idx" ON "test_accounts" USING btree ("label");
CREATE INDEX "test_accounts_expires_at_idx" ON "test_accounts" USING btree ("expires_at");
