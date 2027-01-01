// The phone and the web say the same about a request for anesthesia. Both take their words
// from @firstline/shared/anesthesia (requestViews.ts, requests.ts); this file reads the source
// of the web's screens and of the phone's, and holds that:
// - neither side keeps a wording of its own: no sentence, label or button word of a request is
//   typed out in a screen's file on either side;
// - the parts of a line, of the queue and of the chart's card come in the same order on both;
// - the phone's sheet, drawn, puts its words in that order (form, open request, earlier ones);
// - no phone file names a rule that decides who may do what with a request: the server's list
//   is all the phone goes by.
// A change of a word or of an order on one side fails here until the other side follows.
import fs from 'fs';
import path from 'path';
import React from 'react';
import ts from 'typescript';
import { render } from '@testing-library/react-native';
import type { ReactTestInstance } from 'react-test-renderer';
import * as shared from '@firstline/shared/anesthesia';
import {
  ASK_BUTTON,
  ASK_CANCEL,
  ASK_DAY_LABEL,
  ASK_LATER_DOES,
  ASK_OTHER_HINT,
  ASK_OTHER_LABEL,
  ASK_REASON_LABEL,
  ASK_WHEN_LABEL,
  EARLIER_REQUESTS,
  NOBODY_TOOK_IT_YET,
  REQUEST_HISTORY_HIDE,
  REQUEST_IS_NOT_AN_ORDER,
  REQUEST_MOVE_LABELS,
  REQUEST_REASONS_DRAFT_LINE,
  REQUEST_REASON_LABELS,
  SEND_REQUEST_BUTTON,
  TAKING_OPENS_THE_CHART,
  WHO_CAN_TAKE,
  emptyAskDraft,
  requestToldWords,
} from '@firstline/shared/anesthesia';
import { NOW, REQUEST_CLOSED, aboutOf, minutesAgo, sentRow } from '../../../testing/anesthesiaRequestRows';
import { BETA_LINE } from '../../../utils/anesthesia/feature';

jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));
jest.mock('../../form/DatePickerField', () => {
  const { Text: T } = require('react-native');
  return { DatePickerField: ({ label }: { label: string }) => <T>{label}</T> };
});
jest.mock('../../my-cases/parts', () => ({ PanelModal: () => null }));
jest.mock('../../../hooks/powersync', () => ({ usePowerSyncQuery: () => ({ data: [], error: null }) }));
jest.mock('../../../hooks/powersync/useSyncStatus', () => ({ useSyncConnection: () => ({ isConnected: true }) }));
jest.mock('../../../hooks/useOrgProfile', () => ({ useOrgProfile: () => ({ profile: {} }) }));
jest.mock('../../../services/anesthesiaRequests', () => ({}));

import { RequestSheetView, type RequestSheetViewProps } from '../../patient-chart/anesthesia/AnesthesiaRequestSheet';

const REPO = path.join(__dirname, '..', '..', '..', '..', '..', '..');
const WEB = path.join(REPO, 'apps', 'web', 'components');
const PHONE = path.join(REPO, 'apps', 'mobile', 'src');
const read = (file: string) => fs.readFileSync(file, 'utf8');

const WEB_FILES = {
  line: path.join(WEB, 'anesthesia-list', 'RequestLine.tsx'),
  moves: path.join(WEB, 'anesthesia-list', 'RequestMoves.tsx'),
  queue: path.join(WEB, 'anesthesia-list', 'RequestsQueue.tsx'),
  card: path.join(WEB, 'patient-chart', 'anesthesia', 'RequestCard.tsx'),
};
const PHONE_FILES = {
  line: path.join(PHONE, 'components', 'anesthesia-list', 'RequestLine.tsx'),
  moves: path.join(PHONE, 'components', 'anesthesia-list', 'RequestMoves.tsx'),
  queue: path.join(PHONE, 'components', 'anesthesia-list', 'RequestsQueue.tsx'),
  link: path.join(PHONE, 'components', 'anesthesia-list', 'RequestsLink.tsx'),
  sheet: path.join(PHONE, 'components', 'patient-chart', 'anesthesia', 'AnesthesiaRequestSheet.tsx'),
  words: path.join(PHONE, 'utils', 'anesthesia', 'requests.ts'),
};

