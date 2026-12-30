// apps/mobile/src/components/admin/sections/dataExchange/DataExchangeView.tsx
//
// Admin → Data Exchange on the phone (admin parity M6f), after the web section: the OpenEMR
// connection (status and Pull; connecting, signing in and sending stay on the web, D5), export
// of every chart with each file to the share sheet, import of a FHIR file from Files, past runs
// and the people named in imported files. Same routes and rules as the web.
//
// Runs move forward only while this section is open and the app is in front: the phone keeps
// calling /step and says so at the top. There is no runner on the server.
// On a demo the runs and files can be looked at, nothing started or changed (the server's demo
// policy refuses those anyway).

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Download, Lock } from 'lucide-react-native';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { spacing } from '../../../../utils/theme';
import { Button } from '../../../ui/Button';
import { WebOnlyPartRow } from '../../shared/WebOnlyPartRow';
import { DEMO_BLOCKED_MESSAGE } from '../../../../utils/demoBlocked';
import {
  EXPORT_FILES_LINE,
  KEEP_OPEN_LINE,
  commandLineLabel,
  compareTypes,
  connectionLines,
  countsLine,
  isSteppable,
  kindLabel,
  runSummary,
  sendRunSummary,
  sourceLabel,
  typeLabel,
} from '../../../../utils/admin/dataExchange';
import {
  useDataExchangeViewModel,
  type DataExchangeViewModel,
} from '../../../../viewModels/admin/useDataExchangeViewModel';
import { ImportPart, MissionPicker } from './ImportPart';
import { Part, StatusBadge, formatWhen, partStyles as s } from './parts';

export default function DataExchangeView({ demo = false }: { demo?: boolean }) {
  const colors = useThemeColors();
  const vm = useDataExchangeViewModel({ demo });

  return (
    <View style={styles.container} testID="admin-data-exchange">
      <Text style={[s.body, { color: colors.textSecondary }]}>
        Move charts in and out as FHIR files, the format OpenEMR and many other systems read, or pull patients from
        your OpenEMR.
      </Text>
      {vm.moving ? (
        <Text style={[s.bodyStrong, { color: colors.text }]} accessibilityRole="alert" testID="dx-keep-open">
          {KEEP_OPEN_LINE}
        </Text>
      ) : null}
      {demo ? (
        <View style={s.row} testID="dx-demo-note">
          <Lock size={16} color={colors.textSecondary} />
          <Text style={[s.body, styles.flex, { color: colors.textSecondary }]}>
            {`${DEMO_BLOCKED_MESSAGE}: runs can be looked at here, not started or changed.`}
          </Text>
        </View>
      ) : null}
      <OpenEmrPart vm={vm} />
      <ExportPart vm={vm} />
      <ImportPart vm={vm} />
      <PastRunsPart vm={vm} />
      <PeoplePart vm={vm} />
      <WebOnlyPartRow part="data-exchange/api-access" title="API clients and command-line keys" testID="dx-web-api" />
    </View>
  );
}

function OpenEmrPart({ vm }: { vm: DataExchangeViewModel }) {
  const colors = useThemeColors();
  const info = connectionLines(vm.connection);
  const connected = !!vm.connection?.connection;
  return (
    <Part title={vm.connection ? info.title : 'OpenEMR'} testID="dx-openemr">
      {vm.connectionError && !vm.connection ? (
        <Text style={[s.body, { color: colors.errorText }]}>{vm.connectionError}</Text>
      ) : null}
      {!vm.connection && !vm.connectionError ? (
        <Text style={[s.body, { color: colors.textSecondary }]}>Loading…</Text>
      ) : null}
      {info.lines.map(line => (
        <Text key={line} style={[s.body, { color: colors.textSecondary }]}>
          {line}
        </Text>
      ))}
      {connected && info.canPull ? (
        <>
          <MissionPicker vm={vm} label="Mission for new patients (optional)" />
          <View style={s.row}>
            <Button
              variant="outline"
              onPress={() => void vm.startPull()}
              loading={vm.acting === 'pull'}
              disabled={!!vm.acting || vm.demo || !!(vm.currentImport && isSteppable(vm.currentImport))}
              testID="dx-pull"
            >
              Pull from OpenEMR
            </Button>
          </View>
        </>
      ) : null}
      <WebOnlyPartRow
        part="data-exchange/openemr-sign-in"
        title={connected ? 'Sign in to OpenEMR on the web first' : 'Connect OpenEMR on the web'}
        testID="dx-web-sign-in"
      />
      {connected ? <WebOnlyPartRow part="data-exchange/send" title="Send patients to OpenEMR" testID="dx-web-send" /> : null}
    </Part>
  );
}

