// packages/shared/src/i18n/rich.ts
//
// Messages that hold more than text: a value that is an element (an icon next to a word),
// and sentences with elements inside (`<T>`). Shared by `react.ts` and the two `auto`
// modules. Needs React, so nothing in `index.ts` imports it.
import { Fragment, cloneElement, createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import type { I18n, MessageValues } from "./core";

// Private-use characters that stand in for an element while the text is formatted.
const NODE_OPEN = "\ue000";
const NODE_CLOSE = "\ue001";
const LESS_THAN = "\ue002";

interface Prepared {
  values: Record<string, string | number>;
  nodes: ReactNode[];
}

/**
 * Values as React would draw them between tags: nothing for null, undefined, true and
 * false; text for strings and numbers; anything else (an element, a list) is kept aside and
 * put back after the text is formatted.
 */
function prepare(values: Readonly<Record<string, unknown>> | undefined, escapeTags: boolean): Prepared {
  const out: Prepared = { values: {}, nodes: [] };
  if (!values) return out;
  for (const name of Object.keys(values)) {
    const v = values[name];
    if (v === null || v === undefined || typeof v === "boolean") out.values[name] = "";
    else if (typeof v === "number") out.values[name] = v;
    else if (typeof v === "string" || typeof v === "bigint") {
      const text = String(v);
      out.values[name] = escapeTags ? text.replace(/</g, LESS_THAN) : text;
    } else {
      out.values[name] = NODE_OPEN + out.nodes.length + NODE_CLOSE;
      out.nodes.push(v as ReactNode);
    }
  }
  return out;
}

/** Text with stand-ins, as a list of strings and the elements they stood for. */
function weave(text: string, nodes: ReactNode[], unescape: boolean): ReactNode[] {
  const out: ReactNode[] = [];
  const pieces = text.split(new RegExp(`${NODE_OPEN}(\\d+)${NODE_CLOSE}`));
  for (let i = 0; i < pieces.length; i++) {
    if (i % 2 === 1) out.push(nodes[Number(pieces[i])]);
    else if (pieces[i] !== "") out.push(unescape ? pieces[i].split(LESS_THAN).join("<") : pieces[i]);
  }
  return out;
}

const fragment = (items: ReactNode[]): ReactNode =>
  items.length === 1 && typeof items[0] === "string" ? items[0] : createElement(Fragment, null, ...items);

/**
 * A message whose values sit between tags (`<p>Hello {name}</p>` after marking). A string
 * when every value is text, which is the usual case; otherwise the pieces in order.
 */
export function formatChildren(
  i18n: I18n,
  message: string,
  values: Readonly<Record<string, unknown>> | undefined,
): ReactNode {
  const prepared = prepare(values, false);
  const text = i18n.t(message, prepared.values as MessageValues);
  if (prepared.nodes.length === 0) return text;
  return fragment(weave(text, prepared.nodes, false));
}

/**
 * A translated sentence with elements inside: `Hello <0>{name}</0>` plus the elements that
 * `<0>`, `<1>` ... stand for. Returns null when there is no translation or the translation's
 * tags do not fit, and the caller then draws the English children as written.
 */
export function formatRich(
  i18n: I18n,
  message: string,
  values: Readonly<Record<string, unknown>> | undefined,
  components: readonly ReactElement[] | undefined,
  context?: string,
): ReactNode | null {
  if (!i18n.has(message, { context })) return null;
  const prepared = prepare(values, true);
  const text = i18n.t(message, prepared.values as MessageValues, { context });

  interface Frame {
    index: number;
    kids: ReactNode[];
  }
  const stack: Frame[] = [{ index: -1, kids: [] }];
  const tag = /<(\d+)>|<\/(\d+)>|<(\d+)\/>/g;
  let last = 0;
  const addText = (to: number) => {
    if (to > last) stack[stack.length - 1].kids.push(...weave(text.slice(last, to), prepared.nodes, true));
  };
  for (let m = tag.exec(text); m; m = tag.exec(text)) {
    addText(m.index);
    last = m.index + m[0].length;
    if (m[1] !== undefined) {
      stack.push({ index: Number(m[1]), kids: [] });
    } else {
      const index = Number(m[2] ?? m[3]);
      const element = components?.[index];
      if (!isValidElement(element)) return null;
      let kids: ReactNode[] | null = null;
      if (m[2] !== undefined) {
        const frame = stack.pop();
        if (!frame || frame.index !== index || stack.length === 0) return null;
        kids = frame.kids;
      }
      stack[stack.length - 1].kids.push(kids ? cloneElement(element, undefined, ...kids) : element);
    }
  }
  addText(text.length);
  if (stack.length !== 1) return null;
  return createElement(Fragment, null, ...stack[0].kids);
}