/** Every word of a request the shared package holds: its sentences, labels and button words. */
function sharedRequestWords(): Set<string> {
  const names = new Set<string>();
  for (const file of ['requestViews.ts', 'requests.ts', 'leadRights.ts']) {
    const source = read(path.join(REPO, 'packages', 'shared', 'src', 'anesthesia', file));
    for (const m of source.matchAll(/^export const (\w+)/gm)) names.add(m[1]);
  }
  const words = new Set<string>();
  const take = (value: unknown): void => {
    if (typeof value === 'string') {
      // Keys, table names and marker names are not words a person reads.
      if (/\s|[A-Z]/.test(value)) words.add(value);
    } else if (Array.isArray(value)) value.forEach(take);
    else if (value && typeof value === 'object') Object.values(value).forEach(take);
  };
  for (const name of names) take((shared as Record<string, unknown>)[name]);
  return words;
}

/** Every piece of text typed out in a source file: strings, templates without holes, JSX text. */
function typedText(file: string): string[] {
  const sf = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) out.push(node.text);
    else if (ts.isJsxText(node)) out.push(node.text.trim());
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out.filter((t) => t !== '');
}

/** Where each name first stands in a piece of source, in the order given; -1 when it is missing. */
const places = (source: string, names: readonly string[]) => names.map((name) => source.search(new RegExp(`(?<![\\w.])${name.replace('.', '\\.')}(?![\\w])`)));
const between = (source: string, from: string, to?: string) => {
  const start = source.indexOf(from);
  expect(start).toBeGreaterThanOrEqual(0);
  const end = to ? source.indexOf(to, start) : source.length;
  expect(end).toBeGreaterThan(start);
  return source.slice(start, end);
};
const ascending = (list: readonly number[]) => list.every((n, i) => n >= 0 && (i === 0 || n > list[i - 1]));

