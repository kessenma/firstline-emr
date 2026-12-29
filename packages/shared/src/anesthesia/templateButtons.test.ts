// packages/shared/src/anesthesia/templateButtons.test.ts
import { describe, expect, test } from 'bun:test';
import { DRUG_LIST, TEMPLATES } from './catalog';
import { drugButtonProblem, unknownDrugButtons } from './templateButtons';
import { builtInDrugInputs, builtInTemplateInputs } from './webAdminLists';

describe("a template's drug buttons are drugs, by key", () => {
  test('a built-in drug, and a row of the organization\'s list, are drugs', () => {
    expect(unknownDrugButtons(['propofol', 'antibiotic'], [])).toEqual([]);
    expect(unknownDrugButtons(['zz_own_drug'], ['zz_own_drug'])).toEqual([]);
    expect(unknownDrugButtons(['zz_own_drug', 'ketamine'], ['zz_own_drug', 'zz_other'])).toEqual([]);
    expect(unknownDrugButtons([], [])).toEqual([]);
  });

  test('anything else is not: a dose typed after a key, a name, a key of no list', () => {
    expect(unknownDrugButtons(['bupivacaine_heavy 12 mg'], [])).toEqual(['bupivacaine_heavy 12 mg']);
    expect(unknownDrugButtons(['Propofol'], [])).toEqual(['Propofol']);
    expect(unknownDrugButtons(['propofol', 'zz_gone', 'ketamine 50', 'zz_gone'], ['zz_own_drug'])).toEqual(['zz_gone', 'ketamine 50']);
    expect(unknownDrugButtons(['propofol:200'], ['propofol'])).toEqual(['propofol:200']);
  });

  test('the sentence names the button and says why', () => {
    expect(drugButtonProblem('ketamine 50')).toBe(
      '"ketamine 50" is not a drug on the drug list. A drug button is a drug from the list; a template holds no dose.',
    );
  });

  test('every built-in template can be saved on any organization: its buttons are built-in drugs', () => {
    const builtIn = new Set(DRUG_LIST.map((d) => d.key));
    for (const template of TEMPLATES) {
      expect({ template: template.key, notDrugs: template.drugButtons.filter((k) => !builtIn.has(k)) }).toEqual({ template: template.key, notDrugs: [] });
    }
    // What "Start from the built-in templates" sends, on an organization whose own list holds
    // none of the built-in drugs, and on one that copied them.
    for (const input of builtInTemplateInputs()) {
      expect(unknownDrugButtons(input.drugButtons, ['zz_own_drug'])).toEqual([]);
      expect(unknownDrugButtons(input.drugButtons, builtInDrugInputs().map((d) => d.key))).toEqual([]);
    }
  });
});
