/**
 * The button section of apps/web/styles/theme.generated.css (design-system plan D8): heights,
 * label sizes, icon sizes, radius and focus ring from buttons.ts as CSS variables. Only the new
 * Button intents in apps/web/components/ui/button.tsx read them; the old variant names keep
 * their own classes, so nothing on screen changes when these numbers are added.
 *
 * Kept apart from themeCss.ts so other generator sections (fonts, type roles) merge cleanly.
 */

import { buttonFocusRing, buttonIconGap, buttonLabelWeight, buttonSizeSpecs, radius } from './buttons';

const rem = (px: number) => `${Number((px / 16).toFixed(4))}rem`;

/** `--button-*` variables, one per number, as `[name, value]` pairs in the order written. */
export function buttonCssVariables(): [string, string][] {
  const vars: [string, string][] = [
    ['--button-radius', rem(radius.control)],
    ['--button-ring-width', `${buttonFocusRing.width}px`],
    ['--button-ring-offset', `${buttonFocusRing.offset}px`],
    ['--button-gap', rem(buttonIconGap)],
    ['--button-font-weight', String(buttonLabelWeight.web)],
  ];
  for (const [size, spec] of Object.entries(buttonSizeSpecs)) {
    const web = spec.web;
    vars.push([`--button-height-${size}`, rem(web.height)]);
    if (web.coarseHeight !== undefined) vars.push([`--button-height-${size}-coarse`, rem(web.coarseHeight)]);
    if (web.paddingX !== undefined) vars.push([`--button-padding-x-${size}`, rem(web.paddingX)]);
    if (web.label) {
      vars.push([`--button-label-${size}`, rem(web.label.fontSize)]);
      vars.push([`--button-label-${size}-leading`, rem(web.label.lineHeight)]);
    }
    vars.push([`--button-icon-size-${size}`, rem(web.icon)]);
  }
  return vars;
}

/** The section appended to the web theme file (in the components layer: these are the button
 * component's own numbers, not theme colours). */
export function webButtonCss(): string {
  return [
    '/* Buttons (buttons.ts, plan D8). Read only by the new Button intents (intent=...);',
    '   the old variant names keep their own classes. */',
    '@layer components {',
    '  :root {',
    ...buttonCssVariables().map(([name, value]) => `    ${name}: ${value};`),
    '  }',
    '}',
    '',
  ].join('\n');
}