describe('no second wording', () => {
  const words = sharedRequestWords();

  it('the shared package holds the words of a request (the list this test goes by is not empty)', () => {
    for (const word of [ASK_BUTTON, SEND_REQUEST_BUTTON, REQUEST_IS_NOT_AN_ORDER, REQUEST_MOVE_LABELS.take, REQUEST_REASON_LABELS.nerve_block, ASK_CANCEL, 'Now', 'Later', 'Keep it', 'Withdraw this request?', EARLIER_REQUESTS]) {
      expect(words.has(word)).toBe(true);
    }
    expect(words.size).toBeGreaterThan(60);
  });

  it.each(Object.entries(WEB_FILES))('the web’s %s file types out none of them', (_name, file) => {
    expect(typedText(file).filter((t) => words.has(t))).toEqual([]);
  });

  it.each(Object.entries(PHONE_FILES))('the phone’s %s file types out none of them', (_name, file) => {
    expect(typedText(file).filter((t) => words.has(t))).toEqual([]);
  });

  it('both sides read them from the shared package', () => {
    for (const file of [...Object.values(WEB_FILES), PHONE_FILES.line, PHONE_FILES.moves, PHONE_FILES.queue, PHONE_FILES.sheet, PHONE_FILES.words]) {
      expect(read(file)).toMatch(/from ['"]@firstline\/shared\/anesthesia['"]/);
    }
  });
});

describe('the same order', () => {
  it('a line: asked by, its label, how long ago; taken by, its label, how long ago; not taken; a planned case', () => {
    const PEOPLE = ['words.askedBy', 'words.askedByLead', 'words.asked', 'words.takenBy', 'words.takenByLead', 'words.taken', 'words.notTaken', 'words.casePlanned'];
    const HEAD = ['words.initials', 'words.recordNumber', 'words.reason', 'words.when'];
    for (const file of [WEB_FILES.line, PHONE_FILES.line]) {
      const source = read(file);
      expect(ascending(places(between(source, 'RequestPeopleLines', 'RequestHeadLine'), PEOPLE))).toBe(true);
      expect(ascending(places(between(source, ' RequestHeadLine'), HEAD))).toBe(true);
    }
  });

  it('the queue: the Beta mark, the hint, local staff, then per request the head, the people, the moves, the chart', () => {
    const ORDER = ['BetaBadge', 'TAKING_OPENS_THE_CHART', 'WHO_CAN_TAKE', 'LOCAL_STAFF_NO_NOTICE', 'RequestHeadLine', 'RequestPeopleLines', 'RequestMoveButtons', 'OPEN_CHART_LINK', 'problem.message'];
    const web = between(read(WEB_FILES.queue), 'export function RequestsQueueView', 'function useNow');
    const phone = between(read(PHONE_FILES.queue), 'export const RequestsQueueView', 'interface RequestsQueueProps');
    expect(ascending(places(web, ORDER))).toBe(true);
    expect(ascending(places(phone, ORDER))).toBe(true);
    // The title is the shared one on both, with the count after it.
    expect(web).toContain('${REQUESTS_QUEUE_TITLE} (${open.length})');
    expect(phone).toContain('queueTitle(open.length)');
  });

  const CARD = [
    'ASK_BUTTON',
    'REQUESTS_LOADING',
    'RequestPeopleLines',
    'NOBODY_TOOK_IT_YET',
    'RequestMoveButtons',
    'REQUEST_HISTORY_HIDE',
    'REQUEST_HISTORY_SHOW',
    'requestEventLine',
    'NO_REQUEST_YET',
    'NO_OPEN_REQUEST',
    'REQUEST_IS_NOT_AN_ORDER',
    'ASK_REASON_LABEL',
    'ASK_REASON_OPTIONS',
    'REQUEST_REASONS_DRAFT_LINE',
    'ASK_OTHER_LABEL',
    'ASK_OTHER_HINT',
    'ASK_WHEN_LABEL',
    'ASK_WHEN_OPTIONS',
    'LOCAL_STAFF_NO_NOTICE',
    'ASK_NOW_DOES',
    'ASK_LATER_DOES',
    'ASK_DAY_LABEL',
    'TAKING_OPENS_THE_CHART',
    'WHO_CAN_TAKE',
    'form.missing',
    'form.problem',
    'ASK_SENDING',
    'SEND_REQUEST_BUTTON',
    'ASK_CANCEL',
    'EARLIER_REQUESTS',
    'earlierRequestLine',
  ];

  it('the chart’s card and the phone’s sheet: Ask, the open request, none, the form, earlier requests', () => {
    const web = between(read(WEB_FILES.card), 'export function RequestCardView', 'const CLOSED_FORM');
    const phone = between(read(PHONE_FILES.sheet), 'export const RequestSheetView', 'const NOTHING');
    expect(places(web, CARD).filter((n) => n < 0)).toEqual([]);
    expect(places(phone, CARD).filter((n) => n < 0)).toEqual([]);
    expect(ascending(places(web, CARD))).toBe(true);
    expect(ascending(places(phone, CARD))).toBe(true);
  });

  it('the moves ask first, and "Give it to" names its people, in the shared words on both sides', () => {
    for (const file of [WEB_FILES.moves, PHONE_FILES.moves]) {
      const source = read(file);
      for (const name of ['REQUEST_MOVE_CONFIRMS', 'REQUEST_MOVE_LABELS', 'REQUEST_KEEP_IT', 'GIVE_TO_HINT', 'GIVE_TO_LOADING', 'NOBODY_ELSE_COULD_TAKE', 'GIVE_BUTTON', 'ASK_CANCEL', 'leadLabelOfMarkers']) {
        expect(source).toMatch(new RegExp(`\\b${name}\\b`));
      }
    }
  });
});

describe('the phone’s sheet, drawn', () => {
  const texts = (root: ReactTestInstance): string[] => {
    const out: string[] = [];
    const walk = (node: ReactTestInstance | string): void => {
      if (typeof node === 'string') out.push(node);
      else node.children.forEach(walk);
    };
    walk(root);
    return out;
  };
  const noop = () => undefined;
  const base: RequestSheetViewProps = {
    open: null,
    closed: [],
    server: { phase: 'ready' },
    mayAsk: true,
    localStaff: false,
    now: NOW,
    form: { open: false, draft: emptyAskDraft(), missing: [], sending: false, problem: null },
    onOpenForm: noop,
    onCancelForm: noop,
    onDraft: noop,
    onSend: noop,
    onMove: noop,
    onToggleHistory: noop,
  };
  const order = (root: ReactTestInstance, wanted: readonly string[]) => {
    const all = texts(root);
    return wanted.map((w) => all.indexOf(w));
  };

  it('the form: not an order, the reason with its draft line, a few words, when, what later does, the day, who can take, Send, Cancel', () => {
    const view = render(<RequestSheetView {...base} form={{ ...base.form, open: true, draft: { reason: 'other', reasonOther: '', urgency: 'later', wantedOn: '' } }} />);
    const found = order(view.root, [
      BETA_LINE,
      REQUEST_IS_NOT_AN_ORDER,
      ASK_REASON_LABEL,
      REQUEST_REASON_LABELS.operation,
      REQUEST_REASON_LABELS.other,
      REQUEST_REASONS_DRAFT_LINE,
      ASK_OTHER_LABEL,
      ASK_OTHER_HINT,
      ASK_WHEN_LABEL,
      'Now',
      'Later',
      ASK_LATER_DOES,
      ASK_DAY_LABEL,
      `${TAKING_OPENS_THE_CHART} ${WHO_CAN_TAKE}`,
      SEND_REQUEST_BUTTON,
      ASK_CANCEL,
    ]);
    expect(ascending(found)).toBe(true);
  });

  it('an open request: the reason and when, who asked, that nobody took it, who was told, the moves, what happened, then earlier requests', () => {
    const row = sentRow();
    const about = aboutOf(['withdraw']);
    const closed = sentRow({ id: REQUEST_CLOSED, closedAt: minutesAgo(50), closeReason: 'done', askedAt: minutesAgo(70) });
    const view = render(
      <RequestSheetView
        {...base}
        mayAsk={false}
        open={{ row, about }}
        closed={[{ row: closed, about: null }]}
        history={{ open: true, events: [] }}
      />,
    );
    const found = order(view.root, [
      BETA_LINE,
      REQUEST_REASON_LABELS.nerve_block,
      'Now',
      'Asked by Made-up Surgeon',
      NOBODY_TOOK_IT_YET,
      requestToldWords(row, about),
      REQUEST_MOVE_LABELS.withdraw,
      REQUEST_HISTORY_HIDE,
      EARLIER_REQUESTS,
    ]);
    expect(ascending(found)).toBe(true);
  });
});

describe('the phone works out no right', () => {
  const RULES = /\b(allowedRequestMoves|decideRequestMove|decideGiveToOwnRight|mayTakeRequest|REQUEST_MOVES)\b/;

  function sourceFiles(dir: string): string[] {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return ['node_modules', '__tests__', '__mocks__', 'testing', 'assets'].includes(entry.name) ? [] : sourceFiles(full);
      return /\.(ts|tsx)$/.test(entry.name) && !/\.test\./.test(entry.name) ? [full] : [];
    });
  }

  it('no phone file names a rule that decides who may move a request', () => {
    const files = sourceFiles(PHONE);
    expect(files.length).toBeGreaterThan(500);
    expect(files.filter((file) => RULES.test(read(file))).map((file) => path.relative(PHONE, file))).toEqual([]);
  });

  it('the rules this guard looks for are the shared package’s names', () => {
    for (const name of ['allowedRequestMoves', 'decideRequestMove', 'decideGiveToOwnRight', 'mayTakeRequest', 'REQUEST_MOVES']) {
      expect((shared as Record<string, unknown>)[name]).toBeDefined();
    }
  });
});
