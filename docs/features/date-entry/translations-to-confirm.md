# Translations to confirm: the date field's messages

The shared date field (`apps/web/components/form/DatePickerFormField.tsx`; the intake form's date of
birth, staff new patient, Patient Info, sign-up, profile, a prescription's valid-till date) says what
is wrong with a date under its three boxes, in the field's language. The texts live in
`DATE_ENTRY_MESSAGES` (`packages/shared/src/patient-utils/dateEntry.ts`). Under the boxes it also
has a small switch for the month names (open-prs board, PR-Q20); its label lives in
`MONTH_NAMES_LABEL` (`packages/shared/src/patient-utils/monthNames.ts`) and is listed at the end.

**Every text below other than the English was written by a machine, not by a reader of the
language.** These are new sentences with no earlier text to keep, so the app shows them (as Kyle
asked on the open-prs board, PR-Q13), and each line says `not confirmed` until a reader confirms
it. The month names (also the Levantine and Iraqi, Algerian and Tunisian, Moroccan and Afghan Dari
names the switch offers) and
the Day / Month / Year labels are CLDR's own text and are not listed here.

## What a reader of a language does

1. Read the language's lines below.
2. For each line, say: the text is right, or give a better sentence.
3. A small commit then puts the confirmed text in `DATE_ENTRY_MESSAGES` (if it changed), sets the
   line's text to it and its status to `confirmed by <name>`. When every line of a message is
   confirmed, the message's key leaves `DATE_ENTRY_MESSAGE_KEYS_TO_CONFIRM`.
   `packages/shared/src/patient-utils/dateEntry.test.ts` holds the file, the texts and that list together.

## The messages

### `no-such-date`

All three parts are filled in, and the month has no such day (31 February).

- English: This date does not exist. Check the day and the month.

| Language | Text in the app | Status | Note |
| --- | --- | --- | --- |
| Arabic | هذا التاريخ غير موجود. تحقق من اليوم والشهر. | not confirmed |  |
| Farsi | این تاریخ وجود ندارد. روز و ماه را بررسی کنید. | not confirmed |  |
| Pashto | دا نېټه شتون نه لري. ورځ او میاشت وګورئ. | not confirmed |  |
| Turkish | Bu tarih mevcut değil. Günü ve ayı kontrol edin. | not confirmed |  |
| Urdu | یہ تاریخ موجود نہیں ہے۔ دن اور مہینہ چیک کریں۔ | not confirmed |  |
| Spanish | Esta fecha no existe. Revise el día y el mes. | not confirmed |  |
| French | Cette date n'existe pas. Vérifiez le jour et le mois. | not confirmed |  |

### `in-the-future`

A date of birth (or another past date) after today.

- English: This date is in the future.

| Language | Text in the app | Status | Note |
| --- | --- | --- | --- |
| Arabic | هذا التاريخ في المستقبل. | not confirmed |  |
| Farsi | این تاریخ در آینده است. | not confirmed |  |
| Pashto | دا نېټه په راتلونکي کې ده. | not confirmed |  |
| Turkish | Bu tarih gelecekte. | not confirmed |  |
| Urdu | یہ تاریخ مستقبل میں ہے۔ | not confirmed |  |
| Spanish | Esta fecha está en el futuro. | not confirmed |  |
| French | Cette date est dans le futur. | not confirmed |  |

### `before-1900`

A year before 1900 (0100, 1899), refused in every date field (open-prs board, PR-Q13).

- English: The year must be 1900 or later.

| Language | Text in the app | Status | Note |
| --- | --- | --- | --- |
| Arabic | يجب أن تكون السنة 1900 أو بعدها. | not confirmed |  |
| Farsi | سال باید 1900 یا بعد از آن باشد. | not confirmed |  |
| Pashto | کال باید 1900 یا له هغه وروسته وي. | not confirmed |  |
| Turkish | Yıl 1900 veya sonrası olmalıdır. | not confirmed |  |
| Urdu | سال 1900 یا اس کے بعد کا ہونا چاہیے۔ | not confirmed |  |
| Spanish | El año debe ser 1900 o posterior. | not confirmed |  |
| French | L'année doit être 1900 ou postérieure. | not confirmed |  |

### `short-year`

A year of one to three digits ("92"), shown once the year box is left: a hint, in grey, not an error (PR-Q13).

- English: Type the full year, like 1992.

| Language | Text in the app | Status | Note |
| --- | --- | --- | --- |
| Arabic | اكتب السنة كاملة، مثل 1992. | not confirmed |  |
| Farsi | سال را کامل بنویسید، مثل 1992. | not confirmed |  |
| Pashto | بشپړ کال ولیکئ، لکه 1992. | not confirmed |  |
| Turkish | Yılı tam yazın, örneğin 1992. | not confirmed |  |
| Urdu | پورا سال لکھیں، جیسے 1992۔ | not confirmed |  |
| Spanish | Escriba el año completo, por ejemplo 1992. | not confirmed |  |
| French | Écrivez l'année complète, par exemple 1992. | not confirmed |  |

### `before-min-date`

A day before the first day the field allows (a prescription's valid-till date starts at today, PR-Q3).
`{date}` is that first day, written as day, month name and year in the field's language
(`28 December 2026`, `28 ديسمبر 2026`).

- English: Choose {date} or a later day.

| Language | Text in the app | Status | Note |
| --- | --- | --- | --- |
| Arabic | اختر {date} أو يومًا بعده. | not confirmed |  |
| Farsi | {date} یا روزی بعد از آن را انتخاب کنید. | not confirmed |  |
| Pashto | {date} یا له هغه وروسته یوه ورځ وټاکئ. | not confirmed |  |
| Turkish | {date} veya daha sonraki bir günü seçin. | not confirmed |  |
| Urdu | {date} یا اس کے بعد کا کوئی دن منتخب کریں۔ | not confirmed |  |
| Spanish | Elija el {date} o un día posterior. | not confirmed |  |
| French | Choisissez le {date} ou un jour suivant. | not confirmed |  |

## The switch's label

The label of the month names switch under the boxes. Its choices are written as the first three
months of each set (`يناير / فبراير / مارس…`, `1 / 2 / 3…`), CLDR's text, so only the label is
new. When every line below is confirmed, `MONTH_NAMES_LABEL_TO_CONFIRM` becomes `false`
(`packages/shared/src/patient-utils/monthNames.test.ts` holds the file and the code together).

### `month-names`

- English: Month names

| Language | Text in the app | Status | Note |
| --- | --- | --- | --- |
| Arabic | أسماء الأشهر | not confirmed |  |
| Farsi | نام ماه‌ها | not confirmed |  |
| Pashto | د میاشتو نومونه | not confirmed |  |
| Turkish | Ay adları | not confirmed |  |
| Urdu | مہینوں کے نام | not confirmed |  |
| Spanish | Nombres de los meses | not confirmed |  |
| French | Noms des mois | not confirmed |  |
