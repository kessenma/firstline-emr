"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { motion, AnimatePresence } from "framer-motion";
import { Download, Upload, X, AlertCircle, AlertTriangle, CheckCircle2, Pencil, Check, LayoutGrid, Table2, Hospital } from "lucide-react";

import { Button, IconButton } from "@/components/ui/button";
import { ToggleGroup } from "@/components/ui/toggle-group";
import { Card, CardContent } from "@/components/ui/card";
import { Table } from "@/components/ui/Table/Table";
import type { TableColumn } from "@/components/ui/Table/types";
import { useToast } from "@/components/hooks/useToast";
import { useMissions, type MissionOption } from "@/hooks/useMissions";
import { usePatientStatusSet } from "@/hooks/usePatientStatusSet";
import { defaultStatusFor } from "@firstline/shared/patient";
import { useOfferedSpecialtyNames } from "@/hooks/useOfferedSpecialties";
import { LanguagesList } from "@/data/languages.enum";
import { CountriesList, CountryCodesList } from "@/data/countries.enum";
import { csvListCells } from "@firstline/shared/clinical";
import { csvRowListItems } from "./listItemPayload";
import { csvGender, CSV_GENDERS, readCsvRecords, TEMPLATE_DATA } from "./csvTemplate";
import { findCaseInsensitiveMatch, findClosestMatch, validateDOB, type ValidationIssue } from "./csvMatch";
import { EditableDateCell, EditableSelectCell, EditableTextCell, RowIssuesPanel } from "./csvRowFix";
import { t, plural } from "@firstline/shared/i18n";


// Valid enum values for validation (cast to string[] for includes() checks)
const VALID_LANGUAGES = LanguagesList as string[];
const VALID_COUNTRIES = CountriesList as string[];
const VALID_COUNTRY_CODES = CountryCodesList as string[];
const VALID_GENDERS = CSV_GENDERS;


interface PatientRow {
  id: number; // Row number for Table component
  firstName: string;
  lastName: string;
  dob: string;
  gender: string;
  language: string;
  chiefComplaint: string;
  /** List cells as typed; each becomes list rows on upload (csvRowListItems). */
  problems: string;
  surgeries: string;
  familyHistory: string;
  currentMeds: string;
  allergies: string;
  city: string;
  country: string;
  phone: {
    countryCode: string;
    phoneNumber: string;
  };
  specialty: string;
  status: string;
  missionId: string;
  hospital: string;
}

/** The optional history columns (Q67), shown and editable like the allergies cell. */
const LIST_HISTORY_FIELDS: ReadonlyArray<{ field: "problems" | "surgeries" | "familyHistory"; label: string }> = [
  { field: "problems", label: "Problems" },
  { field: "surgeries", label: "Surgeries" },
  { field: "familyHistory", label: "Family history" },
];

interface UploadResult {
  row: number;
  name: string;
  success: boolean;
  error?: string;
}


// Mobile card component for displaying patient data
interface MobilePatientCardProps {
  patient: PatientRow;
  isEditing: boolean;
  onToggleEdit: () => void;
  onUpdate: (rowId: number, field: string, value: string) => void;
  getCellIssue: (rowId: number, field: string) => ValidationIssue | undefined;
  validCountries: string[];
  validCountryCodes: string[];
  validLanguages: string[];
  specialtyOptions: string[];
  missions: MissionOption[];
}

