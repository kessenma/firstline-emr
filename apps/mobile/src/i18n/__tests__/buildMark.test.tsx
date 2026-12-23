// "Does this build look its text up?" (buildMark.tsx), held against the real marker.
import fs from 'fs';
import path from 'path';
import ts from 'typescript';
import { currentI18n, getLanguage, setActiveI18n, setLanguage } from '@firstline/shared/i18n';
import { __t } from '@firstline/shared/i18n/auto';
import { buildIsMarked, looksTextUp } from '../buildMark';

afterEach(() => setActiveI18n(null));

describe('buildIsMarked', () => {
  it('is false wherever the marker has not run: every test, and an English-only build', () => {
    expect(buildIsMarked()).toBe(false);
    expect(buildIsMarked()).toBe(false);
  });
});

describe('looksTextUp', () => {
  it('tells a text that is looked up from a plain one', () => {
    expect(looksTextUp(() => __t('Language'))).toBe(true);
    expect(looksTextUp(() => 'Language')).toBe(false);
    expect(looksTextUp(() => undefined)).toBe(false);
  });

  it('puts the translator in use back, also when drawing fails', () => {
    const arabic = setLanguage('ar', { Language: 'اللغة' });
    expect(looksTextUp(() => __t('Language'))).toBe(true);
    expect(currentI18n()).toBe(arabic);
    expect(
      looksTextUp(() => {
        throw new Error('cannot draw');
      }),
    ).toBe(false);
    expect(currentI18n()).toBe(arabic);
    expect(getLanguage()).toBe('ar');
    expect(__t('Language')).toBe('اللغة');
  });
});

describe('the real marker over buildMark.tsx', () => {
  const file = path.resolve(__dirname, '../buildMark.tsx');
  const source = fs.readFileSync(file, 'utf8');
  const { transform, shouldMark } = require('../../../../../packages/shared/i18n-tools/automark.cjs');
  const marked = transform(source, file);

  it('wraps the one piece of text, and nothing else', () => {
    expect(shouldMark(file)).toBe(true);
    expect(marked.error).toBeUndefined();
    expect(marked.messages.map((m: { message: string; kind: string }) => [m.message, m.kind])).toEqual([['Language', 'text']]);
    expect(marked.leftovers).toEqual([]);
  });

  it('makes the file answer yes', () => {
    const js = ts.transpileModule(marked.code, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2019, esModuleInterop: true },
    }).outputText;
    const built: { exports: { buildIsMarked?: () => boolean } } = { exports: {} };
    // eslint-disable-next-line no-new-func
    new Function('require', 'module', 'exports', js)(require, built, built.exports);
    expect(built.exports.buildIsMarked?.()).toBe(true);
    // The same file as written answers no.
    const plain = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2019, esModuleInterop: true },
    }).outputText;
    const unbuilt: { exports: { buildIsMarked?: () => boolean } } = { exports: {} };
    // eslint-disable-next-line no-new-func
    new Function('require', 'module', 'exports', plain)(require, unbuilt, unbuilt.exports);
    expect(unbuilt.exports.buildIsMarked?.()).toBe(false);
  });
});
