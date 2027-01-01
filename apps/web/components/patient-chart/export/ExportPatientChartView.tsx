// Docs: https://docs.firstline.care/clinicians/exporting/
import { clinicalDateOr, currentI18n, getLanguage, plural, t } from "@firstline/shared/i18n";
import React from 'react';
import { dobToDateOnly, formatDob } from '@firstline/shared/patient-utils';
import { Clinical } from "@firstline/shared/i18n/react";
import { OrgLogo } from '@/components/org/OrgLogo';
import { useOrg } from '@/components/org/OrgProvider';
import { shown, shownKindCopy } from '@/lib/i18n/labels';
import { formatMrn, isNoKnownAllergies, type ListItemKind, type ListItemRow } from '@firstline/shared/clinical';
import { DEFAULT_EXPORT_FIELDS, DEFAULT_EXPORT_SECTIONS, EXPORT_SECTION_LABELS, type ExportSectionKey } from './exportOptions';
import {
  detailLine,
  displayCode,
  groupForKind,
  sourceLabel,
} from '../clinical-lists/clinicalListsHelpers';
import type { EncounterRow, ObservationRow } from '@firstline/shared/visits';
import {
  bmiLineForExport,
  formatNumber,
  noteVisitForExport,
  splitPrescriptionsForExport,
  visitsForExport,
  type ExportVisit,
} from '../visits/visitsHelpers';
import type { ExportNote } from '@/lib/export/chartPdf';
import type { UnitSystem } from '@firstline/shared/visits';

type ExportData = {
  patient: any;
  medOrders: any[];
  rxOrders: any[];
  /** Finished notes, printable (lib/export/chartPdf.ts); no author in Anonymous. */
  notes?: ExportNote[];
  /** Clinical list rows (problems, surgeries, family history, allergies, medicines). */
  listItems?: ListItemRow[];
  /** Visits with their vitals and lab results, as the chart loaded them. */
  visits?: { encounters: EncounterRow[]; observations: ObservationRow[] };
  mode?: 'full' | 'anon';
  /** The export request this data belongs to (printing checks it before it prints). */
  requestId?: number;
  telegram: {
    chatId: string | null;
    /** How many messages the thread holds (all Anonymous prints of Telegram). */
    messageCount?: number;
    messages: Array<{ text: string; sender: string; timestamp: string; type: string; mediaUrl?: string }>
  } | null;
  included?: {
    sections: string[];
    fields: string[];
  };
};

interface Props {
  unitSystem?: UnitSystem;
  data: ExportData | null;
  exportDateISO: string;
}

// Paper sizes (design-system Phase 10): each text size class has a print role beside it
// (print-title, print-section, print-body, print-label, from styles/print.generated.css), which
// sets the size in points when the PDF is printed; the screen keeps its sizes.
const SectionHeader: React.FC<{ title: string }> = ({ title }) => (
  <div className="mt-6 mb-2 border-b border-border pb-1 break-after-avoid">
    <h3 className="text-xl print-section font-semibold">{title}</h3>
  </div>
);

/** One label and its value. A stored word drawn in the reader's language comes as the child. */
const Row: React.FC<{ label: string; value?: React.ReactNode; children?: React.ReactNode }> = ({ label, value, children }) => (
  <div className="flex text-sm print-body py-0.5">
    <span className="w-48 font-medium text-muted-foreground">{label}</span>
    <span className="flex-1">{children ?? value ?? '-'}</span>
  </div>
);

const ListItemLine: React.FC<{ item: ListItemRow; anon?: boolean }> = ({ item, anon }) => {
  const code = displayCode(item);
  const details = detailLine(item);
  // English prints where a row came from in small letters; another language keeps its own.
  const source = sourceLabel(item.source);
  const label = source ? (getLanguage() === "en" ? source.toLowerCase() : shown(source)) : null;
  // A row's note is free text that can name a person: Anonymous leaves it out.
  const note = anon ? null : item.note;
  return (
    <li>
      <span className="font-medium">{item.text}</span>
      {code ? ` (${code})` : ''}
      {details ? <>{' — '}<bdi>{details}</bdi></> : ''}
      {note ? <>{' — '}<bdi>{note}</bdi></> : ''}
      {label ? <span className="text-muted-foreground">{` [${label}]`}</span> : null}
    </li>
  );
};