function MobilePatientCard({
  patient,
  isEditing,
  onToggleEdit,
  onUpdate,
  getCellIssue,
  validCountries,
  validCountryCodes,
  validLanguages,
  specialtyOptions,
  missions,
}: MobilePatientCardProps) {
  const hasErrors = [
    getCellIssue(patient.id, "firstName"),
    getCellIssue(patient.id, "lastName"),
    getCellIssue(patient.id, "dob"),
    getCellIssue(patient.id, "gender"),
    getCellIssue(patient.id, "country"),
    getCellIssue(patient.id, "phoneCountryCode"),
    getCellIssue(patient.id, "phone.phoneNumber"),
    getCellIssue(patient.id, "language"),
    getCellIssue(patient.id, "specialty"),
  ].some((issue) => issue?.type === "error");

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      transition={{ duration: 0.2 }}
    >
      <Card className={`relative border-2 shadow-sm transition-colors duration-300 ${hasErrors ? "border-red-400 dark:border-red-600" : isEditing ? "border-primary/50" : "border-border"}`}>
        <CardContent className="p-4">
          {/* Edit toggle button */}
          <motion.button
            type="button"
            onClick={onToggleEdit}
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.95 }}
            animate={{ rotate: isEditing ? 0 : 0 }}
            className={`absolute top-3 right-3 p-2 rounded-full transition-colors duration-200 ${
              isEditing
                ? "bg-primary text-primary-foreground shadow-md"
                : "bg-muted hover:bg-muted/80"
            }`}
          >
            <AnimatePresence mode="wait">
              {isEditing ? (
                <motion.div
                  key="check"
                  initial={{ scale: 0, rotate: -180 }}
                  animate={{ scale: 1, rotate: 0 }}
                  exit={{ scale: 0, rotate: 180 }}
                  transition={{ duration: 0.2 }}
                >
                  <Check className="w-4 h-4" />
                </motion.div>
              ) : (
                <motion.div
                  key="pencil"
                  initial={{ scale: 0, rotate: 180 }}
                  animate={{ scale: 1, rotate: 0 }}
                  exit={{ scale: 0, rotate: -180 }}
                  transition={{ duration: 0.2 }}
                >
                  <Pencil className="w-4 h-4" />
                </motion.div>
              )}
            </AnimatePresence>
          </motion.button>

          {/* Row number badge */}
          <div className="flex items-center gap-2 mb-3">
            <span className="px-2 py-0.5 text-xs font-medium bg-muted rounded-full">
              #{patient.id}
            </span>
            <AnimatePresence>
              {hasErrors && (
                <motion.span
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.8 }}
                  className="px-2 py-0.5 text-xs font-medium bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-200 rounded-full"
                >
                  Has errors
                </motion.span>
              )}
            </AnimatePresence>
          </div>

          {/* Patient name header */}
          <div className="mb-4 min-h-[2.5rem]">
            <AnimatePresence mode="wait">
              {isEditing ? (
                <motion.div
                  key="editing"
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 10 }}
                  transition={{ duration: 0.2 }}
                  className="flex gap-2"
                >
                  <EditableTextCell
                    value={patient.firstName}
                    rowId={patient.id}
                    field="firstName"
                    onUpdate={onUpdate}
                    issue={getCellIssue(patient.id, "firstName")}
                    className="border border-border"
                  />
                  <EditableTextCell
                    value={patient.lastName}
                    rowId={patient.id}
                    field="lastName"
                    onUpdate={onUpdate}
                    issue={getCellIssue(patient.id, "lastName")}
                    className="border border-border"
                  />
                </motion.div>
              ) : (
                <motion.h4
                  key="viewing"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.2 }}
                  className="font-medium text-lg"
                >
                  {patient.firstName} {patient.lastName}
                </motion.h4>
              )}
            </AnimatePresence>
          </div>

          {/* Fields grid */}
          <motion.div
            layout
            className="grid grid-cols-2 gap-3 text-sm"
          >
          {/* DOB */}
          <div>
            <label className="text-xs text-muted-foreground uppercase tracking-wide">DOB</label>
            {isEditing ? (
              <EditableDateCell
                value={patient.dob}
                rowId={patient.id}
                onUpdate={onUpdate}
                issue={getCellIssue(patient.id, "dob")}
              />
            ) : (
              <p className={getCellIssue(patient.id, "dob")?.type === "error" ? "text-red-600" : ""}>
                {patient.dob || "-"}
              </p>
            )}
          </div>

          {/* Gender */}
          <div>
            <label className="text-xs text-muted-foreground uppercase tracking-wide">Gender</label>
            {isEditing ? (
              <EditableSelectCell
                value={patient.gender}
                rowId={patient.id}
                field="gender"
                options={VALID_GENDERS as unknown as string[]}
                onUpdate={onUpdate}
                issue={getCellIssue(patient.id, "gender")}
              />
            ) : (
              <p className={getCellIssue(patient.id, "gender")?.type === "error" ? "text-red-600" : ""}>
                {patient.gender || "-"}
              </p>
            )}
          </div>

          {/* Country */}
          <div>
            <label className="text-xs text-muted-foreground uppercase tracking-wide">Country</label>
            {isEditing ? (
              <EditableSelectCell
                value={patient.country}
                rowId={patient.id}
                field="country"
                options={validCountries}
                onUpdate={onUpdate}
                issue={getCellIssue(patient.id, "country")}
              />
            ) : (
              <p className={`truncate ${getCellIssue(patient.id, "country")?.type === "error" ? "text-red-600" : ""}`}>
                {patient.country || "-"}
              </p>
            )}
          </div>

          {/* City */}
          <div>
            <label className="text-xs text-muted-foreground uppercase tracking-wide">City</label>
            {isEditing ? (
              <EditableTextCell
                value={patient.city}
                rowId={patient.id}
                field="city"
                onUpdate={onUpdate}
                issue={getCellIssue(patient.id, "city")}
                className="border border-border"
              />
            ) : (
              <p className="truncate">
                {patient.city || "-"}
              </p>
            )}
          </div>

          {/* Language */}
          <div>
            <label className="text-xs text-muted-foreground uppercase tracking-wide">Language</label>
            {isEditing ? (
              <EditableSelectCell
                value={patient.language}
                rowId={patient.id}
                field="language"
                options={validLanguages}
                onUpdate={onUpdate}
                issue={getCellIssue(patient.id, "language")}
              />
            ) : (
              <p className={getCellIssue(patient.id, "language")?.type === "error" ? "text-red-600" : ""}>
                {patient.language}
              </p>
            )}
          </div>

          {/* Phone */}
          <div className="col-span-2">
            <label className="text-xs text-muted-foreground uppercase tracking-wide">Phone</label>
            {isEditing ? (
              <div className="flex gap-2">
                <div className="w-24">
                  <EditableSelectCell
                    value={patient.phone.countryCode}
                    rowId={patient.id}
                    field="phone.countryCode"
                    options={validCountryCodes}
                    onUpdate={onUpdate}
                    issue={getCellIssue(patient.id, "phoneCountryCode")}
                  />
                </div>
                <EditableTextCell
                  value={patient.phone.phoneNumber}
                  rowId={patient.id}
                  field="phone.phoneNumber"
                  onUpdate={onUpdate}
                  issue={getCellIssue(patient.id, "phone.phoneNumber")}
                  className="border border-border flex-1"
                  numericOnly
                />
              </div>
            ) : (
              <p className={getCellIssue(patient.id, "phoneCountryCode")?.type === "error" ? "text-red-600" : ""}>
                {patient.phone.countryCode} {patient.phone.phoneNumber || "-"}
              </p>
            )}
          </div>

          {/* Allergies */}
          <div className="col-span-2">
            <label className="text-xs text-muted-foreground uppercase tracking-wide">Allergies</label>
            {isEditing ? (
              <EditableTextCell
                value={patient.allergies}
                rowId={patient.id}
                field="allergies"
                onUpdate={onUpdate}
                issue={getCellIssue(patient.id, "allergies")}
                className="border border-border"
              />
            ) : (
              <p className="truncate">
                {patient.allergies || "-"}
              </p>
            )}
          </div>

          {/* Problems, surgeries, family history: shown when filled in, editable in edit mode */}
          {LIST_HISTORY_FIELDS.map(({ field, label }) =>
            isEditing || patient[field] ? (
              <div key={field} className="col-span-2">
                <label className="text-xs text-muted-foreground uppercase tracking-wide">{label}</label>
                {isEditing ? (
                  <EditableTextCell
                    value={patient[field]}
                    rowId={patient.id}
                    field={field}
                    onUpdate={onUpdate}
                    issue={getCellIssue(patient.id, field)}
                    className="border border-border"
                  />
                ) : (
                  <p className="truncate">{patient[field]}</p>
                )}
              </div>
            ) : null,
          )}

          {/* Specialty */}
          <div>
            <label className="text-xs text-muted-foreground uppercase tracking-wide">Specialty</label>
            {isEditing ? (
              <EditableSelectCell
                value={patient.specialty}
                rowId={patient.id}
                field="specialty"
                options={specialtyOptions}
                onUpdate={onUpdate}
                issue={getCellIssue(patient.id, "specialty")}
              />
            ) : (
              <p className={`truncate ${getCellIssue(patient.id, "specialty")?.type === "error" ? "text-red-600" : ""}`}>
                {patient.specialty}
              </p>
            )}
          </div>

          {/* Mission & Hospital */}
          <div className="col-span-2 mt-2 pt-2 border-t border-border">
            <label className="text-xs text-muted-foreground uppercase tracking-wide">Mission</label>
            {isEditing ? (
              <select
                value={patient.missionId}
                onChange={(e) => {
                  onUpdate(patient.id, "missionId", e.target.value);
                  const m = missions.find(ms => ms.id === e.target.value);
                  onUpdate(patient.id, "hospital", m?.defaultIntakeHospital || "");
                }}
                onKeyDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                className="w-full px-2 py-1 text-sm border border-border rounded bg-transparent focus:ring-1 focus:ring-primary"
              >
                <option value="">No mission</option>
                {missions
                  .sort((a, b) => {
                    const order: Record<string, number> = { active: 0, planned: 1, completed: 2 };
                    return (order[a.status] ?? 3) - (order[b.status] ?? 3);
                  })
                  .map(m => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.country}){m.isActiveIntake ? " *" : ""}
                    </option>
                  ))}
              </select>
            ) : (
              <p className="truncate">
                {missions.find(m => m.id === patient.missionId)?.name || "Not assigned"}
              </p>
            )}
          </div>
          <div className="col-span-2">
            <label className="text-xs text-muted-foreground uppercase tracking-wide">Hospital</label>
            {(() => {
              const patientMission = missions.find(m => m.id === patient.missionId);
              const hospitalOpts = (patientMission?.hospitals || []).map(h =>
                typeof h === "string" ? h : h.name
              );
              return isEditing ? (
                <select
                  value={patient.hospital}
                  onChange={(e) => onUpdate(patient.id, "hospital", e.target.value)}
                  disabled={!patient.missionId || hospitalOpts.length === 0}
                  onKeyDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full px-2 py-1 text-sm border border-border rounded bg-transparent focus:ring-1 focus:ring-primary disabled:opacity-50"
                >
                  <option value="">
                    {!patient.missionId ? "Select mission first" : hospitalOpts.length === 0 ? "No hospitals" : "Not assigned"}
                  </option>
                  {hospitalOpts.map(h => (
                    <option key={h} value={h}>{h}</option>
                  ))}
                </select>
              ) : (
                <p className="truncate">{patient.hospital || "Not assigned"}</p>
              );
            })()}
          </div>
        </motion.div>
      </CardContent>
    </Card>
  </motion.div>
  );
}

