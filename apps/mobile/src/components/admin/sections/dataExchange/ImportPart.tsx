// apps/mobile/src/components/admin/sections/dataExchange/ImportPart.tsx
//
// The Import part of the phone's Data Exchange section (admin parity M6f), after the web's
// ImportPanel: choose a FHIR file from Files → upload with progress (refused over the route's
// limit before it is sent) → preview → decide possible duplicates → Import → progress →
// report → Undo (asks first). A pull from OpenEMR goes through the same preview and report.

import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { AlertTriangle, Check, ChevronDown, ChevronRight, FileUp } from 'lucide-react-native';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { borderRadius, spacing } from '../../../../utils/theme';
import { Button } from '../../../ui/Button';
import { ConfirmDialog } from '../../shared/ConfirmDialog';
import {
  IMPORT_LIMIT_LINE,
  countsLine,
  formatBytes,
  importAddedNothing,
  importOutcome,
  isSteppable,
  largeImportWarning,
  mergedKeptNote,
  mergedSummary,
  missionLine,
  previewLine,
  reportRows,
  undoSummary,
  uploadProgressText,
  type JobView,
  type PossibleDuplicate,
} from '../../../../utils/admin/dataExchange';
import type { DataExchangeViewModel, DuplicateDecision } from '../../../../viewModels/admin/useDataExchangeViewModel';
import { Part, ReportCards, StatusBadge, formatWhen, partStyles as s } from './parts';

export function ImportPart({ vm }: { vm: DataExchangeViewModel }) {
  const job = vm.currentImport;
  const pulling = job?.kind === 'pull';
  const ended = job && !isSteppable(job) && job.status !== 'awaiting_confirmation';
  return (
    <Part
      title={pulling ? 'Pull from OpenEMR' : 'Import a file'}
      description={
        pulling
          ? 'Records from the connected OpenEMR. You see what will happen before anything is saved.'
          : 'A FHIR file from OpenEMR or another system: a Bundle (.json), NDJSON (.ndjson or .ndjson.gz), or a zip of NDJSON files. You see what will happen before anything is saved.'
      }
      actions={
        ended ? (
          <Button variant="outline" size="sm" onPress={vm.newImport} testID="dx-import-new">
            {job.kind === 'pull' ? 'Import a file' : 'Import another file'}
          </Button>
        ) : null
      }
      testID="dx-import"
    >
      {job ? <ImportRun vm={vm} job={job} /> : <ChooseFile vm={vm} />}
    </Part>
  );
}

