// Docs: https://docs.firstline.care/clinicians/notes/
// apps/mobile/src/components/patient-chart/notes/forms/FillFromCase.tsx
// "Fill from the case" in a procedure note: writes what the anesthesia record of one case says
// into the note's own fields, as plain text the surgeon then edits.
//
//   Procedure Name  the operation, only when the field is empty
//   Notes           a block of lines (day and charted times, technique, ASA class, the people
//                   by name, blood loss and fluids in), under what is already there, once
//
// The note keeps no link to the case and gets no new key: a later entry on the record never
// changes a note. No dose is written. A second tap on the same case adds nothing: it says the
// lines are there and asks. The rules and the text are in @firstline/shared/anesthesia
// (facts.ts: procedureNoteFill, fillNoteFromCase), the web's too, and the words here are the
// web's (apps/web/components/patient-chart/PatientNotes/forms/FillFromCase.tsx).
//
// The phone reads its own copy of the case, so this works without a connection. A case that is
// not on this phone fills nothing and says so. The button shows only when the patient has a
// case that has started, and only while the anesthesia record (a beta feature) is switched on.
// The procedure note itself is not a beta feature: the Beta mark stands beside this button and
// nowhere else on the form.
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { fillNoteFromCase, noteHasCaseLines, type NoteFillTarget } from '@firstline/shared/anesthesia';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { useAnesthesiaCases } from '../../../../hooks/useAnesthesiaCase';
import { useAnesthesiaFeature } from '../../../../hooks/useAnesthesiaFeature';
import { readCaseForNote } from '../../../../services/anesthesiaCases';
import { typeStyles } from '../../../../theme/typography';
import {
  FILL_AGAIN,
  FILL_BUTTON,
  FILL_FAILED,
  FILL_KEEPS_NO_LINK,
  FILL_LEAVE,
  FILL_NOT_ON_PHONE,
  FILL_PICK,
  fillAskMessage,
  fillChoices,
  fillDoneMessage,
  noteFillFromRows,
  type FillChoice,
} from '../../../../utils/anesthesia/readOnly';
import { Button } from '../../../ui/Button';
import { BetaBadge } from '../../anesthesia/parts';

export interface FillFromCaseViewProps {
  /** The cases that have started, newest first. None: nothing is drawn. */
  choices: readonly FillChoice[];
  /** The pick list is open (only with several cases). */
  picking: boolean;
  busy: boolean;
  /** The day of the case whose lines the Notes already hold: the question is shown. */
  askingDay: string | null;
  /** What the last fill did. */
  done: string | null;
  /** Why the last tap filled nothing (the case is not on this phone, or could not be read). */
  problem: string | null;
  onTap: () => void;
  onPick: (caseId: string) => void;
  onAgain: () => void;
  onLeave: () => void;
}

/** What is drawn. No state of its own. */
export const FillFromCaseView: React.FC<FillFromCaseViewProps> = ({
  choices,
  picking,
  busy,
  askingDay,
  done,
  problem,
  onTap,
  onPick,
  onAgain,
  onLeave,
}) => {
  const colors = useThemeColors();
  if (choices.length === 0) return null;
  return (
    <View
      style={[styles.box, { borderColor: colors.border, backgroundColor: colors.surfaceSecondary }]}
      testID="fill-from-case"
    >
      <View style={styles.row}>
        <Button variant="outline" onPress={onTap} loading={busy} testID="fill-from-case-button">
          {FILL_BUTTON}
        </Button>
        <BetaBadge testID="fill-from-case-beta" />
      </View>

      {picking && choices.length > 1 ? (
        <View style={styles.block} testID="fill-from-case-pick">
          <Text style={[styles.label, { color: colors.text }]}>{FILL_PICK}</Text>
          {choices.map((c) => (
            <Button
              key={c.id}
              variant="ghost"
              onPress={() => onPick(c.id)}
              disabled={busy}
              style={styles.choice}
              testID={`fill-from-case-choice-${c.id}`}
            >
              {c.label}
            </Button>
          ))}
        </View>
      ) : null}

      {askingDay !== null ? (
        <View style={styles.block} testID="fill-from-case-ask">
          <Text style={[styles.text, { color: colors.text }]} accessibilityRole="alert">
            {fillAskMessage(askingDay)}
          </Text>
          <View style={styles.row}>
            <Button variant="outline" onPress={onAgain} disabled={busy} testID="fill-from-case-again">
              {FILL_AGAIN}
            </Button>
            <Button variant="ghost" onPress={onLeave} disabled={busy} testID="fill-from-case-leave">
              {FILL_LEAVE}
            </Button>
          </View>
        </View>
      ) : null}

      {done !== null ? (
        <Text style={[styles.text, { color: colors.text }]} accessibilityRole="alert" testID="fill-from-case-done">
          {`${done} ${FILL_KEEPS_NO_LINK}`}
        </Text>
      ) : null}
      {problem !== null ? (
        <Text style={[styles.text, { color: colors.text }]} accessibilityRole="alert" testID="fill-from-case-problem">
          {problem}
        </Text>
      ) : null}
    </View>
  );
};

export interface FillFromCaseProps {
  patientId: string;
  /** The note's two fields as they are now. */
  note: NoteFillTarget;
  /** The form's own setter: field name, new text. */
  onChange: (name: 'procedureName' | 'notes', value: string) => void;
}

const Filler: React.FC<FillFromCaseProps> = ({ patientId, note, onChange }) => {
  const { cases } = useAnesthesiaCases(patientId, true);
  // A case the server refused is on this phone only, outside the tables read here: not offered.
  const choices = useMemo(() => fillChoices(cases.filter((c) => c.unsent === null).map((c) => c.anesCase)), [cases]);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<{ caseId: string; day: string } | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const fill = async (caseId: string, again: boolean) => {
    setBusy(true);
    setProblem(null);
    setDone(null);
    setAsking(null);
    try {
      const read = noteFillFromRows(caseId, await readCaseForNote(caseId, patientId));
      if (!read) {
        setProblem(FILL_NOT_ON_PHONE);
        return;
      }
      if (!again && noteHasCaseLines(note.notes, read.fill)) {
        setAsking({ caseId, day: read.day });
        return;
      }
      const result = fillNoteFromCase(note, read.fill, { again });
      if (result.nameFilled) onChange('procedureName', result.procedureName);
      if (result.notesAdded) onChange('notes', result.notes);
      setDone(fillDoneMessage(read.day, result.nameFilled));
      setPicking(false);
    } catch {
      setProblem(FILL_FAILED);
    } finally {
      setBusy(false);
    }
  };

  return (
    <FillFromCaseView
      choices={choices}
      picking={picking}
      busy={busy}
      askingDay={asking?.day ?? null}
      done={done}
      problem={problem}
      onTap={() => {
        if (choices.length === 1) void fill(choices[0].id, false);
        else setPicking((open) => !open);
      }}
      onPick={(caseId) => void fill(caseId, false)}
      onAgain={() => {
        if (asking) void fill(asking.caseId, true);
      }}
      onLeave={() => setAsking(null)}
    />
  );
};

/** Mounted in the procedure note's form. Absent while the beta feature is off. */
export const FillFromCase: React.FC<FillFromCaseProps> = (props) => {
  const { enabled } = useAnesthesiaFeature();
  if (!enabled || !props.patientId) return null;
  return <Filler {...props} />;
};

const styles = StyleSheet.create({
  box: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
    gap: 8,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  block: {
    gap: 8,
  },
  choice: {
    alignSelf: 'flex-start',
  },
  label: {
    ...typeStyles.label,
  },
  text: {
    ...typeStyles.body,
  },
});
