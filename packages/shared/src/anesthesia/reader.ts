// packages/shared/src/anesthesia/reader.ts
// Who a line of the anesthesia record is written for.
//
// The record's own wording is English. It is what the sheet for the host hospital prints, what
// the phone and the tests compare, and what every builder in this folder returns when it is
// not told otherwise. A screen that shows the record to someone who reads another language
// passes that reader's translator (`currentI18n()` of the i18n facade) as the last argument,
// and gets the same lines in that language.
//
// Whoever reads, these are never translated or reordered: drug names, doses, units, routes,
// times, the page's short marks (C1, AS, IND) and what a person typed.
//
// The lists of this folder (steps, monitors, fluids, checklist questions, assessment choices)
// keep their English text: it is their stored value or their key. `word()` draws the reader's
// word for one of them; WORDS marks them for the list of texts.
import { createI18n, isolate, msg, type I18n, type MessageDescriptor } from '../i18n';

/** The record's own English: print, compare, file. The default of every builder. */
export const RECORD_ENGLISH: I18n = createI18n('en');

/** Tells these words apart from the same English with another meaning ("Planned", "Normal", "Block"). */
export const RECORD_WORD_CONTEXT = 'anesthesia';

const WORDS: readonly MessageDescriptor[] = [
  // the state of a case
  msg('Planned', { context: 'anesthesia' }),
  msg('Running', { context: 'anesthesia' }),
  msg('In recovery', { context: 'anesthesia' }),
  msg('Signed', { context: 'anesthesia' }),
  // who was on it
  msg('Surgeon', { context: 'anesthesia' }),
  msg('Anesthesia provider', { context: 'anesthesia' }),
  msg('Watching the patient', { context: 'anesthesia' }),
  msg('Supervisor', { context: 'anesthesia' }),
  msg('Nurse', { context: 'anesthesia' }),
  msg('Anesthesiologist', { context: 'anesthesia' }),
  msg('Nurse anesthetist', { context: 'anesthesia' }),
  msg('Anesthetic officer', { context: 'anesthesia' }),
  msg('Other doctor', { context: 'anesthesia' }),
  // staffing
  msg('Anesthesia provider present', { context: 'anesthesia' }),
  msg('Surgeon-led, with a watcher', { context: 'anesthesia' }),
  msg('Local only', { context: 'anesthesia' }),
  msg('Surgeon-led', { context: 'anesthesia' }),
  msg('No separate person watching', { context: 'anesthesia' }),
  // monitors, and why one is not in use
  msg('Pulse oximeter', { context: 'anesthesia' }),
  msg('Blood pressure cuff', { context: 'anesthesia' }),
  msg('ECG', { context: 'anesthesia' }),
  msg('Capnography', { context: 'anesthesia' }),
  msg('Temperature', { context: 'anesthesia' }),
  msg('Not available here', { context: 'anesthesia' }),
  msg('Broken', { context: 'anesthesia' }),
  msg('Not needed for this case', { context: 'anesthesia' }),
  // techniques and the built-in templates
  msg('General', { context: 'anesthesia' }),
  msg('Spinal', { context: 'anesthesia' }),
  msg('Nerve block', { context: 'anesthesia' }),
  msg('Sedation', { context: 'anesthesia' }),
  msg('General with a tube', { context: 'anesthesia' }),
  msg('Nerve block or local', { context: 'anesthesia' }),
  // steps
  msg('Anesthesia start', { context: 'anesthesia' }),
  msg('Checklist pause 1', { context: 'anesthesia' }),
  msg('Induction', { context: 'anesthesia' }),
  msg('Sedation start', { context: 'anesthesia' }),
  msg('Spinal given', { context: 'anesthesia' }),
  msg('Block or local given', { context: 'anesthesia' }),
  msg('Airway placed', { context: 'anesthesia' }),
  msg('Checklist pause 2', { context: 'anesthesia' }),
  msg('Incision', { context: 'anesthesia' }),
  msg('Tourniquet up', { context: 'anesthesia' }),
  msg('Tourniquet down', { context: 'anesthesia' }),
  msg('Surgery end', { context: 'anesthesia' }),
  msg('Airway out', { context: 'anesthesia' }),
  msg('Checklist pause 3', { context: 'anesthesia' }),
  msg('Handover', { context: 'anesthesia' }),
  msg('Anesthesia end', { context: 'anesthesia' }),
  // fluids and losses
  msg('Fluid in', { context: 'anesthesia' }),
  msg('Blood product', { context: 'anesthesia' }),
  msg('Blood loss', { context: 'anesthesia' }),
  msg('Urine', { context: 'anesthesia' }),
  // the checklist pauses: when, the questions (WHO's wording, see checklist.ts), the answers
  msg('Before induction of anaesthesia', { context: 'anesthesia' }),
  msg('Before skin incision', { context: 'anesthesia' }),
  msg('Before patient leaves operating room', { context: 'anesthesia' }),
  msg('Has the patient confirmed his/her identity, site, procedure, and consent?', { context: 'anesthesia' }),
  msg('Is the site marked?', { context: 'anesthesia' }),
  msg('Is the anaesthesia machine and medication check complete?', { context: 'anesthesia' }),
  msg('Is the pulse oximeter on the patient and functioning?', { context: 'anesthesia' }),
  msg('Does the patient have a known allergy?', { context: 'anesthesia' }),
  msg('Does the patient have a difficult airway or aspiration risk?', { context: 'anesthesia' }),
  msg('Does the patient have a risk of >500ml blood loss (7ml/kg in children)?', { context: 'anesthesia' }),
  msg('Confirm all team members have introduced themselves by name and role.', { context: 'anesthesia' }),
  msg('Confirm the patient’s name, procedure, and where the incision will be made.', { context: 'anesthesia' }),
  msg('Has antibiotic prophylaxis been given within the last 60 minutes?', { context: 'anesthesia' }),
  msg('To surgeon: What are the critical or non-routine steps? How long will the case take? What is the anticipated blood loss?', { context: 'anesthesia' }),
  msg('To anaesthetist: Are there any patient-specific concerns?', { context: 'anesthesia' }),
  msg('To nursing team: Has sterility (including indicator results) been confirmed? Are there equipment issues or any concerns?', { context: 'anesthesia' }),
  msg('Is essential imaging displayed?', { context: 'anesthesia' }),
  msg('Nurse verbally confirms: the name of the procedure.', { context: 'anesthesia' }),
  msg('Nurse verbally confirms: completion of instrument, sponge and needle counts.', { context: 'anesthesia' }),
  msg('Nurse verbally confirms: specimen labelling (read specimen labels aloud, including patient name).', { context: 'anesthesia' }),
  msg('Nurse verbally confirms: whether there are any equipment problems to be addressed.', { context: 'anesthesia' }),
  msg('To surgeon, anaesthetist and nurse: What are the key concerns for recovery and management of this patient?', { context: 'anesthesia' }),
  msg('Yes', { context: 'anesthesia' }),
  msg('No', { context: 'anesthesia' }),
  msg('Not applicable', { context: 'anesthesia' }),
  msg('Yes, and equipment/assistance available', { context: 'anesthesia' }),
  msg('Yes, and two IVs/central access and fluids planned', { context: 'anesthesia' }),
  msg('Done', { context: 'anesthesia' }),
  // the assessment before
  msg('Healthy', { context: 'anesthesia' }),
  msg('Mild illness, daily life not limited', { context: 'anesthesia' }),
  msg('Serious illness that limits daily life', { context: 'anesthesia' }),
  msg('Illness that is a danger to life now', { context: 'anesthesia' }),
  msg('Unlikely to live without this operation', { context: 'anesthesia' }),
  msg('Organ donor after brain death', { context: 'anesthesia' }),
  msg('Emergency (E)', { context: 'anesthesia' }),
  msg('I: whole uvula and the arches seen', { context: 'anesthesia' }),
  msg('II: uvula partly seen', { context: 'anesthesia' }),
  msg('III: only the base of the uvula seen', { context: 'anesthesia' }),
  msg('IV: only the hard palate seen', { context: 'anesthesia' }),
  msg('Normal', { context: 'anesthesia' }),
  msg('Limited', { context: 'anesthesia' }),
  msg('Nothing to note', { context: 'anesthesia' }),
  msg('Loose teeth', { context: 'anesthesia' }),
  msg('Dentures or a bridge', { context: 'anesthesia' }),
  msg('Teeth missing', { context: 'anesthesia' }),
  msg('Mallampati class', { context: 'anesthesia' }),
  msg('Mouth opening', { context: 'anesthesia' }),
  msg('Neck movement', { context: 'anesthesia' }),
  msg('Teeth', { context: 'anesthesia' }),
  msg('Airway expected to be difficult', { context: 'anesthesia' }),
  msg('Heart disease', { context: 'anesthesia' }),
  msg('High blood pressure', { context: 'anesthesia' }),
  msg('Asthma or lung disease', { context: 'anesthesia' }),
  msg('Diabetes', { context: 'anesthesia' }),
  msg('Kidney disease', { context: 'anesthesia' }),
  msg('Liver disease', { context: 'anesthesia' }),
  msg('Bleeding problem or blood thinner', { context: 'anesthesia' }),
  msg('Reflux', { context: 'anesthesia' }),
  msg('Stops breathing in sleep', { context: 'anesthesia' }),
  msg('Smokes', { context: 'anesthesia' }),
  msg('Pregnant or could be', { context: 'anesthesia' }),
  msg('Problem with an earlier anesthetic', { context: 'anesthesia' }),
  msg('Family member with an anesthetic problem', { context: 'anesthesia' }),
  msg('Ready', { context: 'anesthesia' }),
  msg('Not ready', { context: 'anesthesia' }),
  // the two clearances before surgery
  msg('Triage: cleared', { context: 'anesthesia' }),
  msg('Triage: not cleared', { context: 'anesthesia' }),
  msg('Anesthesia: ready', { context: 'anesthesia' }),
  msg('Anesthesia: not ready', { context: 'anesthesia' }),
  msg('Triage only', { context: 'anesthesia' }),
  msg('Anesthesia only', { context: 'anesthesia' }),
  msg('Both', { context: 'anesthesia' }),
  // said beside the built-in lists until a clinician has checked them (DRAFT_LABEL)
  msg('Draft, not yet checked by a clinician', { context: 'anesthesia' }),
];

