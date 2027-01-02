// apps/mobile/src/components/anesthesia-settings/__tests__/missionFormLabel.test.ts
// The Edit Mission form has rows that open the web admin, under the label "On the web admin",
// and one row that opens a screen of the phone: the mission's Anesthesia settings. That row
// must not stand under the web's label. The form is too large to draw in a test, so this reads
// its source, as the modules guard does.
import fs from 'fs';
import path from 'path';

const source = fs.readFileSync(
  path.join(__dirname, '..', '..', 'admin', 'sections', 'missions', 'MissionsView.tsx'),
  'utf8',
);

/** Every `<FormField label="…">…</FormField>` of the file: its label and what it holds. */
function fields(): { label: string; body: string }[] {
  const out: { label: string; body: string }[] = [];
  const open = /<FormField label="([^"]*)"[^>]*>/g;
  let m: RegExpExecArray | null;
  while ((m = open.exec(source))) {
    const end = source.indexOf('</FormField>', m.index);
    out.push({ label: m[1], body: source.slice(m.index + m[0].length, end) });
  }
  return out;
}

const WEB_LABEL = 'On the web admin';

describe('Edit Mission: the row to the Anesthesia settings screen', () => {
  it('stands under a label of its own, not under the label of the rows that open the web', () => {
    const holders = fields().filter((f) => f.body.includes('<AdminMissionSettingsRow'));
    expect(holders).toHaveLength(1);
    expect(holders[0].label).toBe('Anesthesia record');
    expect(holders[0].label).not.toBe(WEB_LABEL);
  });

  it('is inside a labelled field at all, so it does not read as one more row of the field above', () => {
    const outside = fields().reduce((rest, f) => rest.replace(f.body, ''), source);
    expect(outside).not.toContain('<AdminMissionSettingsRow');
  });

  it('leaves the web label to the rows that do open the web', () => {
    const web = fields().filter((f) => f.label === WEB_LABEL);
    expect(web).toHaveLength(1);
    expect(web[0].body).toContain('<WebOnlyPartRow');
    expect(web[0].body).not.toContain('AdminMissionSettingsRow');
  });
});