export function MissionPicker({
  vm,
  label,
}: {
  vm: Pick<DataExchangeViewModel, 'missionId' | 'setMissionId' | 'missions' | 'missionsLoading' | 'demo'>;
  label: string;
}) {
  const colors = useThemeColors();
  const [open, setOpen] = useState(false);
  const chosen = vm.missions.find(m => m.id === vm.missionId);
  const Chevron = open ? ChevronDown : ChevronRight;
  const options = [{ id: null as string | null, name: 'None' }, ...vm.missions.map(m => ({ id: m.id as string | null, name: m.name }))];
  return (
    <View style={s.stack}>
      <TouchableOpacity
        style={styles.pickerRow}
        onPress={() => setOpen(o => !o)}
        disabled={vm.missionsLoading || vm.demo}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${label}: ${chosen?.name ?? 'None'}`}
        testID="dx-mission-toggle"
      >
        <Chevron size={16} color={colors.text} />
        <Text style={[s.label, styles.flex, { color: colors.text }]}>{label}</Text>
        <Text style={[s.caption, { color: colors.textSecondary }]}>{chosen?.name ?? 'None'}</Text>
      </TouchableOpacity>
      {open
        ? options.map(option => {
            const selected = (option.id ?? null) === (vm.missionId ?? null);
            return (
              <TouchableOpacity
                key={option.id ?? 'none'}
                style={[styles.option, { borderColor: selected ? colors.text : colors.border }]}
                onPress={() => {
                  vm.setMissionId(option.id);
                  setOpen(false);
                }}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                testID={`dx-mission-${option.id ?? 'none'}`}
              >
                <Text style={[s.body, styles.flex, { color: colors.text }]}>{option.name}</Text>
                {selected ? <Check size={16} color={colors.text} /> : null}
              </TouchableOpacity>
            );
          })
        : null}
    </View>
  );
}

function ChooseFile({ vm }: { vm: DataExchangeViewModel }) {
  const colors = useThemeColors();
  const upload = vm.upload;
  if (upload) {
    const total = upload.total || upload.file.size || 0;
    const percent = total > 0 ? Math.min(100, Math.floor((upload.sent / total) * 100)) : 0;
    return (
      <View style={s.stack} testID="dx-upload-progress">
        <Text style={[s.bodyStrong, { color: colors.text }]}>{upload.file.name}</Text>
        <View style={[styles.track, { backgroundColor: colors.border }]}>
          <View style={[styles.fill, { width: `${percent}%`, backgroundColor: colors.text }]} />
        </View>
        <Text style={[s.caption, { color: colors.textSecondary }]} accessibilityLiveRegion="polite">
          {uploadProgressText(upload.sent, total)}
        </Text>
        <View style={s.row}>
          <Button variant="outline" size="sm" onPress={vm.cancelUpload} testID="dx-upload-cancel">
            Stop upload
          </Button>
        </View>
      </View>
    );
  }
  return (
    <View style={s.stack}>
      <View style={s.row}>
        <Button
          variant="outline"
          size="sm"
          leftIcon={FileUp}
          onPress={() => void vm.chooseFile()}
          disabled={vm.demo}
          testID="dx-choose-file"
        >
          {vm.picked ? 'Choose another file' : 'Choose a file'}
        </Button>
      </View>
      <Text style={[s.caption, { color: colors.textSecondary }]}>{IMPORT_LIMIT_LINE}</Text>
      {vm.picked && !vm.pickProblem ? (
        <Text style={[s.body, { color: colors.text }]} testID="dx-picked">
          {vm.picked.size != null ? `${vm.picked.name} · ${formatBytes(vm.picked.size)}` : vm.picked.name}
        </Text>
      ) : null}
      {vm.pickProblem ? (
        <Text style={[s.body, { color: colors.errorText }]} accessibilityRole="alert" testID="dx-pick-problem">
          {vm.pickProblem}
        </Text>
      ) : null}
      <MissionPicker vm={vm} label="Mission for imported patients (optional)" />
      <View style={s.row}>
        <Button
          variant="primary"
          onPress={() => void vm.startUpload()}
          disabled={!vm.picked || !!vm.pickProblem || vm.demo}
          testID="dx-upload"
        >
          Upload and preview
        </Button>
      </View>
    </View>
  );
}

function RunHeader({ vm, job }: { vm: DataExchangeViewModel; job: JobView }) {
  const colors = useThemeColors();
  const status = vm.statusFor(job);
  return (
    <View style={styles.header}>
      <View style={s.row}>
        <StatusBadge status={status} spinning />
        <Text style={[s.bodyStrong, styles.shrink, { color: colors.text }]} numberOfLines={2}>
          {job.fileName ?? (job.kind === 'pull' ? 'Pull from OpenEMR' : 'Uploaded file')}
        </Text>
        {job.fileSize != null ? (
          <Text style={[s.caption, { color: colors.textSecondary }]}>{formatBytes(job.fileSize)}</Text>
        ) : null}
      </View>
      <Text style={[s.caption, { color: colors.textSecondary }]}>
        {`Started ${formatWhen(job.createdAt)}`}
        {job.createdByName ? ` by ${job.createdByName}` : ''}
        {job.finishedAt ? ` · finished ${formatWhen(job.finishedAt)}` : ''}
      </Text>
      {status.detail ? (
        <Text style={[s.body, { color: status.tone === 'bad' ? colors.errorText : colors.textSecondary }]}>
          {status.detail}
        </Text>
      ) : null}
      {status.paused && status.tone === 'bad' ? (
        <View style={s.row}>
          <Button variant="outline" size="sm" onPress={() => vm.resume(job.id)} testID="dx-import-retry">
            Try again
          </Button>
        </View>
      ) : null}
    </View>
  );
}

function ImportRun({ vm, job }: { vm: DataExchangeViewModel; job: JobView }) {
  const colors = useThemeColors();
  const [undoOpen, setUndoOpen] = useState(false);

  if (isSteppable(job)) {
    const progress = countsLine(job.counts);
    return (
      <View style={s.stack}>
        <RunHeader vm={vm} job={job} />
        <Text style={[s.body, { color: colors.text }]}>
          {job.status === 'applying'
            ? progress
              ? `Saved so far: ${progress}`
              : 'Saving…'
            : job.kind === 'pull'
              ? 'Fetching records from OpenEMR and comparing them with the charts here. Nothing is saved yet.'
              : 'Reading the file and comparing it with the charts here. Nothing is saved yet.'}
        </Text>
        {job.status !== 'applying' ? (
          <View style={s.row}>
            <Button
              variant="outline"
              size="sm"
              onPress={() => void vm.cancel(job.id)}
              disabled={vm.acting === 'cancel' || vm.demo}
              testID="dx-import-cancel"
            >
              Cancel
            </Button>
          </View>
        ) : null}
      </View>
    );
  }

  if (job.status === 'awaiting_confirmation') return <Preview vm={vm} job={job} />;

  if (job.status === 'done') {
    const merged = mergedSummary(job.report);
    return (
      <View style={s.stack}>
        <RunHeader vm={vm} job={job} />
        <Text style={[s.label, { color: colors.text }]}>What the import did</Text>
        <Text style={[s.body, { color: colors.text }]} testID="dx-import-outcome">{`${importOutcome(job.report)}.`}</Text>
        {merged ? <Text style={[s.body, { color: colors.text }]}>{`${merged}.`}</Text> : null}
        <ReportCards report={job.report} mode="result" />
        {!importAddedNothing(job.report) ? (
          <View style={s.row}>
            <Button
              variant="outline"
              onPress={() => setUndoOpen(true)}
              loading={vm.acting === 'undo'}
              disabled={vm.acting === 'undo' || vm.demo}
              testID="dx-undo"
            >
              Undo this import
            </Button>
          </View>
        ) : null}
        <ConfirmDialog
          visible={undoOpen}
          title="Undo this import?"
          message="Patients and records this import added are removed. Anything someone has edited since is kept, and the report says what was kept."
          variant="danger"
          confirmLabel="Undo import"
          onConfirm={() => {
            setUndoOpen(false);
            void vm.undo(job.id);
          }}
          onCancel={() => setUndoOpen(false)}
        />
      </View>
    );
  }

  if (job.status === 'undone') {
    const undo = undoSummary(job.report);
    const removed = undo ? countsLine(undo.removed) : '';
    const keptChart = mergedKeptNote(job.report);
    return (
      <View style={s.stack}>
        <RunHeader vm={vm} job={job} />
        <Text style={[s.body, { color: colors.text }]} testID="dx-undone">
          {removed ? `Removed: ${removed}` : 'Nothing was left to remove.'}
        </Text>
        {keptChart ? <Text style={[s.body, { color: colors.text }]}>{keptChart}</Text> : null}
        {undo && undo.kept.length > 0 ? (
          <View style={s.stack}>
            <Text style={[s.label, { color: colors.text }]}>Kept</Text>
            {undo.kept.map((k, i) => (
              <Text key={`${k.code}-${i}`} style={[s.caption, { color: colors.textSecondary }]}>
                {`${k.message} (${k.count})`}
              </Text>
            ))}
          </View>
        ) : null}
      </View>
    );
  }

  if (job.status === 'cancelled') {
    return (
      <View style={s.stack}>
        <RunHeader vm={vm} job={job} />
        <Text style={[s.body, { color: colors.text }]}>Cancelled before importing. Nothing was saved.</Text>
      </View>
    );
  }

  return (
    <View style={s.stack}>
      <RunHeader vm={vm} job={job} />
      {job.report ? <ReportCards report={job.report} mode="result" /> : null}
    </View>
  );
}

function Preview({ vm, job }: { vm: DataExchangeViewModel; job: JobView }) {
  const colors = useThemeColors();
  const rows = reportRows(job.report);
  const newPatients = rows.find(r => r.resourceType === 'Patient')?.new ?? 0;
  const duplicates = job.report?.possibleDuplicates ?? [];
  const warning = largeImportWarning(newPatients);
  const line = previewLine(job.report);

  return (
    <View style={s.stack} testID="dx-preview">
      <RunHeader vm={vm} job={job} />
      <Text style={[s.label, { color: colors.text }]}>What will happen</Text>
      {line ? <Text style={[s.body, { color: colors.textSecondary }]}>{line}</Text> : null}
      {!vm.missionsLoading ? (
        <Text style={[s.body, { color: colors.textSecondary }]}>{missionLine(job.missionId, vm.missions, job.kind)}</Text>
      ) : null}
      <ReportCards report={job.report} mode="preview" />

      {warning ? (
        <View
          style={[styles.warning, { borderColor: colors.warning, backgroundColor: colors.backgroundSecondary }]}
          accessibilityRole={warning.strongLine ? 'alert' : undefined}
        >
          <AlertTriangle size={16} color={colors.warningText} />
          <View style={styles.flex}>
            {warning.strongLine ? <Text style={[s.bodyStrong, { color: colors.text }]}>{warning.strongLine}</Text> : null}
            <Text style={[s.body, { color: colors.text }]}>{warning.line}</Text>
          </View>
        </View>
      ) : null}

      {duplicates.length > 0 ? (
        <View style={s.stack}>
          <Text style={[s.label, { color: colors.text }]}>Possible duplicates</Text>
          <Text style={[s.body, { color: colors.textSecondary }]}>
            These patients have the same name and date of birth as a chart already here. Nothing merges unless you
            choose it.
          </Text>
          {duplicates.map((d, i) => (
            <DuplicateRow
              key={d.incomingKey}
              index={i}
              dup={d}
              value={vm.decisions[d.incomingKey] ?? 'new'}
              onChange={v => vm.setDecision(d.incomingKey, v)}
              disabled={vm.demo}
            />
          ))}
        </View>
      ) : null}

      {job.handedOver ? (
        <Text style={[s.body, { color: colors.textSecondary }]} testID="dx-handed-over">
          Left for another admin: the other admins got a notice. Any admin can still decide here.
        </Text>
      ) : null}

      <View style={s.row}>
        <Button
          variant="primary"
          onPress={() => void vm.confirm(job)}
          loading={vm.acting === 'confirm'}
          disabled={!!vm.acting || vm.demo}
          testID="dx-confirm"
        >
          Import
        </Button>
        <Button
          variant="outline"
          onPress={() => void vm.cancel(job.id)}
          disabled={!!vm.acting || vm.demo}
          testID="dx-preview-cancel"
        >
          Cancel
        </Button>
      </View>
      {!job.handedOver ? (
        <View style={s.row}>
          <Button
            variant="ghost"
            size="sm"
            onPress={() => void vm.handOver(job.id)}
            loading={vm.acting === 'handOver'}
            disabled={!!vm.acting || vm.demo}
            accessibilityHint="Keeps this run waiting and sends the other admins a notice to decide it"
            testID="dx-hand-over"
          >
            Leave for another admin
          </Button>
        </View>
      ) : null}
    </View>
  );
}

function DuplicateRow({
  index,
  dup,
  value,
  onChange,
  disabled,
}: {
  index: number;
  dup: PossibleDuplicate;
  value: DuplicateDecision;
  onChange: (v: DuplicateDecision) => void;
  disabled: boolean;
}) {
  const colors = useThemeColors();
  const choices: Array<{ v: DuplicateDecision; label: string }> = [
    { v: 'new', label: 'Different person: make a new chart' },
    { v: 'merge', label: 'Same person: add to the existing chart' },
  ];
  return (
    <View style={[styles.dup, { borderColor: colors.border }]} testID={`dx-dup-${index}`}>
      <Text style={[s.body, { color: colors.text }]}>
        <Text style={s.bodyStrong}>{dup.incomingLabel ?? `Patient ${index + 1} in the file`}</Text>
        {` matches ${dup.existingLabel ?? 'the existing chart'}`}
      </Text>
      {choices.map(choice => {
        const selected = value === choice.v;
        return (
          <TouchableOpacity
            key={choice.v}
            style={styles.choice}
            onPress={() => onChange(choice.v)}
            disabled={disabled}
            accessibilityRole="radio"
            accessibilityState={{ selected, disabled }}
            accessibilityLabel={choice.label}
            testID={`dx-dup-${index}-${choice.v}`}
          >
            <View style={[styles.radio, { borderColor: colors.text }]}>
              {selected ? <View style={[styles.radioDot, { backgroundColor: colors.text }]} /> : null}
            </View>
            <Text style={[s.body, styles.flex, { color: colors.text }]}>{choice.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  header: { gap: spacing.xs },
  pickerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 44 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    minHeight: 44,
  },
  track: { height: 6, borderRadius: borderRadius.full, overflow: 'hidden' },
  fill: { height: 6 },
  warning: {
    flexDirection: 'row',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
  },
  dup: { borderWidth: 1, borderRadius: borderRadius.md, padding: spacing.sm, gap: spacing.xs },
  choice: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
});
