import { describe, expect, test } from 'bun:test';
import {
  PATIENT_LIST_COLUMNS,
  PATIENT_LIST_FIELDS,
  PATIENT_LIST_KEYS,
  patientListSelectSql,
  patientListRowsSql,
  toPatientListRow,
} from './list-fields';

describe('patient list fields', () => {
  test('every field has a column, and no contact or clinical field is on the list', () => {
    expect(Object.keys(PATIENT_LIST_COLUMNS).sort()).toEqual([...PATIENT_LIST_FIELDS].sort());
    for (const field of ['email', 'phone', 'dob', 'telegramChatId', 'diagnosis', 'allergies']) {
      expect((PATIENT_LIST_KEYS as readonly string[]).includes(field)).toBe(false);
    }
    // The chief complaint stays on the list.
    expect(PATIENT_LIST_KEYS).toContain('chiefComplaint');
  });

  test('toPatientListRow keeps list fields and turns the chat id into hasTelegram', () => {
    const row = toPatientListRow({
      id: 'p1',
      firstName: 'Layla',
      email: 'l@example.org',
      phone: { countryCode: '+961', phoneNumber: '1' },
      dob: '1990-01-01',
      telegramChatId: '123',
      diagnosis: 'x',
      chiefComplaint: 'knee',
    });
    expect(row).toEqual({ id: 'p1', firstName: 'Layla', chiefComplaint: 'knee', hasTelegram: true });
    expect(toPatientListRow({ id: 'p2', telegramChatId: null }).hasTelegram).toBe(false);
    expect(toPatientListRow({ id: 'p3' })).toEqual({ id: 'p3' });
  });

  test('the SQL select list names only list columns plus has_telegram', () => {
    const sql = patientListSelectSql('p');
    for (const column of Object.values(PATIENT_LIST_COLUMNS)) {
      expect(sql).toContain(`p.${column}`);
    }
    expect(sql).toContain('p.has_telegram');
    for (const column of ['email', 'phone', 'dob', 'diagnosis']) {
      expect(new RegExp(`\\bp\\.${column}\\b`).test(sql)).toBe(false);
    }
    expect(patientListSelectSql()).toStartWith('id, first_name');
  });

  test('the phone list reads a held chart first, else the list row of every other patient', () => {
    const rows = patientListRowsSql();
    const [held, others] = rows.split('UNION ALL');
    expect(held).toContain('FROM patients');
    expect(held).toContain("telegram_chat_id = '' THEN 0 ELSE 1 END AS has_telegram");
    expect(others).toContain('has_telegram FROM patient_list WHERE id NOT IN (SELECT id FROM patients)');
    for (const column of Object.values(PATIENT_LIST_COLUMNS)) {
      expect(held).toContain(column);
      expect(others).toContain(column);
    }
    for (const column of ['email', 'phone', 'dob', 'diagnosis']) {
      expect(new RegExp(`\\b${column}\\b`).test(rows)).toBe(false);
    }
  });
});
