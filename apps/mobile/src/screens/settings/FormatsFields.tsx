// apps/mobile/src/screens/settings/FormatsFields.tsx
// The person's number, date and time formats in the phone settings (docs/features/languages
// README D21). Each choice shows an example drawn by the helpers in that format.
import React from 'react';
import {
  DATE_FORMATS,
  DATE_FORMAT_LABELS,
  FORMAT_EXAMPLE_MOMENT,
  FORMAT_EXAMPLE_NUMBER,
  NUMBER_FORMATS,
  NUMBER_FORMAT_LABELS,
  TIME_FORMATS,
  TIME_FORMAT_LABELS,
  clinicalDate,
  currentI18n,
  displayNumber,
  stripIsolates,
  t,
  type DateFormat,
  type NumberFormat,
  type TimeFormat,
} from '@firstline/shared/i18n';
import { RadioCardField } from '../../components/form/RadioCardField';
import { useDisplayFormats } from '../../hooks/useDisplayFormats';

const EXAMPLE = new Date(
  FORMAT_EXAMPLE_MOMENT.year,
  FORMAT_EXAMPLE_MOMENT.month - 1,
  FORMAT_EXAMPLE_MOMENT.day,
  FORMAT_EXAMPLE_MOMENT.hour,
  FORMAT_EXAMPLE_MOMENT.minute,
);

export function FormatsFields() {
  const { formats, setFormats } = useDisplayFormats();
  const i18n = currentI18n();
  const ex = (s: string) => stripIsolates(s);
  return (
    <>
      <RadioCardField
        label="Numbers"
        helperText="How doses, vital signs and lab values show to you. What you type is read the same way whatever you pick."
        value={formats.number}
        onChange={(value) => void setFormats({ number: value as NumberFormat })}
        direction="horizontal"
        size="small"
        options={NUMBER_FORMATS.map((key) => ({
          label: ex(displayNumber(FORMAT_EXAMPLE_NUMBER, undefined, i18n.withFormats({ number: key }))),
          value: key,
          description: t(NUMBER_FORMAT_LABELS[key]),
        }))}
      />
      <RadioCardField
        label="Dates"
        value={formats.date}
        onChange={(value) => void setFormats({ date: value as DateFormat })}
        direction="horizontal"
        size="small"
        columns={2}
        options={DATE_FORMATS.map((key) => ({
          label: ex(clinicalDate(EXAMPLE, 'date', i18n.withFormats({ date: key, number: formats.number }))),
          value: key,
          description: t(DATE_FORMAT_LABELS[key]),
        }))}
      />
      <RadioCardField
        label="Clock"
        value={formats.time}
        onChange={(value) => void setFormats({ time: value as TimeFormat })}
        direction="horizontal"
        size="small"
        options={TIME_FORMATS.map((key) => ({
          label: ex(clinicalDate(EXAMPLE, 'time', i18n.withFormats({ time: key, number: formats.number }))),
          value: key,
          description: t(TIME_FORMAT_LABELS[key]),
        }))}
      />
    </>
  );
}
