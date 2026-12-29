// The month names the person picked in the intake form's date field (open-prs board, PR-Q25:
// "Both: browser on intake, record once they're a patient"). The form keeps the switch in the
// browser and sends it with the form; it is saved on the patient's record, so their later forms
// start with it. Only a known set is taken; nothing sent (no switch) or anything else leaves the
// record as it was, so a choice saved earlier is never wiped by a form that didn't touch it.
import { isMonthNameSet, type MonthNameSet } from "@firstline/shared/patient-utils";

export function readIntakeMonthNames(
  formData: Record<string, unknown> | null | undefined,
): { monthNames?: MonthNameSet } {
  const value = formData?.monthNames;
  return isMonthNameSet(value) ? { monthNames: value } : {};
}