const WORD_KEYS: ReadonlySet<string> = new Set(WORDS.map((w) => w.message));

/** True when the text is one of the marked words of the record's lists. For the test. */
export function isRecordWord(text: string): boolean {
  return WORD_KEYS.has(text);
}

export interface RecordWriter {
  /** A sentence in the reader's language, values filled in. */
  t: I18n['t'];
  plural: I18n['plural'];
  /**
   * The reader's word for a word of the lists. Anything else comes back as given: a typed
   * reason, a renamed template and a drug name are data and are never looked up.
   */
  word(text: string): string;
  /** A value with its unit, or typed text: kept whole and in its own direction inside right-to-left text. */
  value(text: string): string;
  /** False for the record's own English. */
  translated: boolean;
}

/**
 * What a builder writes with. The name is the one the text tool knows: it reads
 * `const { t, plural } = i18nFor(…)` and collects the texts given to them.
 */
export function i18nFor(i18n: I18n = RECORD_ENGLISH): RecordWriter {
  const translated = i18n.lang !== 'en';
  return {
    t: i18n.t,
    plural: i18n.plural,
    word: (text) => (translated && WORD_KEYS.has(text) ? i18n.t(text, undefined, { context: RECORD_WORD_CONTEXT }) : text),
    value: (text) => (i18n.dir === 'rtl' && text !== '' ? isolate(text) : text),
    translated,
  };
}