/** One clinical list, printed from the rows. Inactive rows follow under their own heading. */
const ListSection: React.FC<{ kind: ListItemKind; items: ListItemRow[] | undefined; anon?: boolean }> = ({ kind, items, anon }) => {
  const copy = shownKindCopy(kind);
  if (!items) {
    return <div className="text-sm print-body text-muted-foreground">Not loaded.</div>;
  }
  const { active, inactive } = groupForKind(items, kind);
  const nkaOnly = kind === 'allergy' && active.length > 0 && active.every((i) => isNoKnownAllergies(i));
  return (
    <div className="flex flex-col gap-1">
      {active.length === 0 ? (
        <div className="text-sm print-body text-muted-foreground">{kind === 'allergy' ? 'No allergies recorded.' : copy.empty}</div>
      ) : nkaOnly ? (
        <div className="text-sm print-body font-medium">No known allergies</div>
      ) : (
        <ul className="list-disc list-inside text-sm print-body">
          {active.map((item) => (
            <ListItemLine key={item.id} item={item} anon={anon} />
          ))}
        </ul>
      )}
      {inactive.length > 0 && (
        <>
          <div className="text-xs print-label font-semibold text-muted-foreground mt-1">{copy.inactiveTitle}</div>
          <ul className="list-disc list-inside text-sm print-body text-muted-foreground">
            {inactive.map((item) => (
              <ListItemLine key={item.id} item={item} anon={anon} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
};

/**
 * One visit in the PDF: date, kind, status, reason; its vitals (BP as one reading, BMI worked
 * out) and lab results. Anonymous prints the date only and no staff names, reason or visit note.
 */
/** One prescription (an Rx order) in the PDF: date, prescriber (Full only), its drugs. */
const RxOrderBlock: React.FC<{ rx: any; anon: boolean; nested?: boolean; children?: React.ReactNode }> = ({ rx, anon, nested, children }) => (
  <div className={nested ? 'flex flex-col gap-0.5' : 'border border-border rounded p-2 break-inside-avoid'}>
    <div className="flex flex-wrap gap-x-3 text-xs print-label text-muted-foreground">
      {!anon && rx.prescribingDr && <span>Prescribing Dr: {rx.prescribingDr}</span>}
      {rx.prescribedDate && <span>{t("Date:")}{" "}<Clinical>{clinicalDateOr(new Date(rx.prescribedDate).toLocaleDateString(), new Date(rx.prescribedDate))}</Clinical></span>}
      {rx.validTill && <span>{t("Valid Till:")}{" "}<Clinical>{clinicalDateOr(new Date(rx.validTill).toLocaleDateString(), new Date(rx.validTill))}</Clinical></span>}
    </div>
    {/* the visit it belongs to ("Visit: 14 Dec 2026 · In person"), when there is one */}
    {children && <div className="text-xs print-label text-muted-foreground">{children}</div>}
    <ul className="list-disc list-inside text-sm print-body">
      {(rx.prescriptions || []).map((p: any, idx: number) => (
        <li key={`${rx.id || rx._id || rx.rxOrderId}-${idx}`}>
          <span className="font-medium"><Clinical>{p.medication}</Clinical></span>
          {p.dosage ? <>{' — '}<Clinical>{p.dosage}</Clinical></> : ''}
          {p.frequency ? <>{' — '}<bdi>{p.frequency}</bdi></> : ''}
          {p.diagnosis ? ` (${p.diagnosis})` : ''}
        </li>
      ))}
    </ul>
  </div>
);

const VisitBlock: React.FC<{ visit: ExportVisit; rx?: any[]; anon: boolean }> = ({ visit, rx = [], anon }) => (
  <div className="flex flex-col gap-1 rounded border border-border p-2 break-inside-avoid">
    <div className="flex flex-wrap justify-between gap-2 text-sm print-body">
      <span className="font-medium">
        {[visit.when, visit.classLabel, visit.reason].filter(Boolean).join(' · ')}
      </span>
      <span className="text-xs print-label text-muted-foreground">
        {[visit.statusLabel, visit.recordedBy].filter(Boolean).join(' · ')}
      </span>
    </div>
    {visit.note && <div className="whitespace-pre-wrap text-sm print-body text-muted-foreground">{visit.note}</div>}
    {visit.vitals.length === 0 && visit.labs.length === 0 ? (
      <div className="text-sm print-body text-muted-foreground">No vitals or lab results.</div>
    ) : (
      <div className="grid grid-cols-2 gap-4">
        <div>
          <div className="text-xs print-label font-semibold text-muted-foreground">Vitals</div>
          {visit.vitals.length === 0 ? (
            <div className="text-sm print-body text-muted-foreground">None</div>
          ) : (
            <ul className="text-sm print-body">
              {visit.vitals.map((v, i) => (
                <li key={i}>
                  <span className="text-muted-foreground">{`${v.label}: `}</span>
                  <span className="font-medium"><Clinical>{v.value}</Clinical></span>
                  {v.entered ? <span className="text-muted-foreground">{' (entered as '}<Clinical>{v.entered}</Clinical>{')'}</span> : null}
                  {v.flag ? ' (outside the usual range)' : ''}
                </li>
              ))}
              {visit.bmi != null && (
                <li>
                  <span className="text-muted-foreground">BMI (worked out): </span>
                  <span className="font-medium"><Clinical>{`${formatNumber(visit.bmi)} kg/m²`}</Clinical></span>
                </li>
              )}
            </ul>
          )}
        </div>
        <div>
          <div className="text-xs print-label font-semibold text-muted-foreground">Lab results</div>
          {visit.labs.length === 0 ? (
            <div className="text-sm print-body text-muted-foreground">None</div>
          ) : (
            <ul className="text-sm print-body">
              {visit.labs.map((l, i) => (
                <li key={i}>
                  <span className="text-muted-foreground">{`${l.label}: `}</span>
                  <span className="font-medium"><Clinical>{l.value}</Clinical></span>
                  {l.range ? <span className="text-muted-foreground">{` (range ${l.range})`}</span> : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    )}
    {rx.length > 0 && (
      <div>
        <div className="text-xs print-label font-semibold text-muted-foreground">Prescriptions</div>
        <div className="flex flex-col gap-1">
          {rx.map((r) => (
            <RxOrderBlock key={r.id || r._id || r.rxOrderId} rx={r} anon={anon} nested />
          ))}
        </div>
      </div>
    )}
  </div>
);

const LIST_SECTIONS: Array<{ key: ExportSectionKey; kind: ListItemKind }> = [
  { key: 'problems', kind: 'problem' },
  { key: 'surgeries', kind: 'surgery' },
  { key: 'familyHistory', kind: 'family_history' },
  { key: 'allergies', kind: 'allergy' },
  { key: 'medicines', kind: 'medication' },
];

export const ExportPatientChartView: React.FC<Props> = ({ data, exportDateISO, unitSystem = 'metric' }) => {
  const org = useOrg();
  // Heights, weights and temperatures print in the exporter's units (passed in by the chart),
  // with the value as entered beside a converted one (paper has no hover, Q74).
  if (!data || !data.patient) {
    return (
      <div className="p-6">
        <h2 className="text-lg print-section font-semibold">Preparing export…</h2>
      </div>
    );
  }

  const patient = data.patient;
  const anon = data.mode === 'anon';
  const patientName = `${patient.firstName || ''} ${patient.lastName || ''}`.trim() || 'Patient';
  const headerTitle = t("{patientName} — Chart Export", { patientName });
  // The print frame's own page has no language or direction: the printed part carries them.
  const reader = currentI18n();
  // The record number identifies the patient, so the anonymous export leaves it out.
  const recordNumber = anon ? '' : formatMrn(patient.mrn);

  const includedSections = Array.isArray(data.included?.sections) && data.included!.sections.length > 0 ? data.included!.sections : DEFAULT_EXPORT_SECTIONS;
  const includedFields = Array.isArray(data.included?.fields) && data.included!.fields.length > 0 ? data.included!.fields : DEFAULT_EXPORT_FIELDS;
  const hasSection = (key: string) => includedSections.includes(key);
  const hasField = (key: string) => includedFields.includes(key);
  // Prescriptions print under their visit when that visit is printed, the rest under
  // Prescriptions (Q125).
  const printedVisits = hasSection('visits') && data.visits
    ? visitsForExport(data.visits.encounters, data.visits.observations, anon ? 'anon' : 'full', unitSystem)
    : null;
  const rxOrders = hasSection('rxOrders') ? data.rxOrders ?? [] : [];
  const rxSplit = splitPrescriptionsForExport(rxOrders, printedVisits ? new Set(printedVisits.map((v) => v.id)) : null);

  return (
    <div
      className="p-6 bg-background text-foreground print-paper"
      lang={reader.lang}
      dir={reader.dir}
      // Right to left: every line starts on the right, as on screen (a value in Latin letters
      // would otherwise sit at the far left, away from its label). The page rule that does
      // this on screen hangs on <html dir>, which the print frame does not have.
      style={reader.dir === "rtl" ? { textAlign: "right" } : undefined}
      data-export-request={data.requestId != null ? String(data.requestId) : undefined}
      data-export-mode={data.mode === 'anon' ? 'anon' : 'full'}
    >
      {/* Logo */}
      <div className="mb-4">
        <div className="flex items-center gap-3">
          <OrgLogo size={48} className="h-12 w-12" />
          {org.name && <span className="text-lg print-section font-semibold">{org.name}</span>}
        </div>
      </div>
      {/* Header */}
      <div className="mb-4">
        <h1 className="text-2xl print-title font-bold">{headerTitle}</h1>
        {recordNumber && <div className="text-sm print-body">{'Record no. '}<Clinical>{recordNumber}</Clinical></div>}
        <div className="text-sm print-body text-muted-foreground">{t("Export date:")}{" "}{clinicalDateOr(new Date(exportDateISO).toLocaleString(), new Date(exportDateISO), "dateTime")}</div>
      </div>

      {/* Patient Details */}
      {hasSection('patient') && (
        <>
          <SectionHeader title="Patient Details" />
          <div>
            {hasField('name') && <Row label={t("Name")} value={patientName} />}
            {hasField('dob') && (patient.dob || !patient.birthYear) && <Row label="DOB" value={(patient.dob ? clinicalDateOr(formatDob(patient.dob, undefined, { year: 'numeric', month: 'numeric', day: 'numeric' }), dobToDateOnly(patient.dob)) : '') || undefined} />}
            {hasField('dob') && !patient.dob && patient.birthYear && <Row label="Birth year" value={String(patient.birthYear)} />}
            {hasField('phone') && <Row label="Phone" value={patient.phone ? `+${String(patient.phone.countryCode ?? '').replace(/^\+/, '')} ${patient.phone.phoneNumber}` : undefined} />}
            {hasField('city') && <Row label="City" value={patient.city} />}
            {hasField('country') && <Row label="Country" value={patient.country} />}
            {hasField('language') && <Row label="Language">{shown(patient.language)}</Row>}
            {hasField('hospital') && <Row label="Hospital" value={patient.hospital} />}
            {hasField('priority') && <Row label="Priority">{shown(patient.priority)}</Row>}
            {hasField('status') && <Row label="Status">{shown(patient.status)}</Row>}
            {hasField('chiefComplaint') && <Row label="Chief Complaint" value={patient.chiefComplaint} />}
            {hasField('diagnosis') && <Row label="Diagnosis" value={patient.diagnosis} />}
            {hasField('icd10') && <Row label="ICD10" value={patient.icd10} />}
            {hasField('email') && <Row label="Email" value={patient.email} />}
          </div>
        </>
      )}

      {/* Clinical lists, printed from the rows */}
      {LIST_SECTIONS.filter(({ key }) => hasSection(key)).map(({ key, kind }) => (
        <React.Fragment key={key}>
          <SectionHeader title={shown(EXPORT_SECTION_LABELS[key])} />
          <ListSection kind={kind} items={data.listItems} anon={anon} />
        </React.Fragment>
      ))}

      {/* Specialties */}
      {hasSection('specialties') && (
        <>
          <SectionHeader title="Specialties" />
          <div>
            {Array.isArray(patient.specialties) && patient.specialties.length > 0 ? (
            <ul className="list-disc list-inside text-sm print-body">
              {patient.specialties.map((s: string, idx: number) => (
                <li key={`${s}-${idx}`}>{s}</li>
              ))}
            </ul>
          ) : (
            <div className="text-sm print-body text-muted-foreground">No specialties listed.</div>
          )}
          </div>
        </>
      )}

      {/* Visits, vitals and labs */}
      {hasSection('visits') && (
        <>
          <SectionHeader title={shown(EXPORT_SECTION_LABELS.visits)} />
          {!data.visits ? (
            <div className="text-sm print-body text-muted-foreground">Not loaded.</div>
          ) : (() => {
            const visits = printedVisits ?? [];
            // Patient Info's typed BMI beside the worked-out one, as on the chart (Q75).
            const bmi = bmiLineForExport(patient.bmi, data.visits.encounters, data.visits.observations);
            return (
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap gap-x-4 text-sm print-body">
                  <span>
                    <span className="text-muted-foreground">BMI (typed): </span>
                    <span className="font-medium">{bmi.typed}</span>
                  </span>
                  <span>
                    <span className="text-muted-foreground">BMI (worked out): </span>
                    <span className="font-medium">{bmi.workedOut}</span>
                  </span>
                </div>
                {visits.length === 0 ? (
                  <div className="text-sm print-body text-muted-foreground">No visits recorded.</div>
                ) : (
                  visits.map((v) => <VisitBlock key={v.id} visit={v} rx={rxSplit.byVisit.get(v.id)} anon={anon} />)
                )}
              </div>
            );
          })()}
        </>
      )}

      {/* Notes: finished notes, newest first (drafts never reach the export) */}
      {hasSection('notes') && (
        <>
          <SectionHeader title="Notes" />
          <div className="flex flex-col gap-2">
            {(data.notes ?? []).length === 0 && (
              <div className="text-sm print-body text-muted-foreground">No notes.</div>
            )}
            {(data.notes ?? []).map((n) => {
              const visitTag = data.visits ? noteVisitForExport(data.visits.encounters, n.encounterId) : null;
              return (
              <div key={n.id} className="flex flex-col gap-1 border border-border rounded p-2 break-inside-avoid">
                <div className="flex flex-wrap justify-between gap-2 text-xs print-label text-muted-foreground">
                  <span className="font-medium text-foreground">{[shown(n.title), anon ? null : n.author].filter(Boolean).join(' · ')}</span>
                  <span>{n.date ? (anon ? clinicalDateOr(new Date(n.date).toLocaleDateString(), new Date(n.date)) : clinicalDateOr(new Date(n.date).toLocaleString(), new Date(n.date), "dateTime")) : ''}</span>
                </div>
                {visitTag && <div className="text-xs print-label text-muted-foreground">{visitTag}</div>}
                {!anon && n.attending && <div className="text-xs print-label text-muted-foreground">{`Attending physician: ${n.attending}`}</div>}
                {n.notice && <div className="text-xs print-label italic text-muted-foreground">{shown(n.notice)}</div>}
                {n.sections.length === 0 ? (
                  <div className="text-sm print-body text-muted-foreground">(No content)</div>
                ) : (
                  n.sections.map((s, idx) => (
                    <div key={`${n.id}-${idx}`}>
                      <div className="text-xs print-label font-semibold text-muted-foreground">{shown(s.heading)}</div>
                      <div className="text-sm print-body text-foreground whitespace-pre-wrap">{s.text}</div>
                    </div>
                  ))
                )}
              </div>
              );
            })}
          </div>
        </>
      )}

      {/* Med Orders */}
      {hasSection('medOrders') && (
        <>
          <SectionHeader title="Medication Orders" />
          <div className="flex flex-col gap-2">
            {data.medOrders.length === 0 && <div className="text-sm print-body text-muted-foreground">No medication orders.</div>}
            {data.medOrders.map((order: any) => (
              <div key={order.id || order._id} className="border border-border rounded p-2 break-inside-avoid">
                <div className="flex flex-wrap gap-x-3 text-xs print-label text-muted-foreground">
                  {!anon && <span>Prescribing Dr: {order.prescribingDr}</span>}
                  {order.orderDate && <span>{t("Date:")}{" "}{clinicalDateOr(new Date(order.orderDate).toLocaleDateString(), new Date(order.orderDate))}</span>}
                </div>
                <ul className="list-disc list-inside text-sm print-body">
                  {(order.medications || []).map((m: any, idx: number) => (
                    <li key={`${order.id || order._id}-${idx}`}>
                      <span className="font-medium"><Clinical>{m.medication}</Clinical></span>
                      {m.dosage ? <>{' — '}<Clinical>{m.dosage}</Clinical></> : ''}
                      {m.frequency ? <>{' — '}<bdi>{m.frequency}</bdi></> : ''}
                      {m.diagnosis ? ` (${m.diagnosis})` : ''}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Prescriptions not printed under a visit (Q125) */}
      {hasSection('rxOrders') && (
        <>
          <SectionHeader title={shown(EXPORT_SECTION_LABELS.rxOrders)} />
          <div className="flex flex-col gap-2">
            {rxOrders.length === 0 && <div className="text-sm print-body text-muted-foreground">No prescriptions.</div>}
            {rxOrders.length > 0 && rxSplit.rest.length === 0 && (
              <div className="text-sm print-body text-muted-foreground">All prescriptions are listed under their visits.</div>
            )}
            {rxSplit.rest.map((rx: any) => (
              <RxOrderBlock key={rx.id || rx._id || rx.rxOrderId} rx={rx} anon={anon}>
                {data.visits ? noteVisitForExport(data.visits.encounters, rx.encounterId) : null}
              </RxOrderBlock>
            ))}
          </div>
        </>
      )}

      {/* Telegram Messages */}
      {hasSection('telegram') && (
        <>
          <SectionHeader title="Telegram Messages" />
          <div className="flex flex-col gap-2">
            {!data.telegram && <div className="text-sm print-body text-muted-foreground">No linked Telegram thread.</div>}
            {data.telegram && anon && (() => {
              // Anonymous: a count only. Messages and the chat ID can identify the patient.
              const count = data.telegram.messageCount ?? data.telegram.messages.length;
              return (
                <div className="text-sm print-body text-muted-foreground">
                  {count === 0 ? t("No messages.") : plural(count, { one: "# Telegram message (not shown in the anonymous PDF).", other: "# Telegram messages (not shown in the anonymous PDF)." })}
                </div>
              );
            })()}
            {data.telegram && !anon && (
              <div>
                <div className="text-xs print-label text-muted-foreground mb-1">{t("Chat ID:")}{" "}{data.telegram.chatId || t("N/A")}</div>
                <div className="flex flex-col gap-1">
                  {data.telegram.messages.length === 0 && (
                    <div className="text-sm print-body text-muted-foreground">No messages.</div>
                  )}
                  {data.telegram.messages.map((m, idx) => (
                    <div key={`${m.timestamp}-${idx}`} className="border border-border rounded p-2 break-inside-avoid">
                      <div className="text-xs print-label text-muted-foreground flex justify-between">
                        <span>{m.sender}</span>
                        <span>{clinicalDateOr(new Date(m.timestamp).toLocaleString(), new Date(m.timestamp), "dateTime")}</span>
                      </div>
                      <div className="text-sm print-body text-foreground whitespace-pre-wrap">{m.text || (m.mediaUrl ? '(media)' : '')}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {/* Additional Details */}
      {hasSection('additional') && (
        <>
          <SectionHeader title="Additional Details" />
          <div>
            {hasField('genderPreference') && <Row label="Gender Preference" value={patient.genderPreference} />}
            {hasField('previouslyRegistered') && <Row label="Previously Registered" value={patient.previouslyRegistered} />}
            {hasField('baselineAmbu') && <Row label="Baseline Ambulatory" value={patient.baselineAmbu} />}
            {hasField('occupation') && <Row label="Occupation" value={patient.occupation} />}
            {hasField('smokeCount') && <Row label="Smoke Count" value={patient.smokeCount} />}
            {hasField('drinkCount') && <Row label="Drink Count" value={patient.drinkCount} />}
            {hasField('otherDrugs') && <Row label="Other Drugs" value={patient.otherDrugs} />}
            {/* Staff (coordinator, who triaged, the lead doctor) are left out of the anonymous PDF. */}
            {!anon && hasField('coordinatorId') && <Row label={t("Coordinator")} value={patient.coordinatorId ? String(patient.coordinatorId) : undefined} />}
            {!anon && hasField('triagedBy') && <Row label="Triaged By" value={patient.triagedBy ? `${patient.triagedBy.firstName || ''} ${patient.triagedBy.lastName || ''}`.trim() : undefined} />}
            {!anon && hasField('careTeam') && <Row label="Doctor" value={(() => { const lead = patient.careTeam?.find((m: any) => m.isLead && m.role === 'surgeon'); return lead ? `${lead.firstName || ''} ${lead.lastName || ''}`.trim() : undefined; })()} />}
          </div>
        </>
      )}
    </div>
  );
};

export default ExportPatientChartView;