export function BulkPatientUploadCSV() {
  const router = useRouter();
  const { data: session } = useSession();
  const { setToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { missions } = useMissions();
  // New rows start at the first value of the organization's status set (org-modules D5).
  const statusSet = usePatientStatusSet();

  const [file, setFile] = useState<File | null>(null);
  const [patients, setPatients] = useState<PatientRow[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [validationIssues, setValidationIssues] = useState<ValidationIssue[]>([]);
  const [uploading, setUploading] = useState(false);
  const [results, setResults] = useState<UploadResult[]>([]);
  const [showResults, setShowResults] = useState(false);
  const [showAllowedValues, setShowAllowedValues] = useState(false);
  const [editingRowId, setEditingRowId] = useState<number | null>(null);
  const [viewMode, setViewMode] = useState<"cards" | "table">("table");

  // Mission & Hospital batch assignment
  const [globalMissionId, setGlobalMissionId] = useState<string>("");
  const [globalHospital, setGlobalHospital] = useState<string>("");

  const globalMission = missions.find(m => m.id === globalMissionId);
  const globalHospitalOptions = (globalMission?.hospitals || []).map(h =>
    typeof h === "string" ? h : h.name
  );

  const handleApplyMissionToAll = () => {
    setPatients(prev => prev.map(p => ({
      ...p,
      missionId: globalMissionId,
      hospital: globalHospital,
    })));
    if (globalMissionId) {
      const mName = missions.find(m => m.id === globalMissionId)?.name || "";
      setToast({
        title: "Applied to all",
        description: t("{place} applied to {count} patients", { place: globalHospital ? `${mName} / ${globalHospital}` : mName, count: patients.length }),
        variant: "success",
      });
    }
  };

  // The organization's specialties for patients (org-modules D7): what a row may name.
  const specialtyOptions = useOfferedSpecialtyNames("patients");

  const downloadTemplate = () => {
    const blob = new Blob([TEMPLATE_DATA], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "patient_upload_template.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Helper to validate and auto-correct enum field
  const validateEnumField = (
    value: string,
    validOptions: string[],
    rowNum: number,
    fieldName: string,
    issues: ValidationIssue[]
  ): string => {
    if (!value) return value;

    const match = findCaseInsensitiveMatch(value, validOptions);
    if (match) {
      // If corrected (different case), track it
      if (match !== value) {
        issues.push({
          row: rowNum,
          field: fieldName,
          originalValue: value,
          correctedValue: match,
          type: "corrected",
        });
      }
      return match;
    }
    // No match found - this is an error, try to find closest match for suggestion
    const suggestedValue = findClosestMatch(value, validOptions);
    issues.push({
      row: rowNum,
      field: fieldName,
      originalValue: value,
      suggestedValue: suggestedValue || undefined,
      type: "error",
    });
    return value; // Keep original value
  };

  // Cells follow RFC 4180 (quoted cells may hold commas, "" and line breaks): the shared
  // reader is the same one the phone upload uses.
  const parseCSV = (text: string): { rows: PatientRow[]; issues: ValidationIssue[] } => {
    const rows: PatientRow[] = [];
    const issues: ValidationIssue[] = [];

    for (const { rowNum, row } of readCsvRecords(text)) {
      // Validate and auto-correct enum fields
      // Gender: required on every row (Q90), case corrected like the other lists.
      const genderCell = csvGender(row.gender);
      if (genderCell.error) {
        const suggestedValue = genderCell.value ? findClosestMatch(genderCell.value, [...VALID_GENDERS]) ?? undefined : undefined;
        issues.push({ row: rowNum, field: "gender", originalValue: row.gender ?? "", suggestedValue, type: "error", message: genderCell.error });
      } else if (genderCell.corrected) {
        issues.push({ row: rowNum, field: "gender", originalValue: row.gender, correctedValue: genderCell.value, type: "corrected" });
      }
      const gender = genderCell.value;
      const language = validateEnumField(row.language, VALID_LANGUAGES, rowNum, "language", issues);
      const country = validateEnumField(row.country, VALID_COUNTRIES, rowNum, "country", issues);
      const phoneCountryCode = validateEnumField(row.phoneCountryCode, VALID_COUNTRY_CODES, rowNum, "phoneCountryCode", issues);
      const specialty = validateEnumField(row.specialty, specialtyOptions as string[], rowNum, "specialty", issues);

      // Validate DOB format
      let dob = row.dob || "";
      if (dob) {
        const dobValidation = validateDOB(dob);
        if (!dobValidation.valid) {
          issues.push({
            row: rowNum,
            field: "dob",
            originalValue: dob,
            suggestedValue: dobValidation.suggestedValue,
            type: "error",
          });
        } else if (dobValidation.suggestedValue) {
          // Auto-correct format (e.g., padding)
          issues.push({
            row: rowNum,
            field: "dob",
            originalValue: dob,
            correctedValue: dobValidation.suggestedValue,
            type: "corrected",
          });
          dob = dobValidation.suggestedValue;
        }
      }

      rows.push({
        id: rowNum,
        firstName: row.firstName || "",
        lastName: row.lastName || "",
        dob,
        gender: gender || "",
        language: language || "English",
        chiefComplaint: row.chiefComplaint || "",
        ...csvListCells(row),
        city: row.city || "",
        country: country || "",
        phone: {
          countryCode: phoneCountryCode || "",
          phoneNumber: row.phoneNumber || "",
        },
        specialty: specialty || specialtyOptions[0],
        // The start of the organization's status set (org-modules D5): "New" in a telehealth
        // organization. The server turns a surgical default into it as well.
        status: defaultStatusFor(statusSet),
        missionId: "",  // Will be set by batch assignment bar or per-row
        hospital: "",
      });
    }

    return { rows, issues };
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (!selectedFile) return;

    setFile(selectedFile);
    setParseError(null);
    setPatients([]);
    setValidationIssues([]);
    setResults([]);
    setShowResults(false);

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target?.result as string;
        const { rows, issues } = parseCSV(text);

        // Smart default: auto-assign active intake mission + its default hospital
        const activeIntake = missions.find(m => m.isActiveIntake);
        if (activeIntake) {
          const defaultHosp = activeIntake.defaultIntakeHospital || "";
          setGlobalMissionId(activeIntake.id);
          setGlobalHospital(defaultHosp);
          rows.forEach(r => {
            r.missionId = activeIntake.id;
            r.hospital = defaultHosp;
          });
        }

        setPatients(rows);
        setValidationIssues(issues);
      } catch (err) {
        setParseError(err instanceof Error ? err.message : "Failed to parse CSV");
      }
    };
    reader.readAsText(selectedFile);
  };

  const clearFile = () => {
    setFile(null);
    setPatients([]);
    setParseError(null);
    setValidationIssues([]);
    setResults([]);
    setShowResults(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  // Update a patient field
  const updatePatient = (rowId: number, field: keyof PatientRow | "phone.countryCode" | "phone.phoneNumber", value: string) => {
    setPatients((prev) =>
      prev.map((p) => {
        if (p.id !== rowId) return p;
        if (field === "phone.countryCode") {
          return { ...p, phone: { ...p.phone, countryCode: value } };
        }
        if (field === "phone.phoneNumber") {
          return { ...p, phone: { ...p.phone, phoneNumber: value } };
        }
        return { ...p, [field]: value };
      })
    );
    // Clear any validation issue for this field when user edits it
    // Map phoneCountryCode field name to the internal format
    const issueField = field === "phone.countryCode" ? "phoneCountryCode" : field;
    setValidationIssues((prev) =>
      prev.filter((i) => !(i.row === rowId && i.field === issueField))
    );
  };

  // Apply a suggested fix for a validation error
  const applySuggestion = (issue: ValidationIssue, showToast = true) => {
    if (!issue.suggestedValue) return;

    // Map field names - validation uses "phoneCountryCode" but updatePatient uses "phone.countryCode"
    const updateField = issue.field === "phoneCountryCode" ? "phone.countryCode" : issue.field;
    updatePatient(issue.row, updateField as keyof PatientRow | "phone.countryCode" | "phone.phoneNumber", issue.suggestedValue);

    if (showToast) {
      setToast({
        title: "Fix applied",
        description: `Row ${issue.row}: ${issue.field} updated to "${issue.suggestedValue}"`,
        variant: "success",
      });
    }
  };

  // Apply all suggestions at once
  const applyAllSuggestions = () => {
    const errorsWithSuggestions = validationIssues.filter((i) => i.type === "error" && i.suggestedValue);
    errorsWithSuggestions.forEach((issue) => {
      applySuggestion(issue, false); // Don't show individual toasts
    });

    if (errorsWithSuggestions.length > 0) {
      setToast({
        title: "All fixes applied",
        description: plural(errorsWithSuggestions.length, { one: "# validation error fixed", other: "# validation errors fixed" }),
        variant: "success",
      });
    }
  };

  // Helper to check if a cell has an issue
  const getCellIssue = (rowId: number, field: string): ValidationIssue | undefined => {
    return validationIssues.find((i) => i.row === rowId && i.field === field);
  };

  // Wrapper for updatePatient that works with the external cell components
  const handleCellUpdate = (rowId: number, field: string, value: string) => {
    updatePatient(rowId, field as keyof PatientRow | "phone.countryCode" | "phone.phoneNumber", value);
  };

  // Table columns definition with editable cells
  const getTableColumns = (): TableColumn<PatientRow>[] => [
    {
      key: "id",
      header: "#",
      width: 45,
      render: (_, item) => <span className="text-muted-foreground">{item.id}</span>,
    },
    {
      key: "firstName",
      header: "First Name",
      minWidth: 100,
      render: (_, item) => (
        <EditableTextCell
          value={item.firstName}
          rowId={item.id}
          field="firstName"
          onUpdate={handleCellUpdate}
          issue={getCellIssue(item.id, "firstName")}
        />
      ),
    },
    {
      key: "lastName",
      header: "Last Name",
      minWidth: 100,
      render: (_, item) => (
        <EditableTextCell
          value={item.lastName}
          rowId={item.id}
          field="lastName"
          onUpdate={handleCellUpdate}
          issue={getCellIssue(item.id, "lastName")}
        />
      ),
    },
    {
      key: "dob",
      header: "DOB",
      width: 120,
      render: (_, item) => (
        <EditableDateCell
          value={item.dob}
          rowId={item.id}
          onUpdate={handleCellUpdate}
          issue={getCellIssue(item.id, "dob")}
        />
      ),
    },
    {
      key: "gender",
      header: "Gender",
      width: 90,
      render: (_, item) => (
        <EditableSelectCell
          value={item.gender}
          rowId={item.id}
          field="gender"
          options={VALID_GENDERS as unknown as string[]}
          onUpdate={handleCellUpdate}
          issue={getCellIssue(item.id, "gender")}
        />
      ),
    },
    {
      key: "country",
      header: "Country",
      minWidth: 180,
      render: (_, item) => (
        <EditableSelectCell
          value={item.country}
          rowId={item.id}
          field="country"
          options={VALID_COUNTRIES}
          onUpdate={handleCellUpdate}
          issue={getCellIssue(item.id, "country")}
        />
      ),
    },
    {
      key: "city",
      header: "City",
      minWidth: 100,
      render: (_, item) => (
        <EditableTextCell
          value={item.city}
          rowId={item.id}
          field="city"
          onUpdate={handleCellUpdate}
          issue={getCellIssue(item.id, "city")}
        />
      ),
    },
    {
      key: "phoneCountryCode",
      header: "Code",
      width: 95,
      render: (_, item) => (
        <EditableSelectCell
          value={item.phone.countryCode}
          rowId={item.id}
          field="phone.countryCode"
          options={VALID_COUNTRY_CODES}
          onUpdate={handleCellUpdate}
          issue={getCellIssue(item.id, "phoneCountryCode")}
        />
      ),
    },
    {
      key: "phoneNumber",
      header: "Phone #",
      minWidth: 110,
      render: (_, item) => (
        <EditableTextCell
          value={item.phone.phoneNumber}
          rowId={item.id}
          field="phone.phoneNumber"
          onUpdate={handleCellUpdate}
          issue={getCellIssue(item.id, "phone.phoneNumber")}
          numericOnly
        />
      ),
    },
    {
      key: "language",
      header: "Language",
      minWidth: 100,
      render: (_, item) => (
        <EditableSelectCell
          value={item.language}
          rowId={item.id}
          field="language"
          options={VALID_LANGUAGES}
          onUpdate={handleCellUpdate}
          issue={getCellIssue(item.id, "language")}
        />
      ),
    },
    {
      key: "allergies",
      header: "Allergies",
      minWidth: 120,
      render: (_, item) => (
        <EditableTextCell
          value={item.allergies}
          rowId={item.id}
          field="allergies"
          onUpdate={handleCellUpdate}
          issue={getCellIssue(item.id, "allergies")}
        />
      ),
    },
    ...LIST_HISTORY_FIELDS.map(({ field, label }) => ({
      key: field,
      header: label,
      minWidth: 120,
      render: (_: unknown, item: PatientRow) => (
        <EditableTextCell
          value={item[field]}
          rowId={item.id}
          field={field}
          onUpdate={handleCellUpdate}
          issue={getCellIssue(item.id, field)}
        />
      ),
    })),
    {
      key: "specialty",
      header: "Specialty",
      minWidth: 200,
      render: (_, item) => (
        <EditableSelectCell
          value={item.specialty}
          rowId={item.id}
          field="specialty"
          options={specialtyOptions as string[]}
          onUpdate={handleCellUpdate}
          issue={getCellIssue(item.id, "specialty")}
        />
      ),
    },
    {
      key: "missionId",
      header: "Mission",
      minWidth: 160,
      render: (_, item) => (
        <select
          value={item.missionId}
          onChange={(e) => {
            handleCellUpdate(item.id, "missionId", e.target.value);
            const m = missions.find(ms => ms.id === e.target.value);
            handleCellUpdate(item.id, "hospital", m?.defaultIntakeHospital || "");
          }}
          onKeyDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          onFocus={(e) => e.stopPropagation()}
          className="w-full px-1 py-1 text-sm border-0 rounded focus:ring-1 focus:ring-primary cursor-pointer bg-transparent"
        >
          <option value="">None</option>
          {missions
            .sort((a, b) => {
              const order: Record<string, number> = { active: 0, planned: 1, completed: 2 };
              return (order[a.status] ?? 3) - (order[b.status] ?? 3);
            })
            .map(m => (
              <option key={m.id} value={m.id}>
                {m.name}{m.isActiveIntake ? " *" : ""}
              </option>
            ))}
        </select>
      ),
    },
    {
      key: "hospital",
      header: "Hospital",
      minWidth: 150,
      render: (_, item) => {
        const patientMission = missions.find(m => m.id === item.missionId);
        const hospitalOpts = (patientMission?.hospitals || []).map(h =>
          typeof h === "string" ? h : h.name
        );
        return (
          <select
            value={item.hospital}
            onChange={(e) => handleCellUpdate(item.id, "hospital", e.target.value)}
            disabled={!item.missionId || hospitalOpts.length === 0}
            onKeyDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            onFocus={(e) => e.stopPropagation()}
            className="w-full px-1 py-1 text-sm border-0 rounded focus:ring-1 focus:ring-primary cursor-pointer bg-transparent disabled:opacity-50"
          >
            <option value="">
              {!item.missionId ? "Select mission" : hospitalOpts.length === 0 ? "No hospitals" : "Not assigned"}
            </option>
            {hospitalOpts.map(h => (
              <option key={h} value={h}>{h}</option>
            ))}
          </select>
        );
      },
    },
  ];

  const handleUpload = async () => {
    if (patients.length === 0) return;

    setUploading(true);
    setResults([]);
    const uploadResults: UploadResult[] = [];

    for (let i = 0; i < patients.length; i++) {
      const patient = patients[i];
      const name = `${patient.firstName} ${patient.lastName}`;
      try {
        // The list cells are not sent as text: each cell is split into list rows (newline
        // and ";"), created with the patient in the same request.
        const {
          problems: _problems,
          surgeries: _surgeries,
          familyHistory: _familyHistory,
          currentMeds: _meds,
          allergies: _allergies,
          id: _row,
          ...fields
        } = patient;
        const listItems = csvRowListItems(patient);
        const response = await fetch("/api/patient", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            ...fields,
            requireGender: true,
            missionId: patient.missionId || undefined,
            hospital: patient.hospital || undefined,
            ...(listItems.length > 0 ? { listItems } : {}),
          }),
        });

        if (!response.ok) {
          const body = await response.json().catch(() => ({}));
          throw new Error(
            [body.message, body.error].filter(Boolean).join(" ") || "Failed to create patient",
          );
        }

        uploadResults.push({ row: i + 1, name, success: true });
      } catch (err) {
        uploadResults.push({
          row: i + 1,
          name,
          success: false,
          error: err instanceof Error ? err.message : "Unknown error",
        });
      }
    }

    setResults(uploadResults);
    setShowResults(true);
    setUploading(false);

    // If all succeeded, redirect after a delay
    const allSucceeded = uploadResults.every((r) => r.success);
    if (allSucceeded) {
      setTimeout(() => {
        router.push("/patient-dashboard");
      }, 2000);
    }
  };

  const successCount = results.filter((r) => r.success).length;
  const failCount = results.filter((r) => !r.success).length;
  const hasValidationErrors = validationIssues.some((i) => i.type === "error");

  return (
    <div className="space-y-6">
      {/* Download Template */}
      <div className="flex flex-col items-center gap-3 p-6 border border-dashed border-border rounded-lg bg-muted/30">
        <p className="text-sm text-muted-foreground text-center">
          Download the template CSV file to see the required format
        </p>
        <p className="text-xs text-muted-foreground text-center" data-testid="csv-list-help">
          problems, surgeries, familyHistory, currentMeds and allergies: put several items in one
          cell separated by &quot;;&quot; (for example, &quot;Ibuprofen; Paracetamol&quot;). Each one
          becomes its own entry. Leave a cell empty when there is nothing to list, and write
          &quot;No allergies&quot; when the patient has none. The three history columns are
          optional.
        </p>
        <div className="flex gap-2">
          <Button
            type="button"
            intent="outline"
            onClick={downloadTemplate}
          >
            <Download className="w-4 h-4" />
            Download Template
          </Button>
          <Button
            type="button"
            intent="ghost"
            onClick={() => setShowAllowedValues(!showAllowedValues)}
          >
            {showAllowedValues ? t("Hide Allowed Values") : t("Show Allowed Values")}
          </Button>
        </div>
      </div>

      {/* Allowed Values Reference */}
      {showAllowedValues && (
        <div className="p-4 border border-border rounded-lg bg-muted/20 space-y-3 text-sm">
          <h4 className="font-medium">Allowed Values for Enum Fields:</h4>
          <div className="grid gap-3">
            <div>
              <span className="font-medium">gender:</span>{" "}
              <span className="text-muted-foreground">{VALID_GENDERS.join(", ")}</span>
            </div>
            <div>
              <span className="font-medium">language:</span>{" "}
              <span className="text-muted-foreground">{VALID_LANGUAGES.join(", ")}</span>
            </div>
            <div>
              <span className="font-medium">country:</span>{" "}
              <span className="text-muted-foreground">{VALID_COUNTRIES.join(", ")}</span>
            </div>
            <div>
              <span className="font-medium">phoneCountryCode:</span>{" "}
              <span className="text-muted-foreground">{VALID_COUNTRY_CODES.join(", ")}</span>
            </div>
            <div>
              <span className="font-medium">specialty:</span>{" "}
              <span className="text-muted-foreground">{specialtyOptions.join(", ")}</span>
            </div>
          </div>
        </div>
      )}

      {/* File Upload */}
      <div className="space-y-3">
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv"
          onChange={handleFileChange}
          className="hidden"
          id="csv-upload"
        />
        {!file ? (
          <label
            htmlFor="csv-upload"
            className="flex flex-col items-center gap-3 p-8 border border-dashed border-border rounded-lg cursor-pointer hover:bg-muted/50 transition-colors"
          >
            <Upload className="w-8 h-8 text-muted-foreground" />
            <span className="text-sm text-muted-foreground">
              Click to upload a CSV file
            </span>
          </label>
        ) : (
          <div className="flex items-center justify-between p-4 border border-border rounded-lg bg-muted/30">
            <span className="text-sm font-medium truncate">{file.name}</span>
            <IconButton label="Remove file" icon={<X className="w-4 h-4" />}
              type="button"
              size="icon-sm"
              onClick={clearFile}
              className="ml-2" />
          </div>
        )}
      </div>

      {/* Parse Error */}
      {parseError && (
        <div className="flex items-start gap-2 p-4 border border-destructive/50 rounded-lg bg-destructive/10">
          <AlertCircle className="w-5 h-5 text-destructive shrink-0 mt-0.5" />
          <p className="text-sm text-destructive">{parseError}</p>
        </div>
      )}

      {/* Validation Issues */}
      {!showResults && (
        <RowIssuesPanel issues={validationIssues} onApply={(i) => applySuggestion(i)} onApplyAll={applyAllSuggestions} onShowAllowed={() => setShowAllowedValues(true)} />
      )}

      {/* Mission & Hospital Assignment Bar */}
      {patients.length > 0 && !showResults && (
        <div className={`p-4 border border-border rounded-lg bg-muted/20 space-y-3 ${uploading ? "pointer-events-none opacity-60" : ""}`}>
          <div className="flex items-center gap-2 text-sm font-medium">
            <Hospital className="w-4 h-4" />
            {t("Assign Mission & Hospital")}
            <span className="text-muted-foreground font-normal ml-auto text-xs">
              {t("{assigned} of {total} assigned", { assigned: patients.filter(p => p.missionId).length, total: patients.length })}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
            <div className="flex-1 min-w-0">
              <label className="text-xs text-muted-foreground uppercase tracking-wide block mb-1">Mission</label>
              <select
                value={globalMissionId}
                onChange={(e) => {
                  setGlobalMissionId(e.target.value);
                  const newMission = missions.find(m => m.id === e.target.value);
                  setGlobalHospital(newMission?.defaultIntakeHospital || "");
                }}
                className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="">No mission</option>
                {missions
                  .sort((a, b) => {
                    const order: Record<string, number> = { active: 0, planned: 1, completed: 2 };
                    return (order[a.status] ?? 3) - (order[b.status] ?? 3);
                  })
                  .map(m => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.country}){m.isActiveIntake ? " - Active Intake" : ""}
                    </option>
                  ))}
              </select>
            </div>

            <div className="flex-1 min-w-0">
              <label className="text-xs text-muted-foreground uppercase tracking-wide block mb-1">Hospital</label>
              <select
                value={globalHospital}
                onChange={(e) => setGlobalHospital(e.target.value)}
                disabled={!globalMissionId || globalHospitalOptions.length === 0}
                className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm disabled:opacity-50"
              >
                <option value="">
                  {!globalMissionId ? "Select a mission first" :
                   globalHospitalOptions.length === 0 ? "No hospitals" : "Not assigned"}
                </option>
                {globalHospitalOptions.map(h => (
                  <option key={h} value={h}>{h}</option>
                ))}
              </select>
            </div>

            <Button
              type="button"
              intent="outline"
              onClick={handleApplyMissionToAll}
              disabled={!globalMissionId}
              className="shrink-0"
            >
              Apply to All
            </Button>
          </div>

          {globalMissionId && (
            <p className="text-xs text-muted-foreground">
              {viewMode === "cards" ? t("You can override per-patient in the cards below.") : t("You can override per-patient in the table below.")}
            </p>
          )}
        </div>
      )}

      {/* Preview Table / Cards */}
      {patients.length > 0 && !showResults && (
        <div className={`space-y-3 ${uploading ? "pointer-events-none opacity-60" : ""}`}>
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h3 className="text-sm font-medium">
              {plural(patients.length, { one: "Preview (# patient)", other: "Preview (# patients)" })}
              <span className="text-muted-foreground font-normal ml-2">
                {viewMode === "cards" ? "- tap pencil to edit" : "- click cells to edit"}
              </span>
            </h3>

            {/* View Mode Toggle */}
            <ToggleGroup
              label="View"
              value={viewMode}
              onValueChange={setViewMode}
              options={[
                { value: "cards", label: "Cards", icon: <LayoutGrid /> },
                { value: "table", label: "Table", icon: <Table2 /> },
              ]}
            />
          </div>

          {/* Card View - shown when viewMode is "cards" */}
          {viewMode === "cards" && (
            <div className="space-y-3">
              {patients.map((patient) => (
                <MobilePatientCard
                  key={patient.id}
                  patient={patient}
                  isEditing={editingRowId === patient.id}
                  onToggleEdit={() => setEditingRowId(editingRowId === patient.id ? null : patient.id)}
                  onUpdate={handleCellUpdate}
                  getCellIssue={getCellIssue}
                  validCountries={VALID_COUNTRIES}
                  validCountryCodes={VALID_COUNTRY_CODES}
                  validLanguages={VALID_LANGUAGES}
                  specialtyOptions={specialtyOptions as string[]}
                  missions={missions}
                />
              ))}
            </div>
          )}

          {/* Table View - shown when viewMode is "table" */}
          {viewMode === "table" && (
            <div className="border border-border rounded-lg overflow-x-auto bg-muted/20">
              <div className="min-w-[1400px]">
                <Table
                  data={patients}
                  columns={getTableColumns()}
                  stickyHeader
                  backgroundColor="background"
                  headerBackgroundColor="muted"
                  hoverBackgroundColor="primary/5"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Results */}
      {showResults && (
        <div className="space-y-3">
          <div className="flex items-center gap-4">
            <span className="text-sm font-medium">
              Results: {successCount} succeeded, {failCount} failed
            </span>
          </div>
          <div className="border border-border rounded-lg overflow-hidden">
            <div className="max-h-60 overflow-y-auto">
              {results.map((result, idx) => (
                <div
                  key={idx}
                  className={`flex items-center gap-2 px-3 py-2 border-b border-border last:border-b-0 ${
                    result.success ? "bg-green-50 dark:bg-green-900/20" : "bg-red-50 dark:bg-red-900/20"
                  }`}
                >
                  {result.success ? (
                    <CheckCircle2 className="w-4 h-4 text-green-600 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                  )}
                  <span className="text-sm">
                    {t("Row {row}: {name}", { row: result.row, name: result.name })}
                    {result.error && (
                      <span className="text-red-600 ml-2">- {result.error}</span>
                    )}
                  </span>
                </div>
              ))}
            </div>
          </div>
          {failCount > 0 && (
            <Button
              type="button"
              intent="outline"
              onClick={() => {
                setShowResults(false);
                setResults([]);
              }}
            >
              Try Again
            </Button>
          )}
        </div>
      )}

      {/* Upload Button */}
      {patients.length > 0 && !showResults && (
        <div className="flex flex-col items-center gap-2">
          {hasValidationErrors && (
            <p className="text-sm text-destructive">
              Fix all validation errors before uploading
            </p>
          )}
          <Button shape="square" intent="primary"
            type="button"
            onClick={handleUpload}
            disabled={uploading || hasValidationErrors}
            className="disabled:cursor-not-allowed"
          >
            <Upload className="w-4 h-4" />
            {uploading ? "Uploading..." : plural(patients.length, { one: "Upload # Patient", other: "Upload # Patients" })}
          </Button>
        </div>
      )}
    </div>
  );
}