function ExportPart({ vm }: { vm: DataExchangeViewModel }) {
  const colors = useThemeColors();
  const job = vm.latestExport;
  const running = !!job && isSteppable(job);
  const status = job ? vm.statusFor(job) : null;
  const files = [...(job?.report?.files ?? [])].sort((a, b) => compareTypes(a.resourceType, b.resourceType));
  const progress = job ? countsLine(job.counts) : '';
  const notes = job?.report?.notes ?? [];

  return (
    <Part
      title="Export all charts"
      description="Every chart as FHIR files, one file per record type (NDJSON). The files hold patient data: keep them as safe as paper charts, and delete them when you are done."
      actions={
        !running ? (
          <Button
            variant="primary"
            size="sm"
            onPress={() => void vm.startExport()}
            loading={vm.exportStarting}
            disabled={vm.exportStarting || vm.demo}
            testID="dx-export"
          >
            {job ? 'Export again' : 'Export all'}
          </Button>
        ) : null
      }
      testID="dx-export-part"
    >
      {!job ? <Text style={[s.body, { color: colors.textSecondary }]}>No export yet.</Text> : null}
      {job && status ? (
        <View style={s.stack}>
          <View style={s.row}>
            <StatusBadge status={status} spinning={vm.inFlight === job.id || running} />
            <Text style={[s.caption, { color: colors.textSecondary }]}>
              {job.finishedAt ? `Finished ${formatWhen(job.finishedAt)}` : `Started ${formatWhen(job.createdAt)}`}
              {job.createdByName ? ` by ${job.createdByName}` : ''}
            </Text>
          </View>
          {status.detail ? <Text style={[s.body, { color: colors.textSecondary }]}>{status.detail}</Text> : null}
          {status.paused && status.tone === 'bad' ? (
            <View style={s.row}>
              <Button variant="outline" size="sm" onPress={() => vm.resume(job.id)} testID="dx-export-retry">
                Try again
              </Button>
            </View>
          ) : null}
          {running ? (
            <View style={s.stack}>
              <Text style={[s.body, { color: colors.text }]} testID="dx-export-progress">
                {progress ? `Written so far: ${progress}` : 'Nothing written yet.'}
              </Text>
              <View style={s.row}>
                <Button
                  variant="outline"
                  size="sm"
                  onPress={() => void vm.cancel(job.id)}
                  disabled={vm.acting === 'cancel' || vm.demo}
                  testID="dx-export-cancel"
                >
                  Cancel
                </Button>
              </View>
            </View>
          ) : null}
          {job.status === 'done' && files.length === 0 ? (
            <Text style={[s.body, { color: colors.textSecondary }]}>
              {notes.length > 0 ? notes.join(' ') : 'The export finished with no records.'}
            </Text>
          ) : null}
          {job.status === 'done' && files.length > 0 ? (
            <View style={s.stack}>
              {files.map(f => (
                <View key={f.resourceType} style={[styles.fileRow, { borderTopColor: colors.border }]}>
                  <View style={styles.flex}>
                    <Text style={[s.label, { color: colors.text }]}>{typeLabel(f.resourceType)}</Text>
                    <Text style={[s.caption, { color: colors.textSecondary }]}>
                      {`${f.resourceType}.ndjson · ${f.lines.toLocaleString('en-US')} ${f.lines === 1 ? 'record' : 'records'}`}
                    </Text>
                  </View>
                  <Button
                    variant="outline"
                    size="sm"
                    leftIcon={Download}
                    onPress={() => void vm.download(job.id, f.resourceType)}
                    loading={vm.downloading === f.resourceType}
                    disabled={!!vm.downloading || vm.demo}
                    accessibilityLabel={`Download ${typeLabel(f.resourceType)}`}
                    testID={`dx-download-${f.resourceType}`}
                  >
                    Download
                  </Button>
                </View>
              ))}
              <Text style={[s.caption, { color: colors.textSecondary }]}>{EXPORT_FILES_LINE}</Text>
              {notes.map((note, i) => (
                <Text key={`n-${i}`} style={[s.caption, { color: colors.textSecondary }]}>
                  {note}
                </Text>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
    </Part>
  );
}

function PastRunsPart({ vm }: { vm: DataExchangeViewModel }) {
  const colors = useThemeColors();
  return (
    <Part
      title="Past runs"
      description="Exports, imports, pulls and sends on this server, newest first."
      actions={
        <Button variant="ghost" size="sm" onPress={() => void vm.reloadAll()} testID="dx-refresh">
          Refresh
        </Button>
      }
      testID="dx-runs"
    >
      {vm.jobsLoading ? <Text style={[s.body, { color: colors.textSecondary }]}>Loading…</Text> : null}
      {vm.jobsError && !vm.jobsLoading ? (
        <Text style={[s.body, { color: colors.errorText }]}>{vm.jobsError}</Text>
      ) : null}
      {!vm.jobsLoading && !vm.jobsError && vm.jobs.length === 0 ? (
        <Text style={[s.body, { color: colors.textSecondary }]}>Nothing yet.</Text>
      ) : null}
      {vm.jobs.map(job => {
        const status = vm.statusFor(job);
        const openable = job.kind === 'import_file' || job.kind === 'pull' || job.kind === 'send';
        const isOpen = vm.currentImport?.id === job.id || vm.openSendId === job.id;
        const summary = runSummary(job);
        const by = [job.createdByName, commandLineLabel(job)].filter(Boolean).join(' ');
        return (
          <TouchableOpacity
            key={job.id}
            style={[styles.run, { borderTopColor: colors.border }]}
            onPress={() => vm.openRun(job)}
            disabled={!openable}
            accessibilityRole={openable ? 'button' : undefined}
            accessibilityLabel={`${kindLabel(job.kind)}, ${status.label}${openable && !isOpen ? ', open' : ''}`}
            testID={`dx-run-${job.id}`}
          >
            <View style={s.row}>
              <Text style={[s.label, { color: colors.text }]}>{kindLabel(job.kind)}</Text>
              <StatusBadge status={status} />
              {openable && !isOpen ? <Text style={[s.caption, styles.open, { color: colors.text }]}>Open</Text> : null}
            </View>
            {job.fileName ? (
              <Text style={[s.caption, { color: colors.textSecondary }]} numberOfLines={1}>
                {job.fileName}
              </Text>
            ) : null}
            <Text style={[s.caption, { color: colors.textSecondary }]}>
              {[formatWhen(job.createdAt), by].filter(Boolean).join(' · ')}
            </Text>
            {summary ? <Text style={[s.caption, { color: colors.text }]}>{summary}</Text> : null}
            {status.paused && status.detail ? (
              <Text style={[s.caption, { color: colors.textSecondary }]}>{status.detail}</Text>
            ) : null}
            {job.kind === 'send' && vm.openSendId === job.id ? (
              <Text style={[s.caption, { color: colors.textSecondary }]} testID={`dx-send-${job.id}`}>
                {`${sendRunSummary(job) || 'No patients yet.'} The full report of a send is on the web admin.`}
              </Text>
            ) : null}
          </TouchableOpacity>
        );
      })}
    </Part>
  );
}

function PeoplePart({ vm }: { vm: DataExchangeViewModel }) {
  const colors = useThemeColors();
  return (
    <Part
      title="People from OpenEMR"
      description="Clinicians and nurses named in imported files. Their names stay on the records they wrote. They are not users here and can't sign in."
      testID="dx-people"
    >
      {vm.peopleError ? <Text style={[s.body, { color: colors.errorText }]}>{vm.peopleError}</Text> : null}
      {!vm.peopleError && vm.people.length === 0 ? (
        <Text style={[s.body, { color: colors.textSecondary }]}>Nobody yet. People appear here after an import.</Text>
      ) : null}
      {vm.people.map(p => (
        <View key={p.id} style={[styles.run, { borderTopColor: colors.border }]}>
          <Text style={[s.label, { color: colors.text }]}>{p.name}</Text>
          {p.linkedUserId ? <Text style={[s.caption, { color: colors.textSecondary }]}>Now a user here</Text> : null}
          <Text style={[s.caption, { color: colors.textSecondary }]}>
            {[p.role, p.email, p.phone].filter(Boolean).join(' · ') || '—'}
          </Text>
          <Text style={[s.caption, { color: colors.textSecondary }]}>
            {`${p.recordCount.toLocaleString('en-US')} ${p.recordCount === 1 ? 'record' : 'records'} · ${sourceLabel(
              p.sourceSystem,
              p.sourceName,
            )} · First seen ${formatWhen(p.createdAt)}`}
          </Text>
        </View>
      ))}
    </Part>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: spacing.base, paddingBottom: spacing.base, gap: spacing.md },
  flex: { flex: 1 },
  fileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.sm,
  },
  run: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.sm, gap: 2 },
  open: { marginLeft: 'auto', textDecorationLine: 'underline' },
});
