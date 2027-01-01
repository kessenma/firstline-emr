// apps/mobile/src/utils/statusBox.ts
//
// The colours of a small status box (the "No connection" line a server list shows, a send
// error): the status colour's own 10% tint over the card it sits on, words in the status's
// text colour and notes in the plain text colour. That is the pair the shared theme checks for
// 4.5:1 in both modes (packages/shared/src/theme/semantic.ts, "on its own 10% tint"). The old
// box used `errorLight`, a light pink in dark mode too, where the grey note and the outline
// button read poorly (admin parity M7). Pure.

/** The theme colours a status box reads. */
export interface StatusBoxTokens {
  surface: string;
  text: string;
  errorText: string;
}

export interface StatusBoxColors {
  background: string;
  border: string;
  /** The status words ("No connection. …"). */
  text: string;
  /** A note under them. */
  note: string;
  /** The icon beside the words. */
  icon: string;
}

function rgb(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** `fg` at `alpha` over `ground`, as a hex colour; `fg` with that alpha when either isn't hex. */
export function tintOver(fg: string, alpha: number, ground: string): string {
  const a = rgb(fg);
  const b = rgb(ground);
  if (!a || !b) {
    const hexAlpha = Math.round(alpha * 255).toString(16).padStart(2, '0');
    return `${fg}${hexAlpha}`;
  }
  const mix = a.map((c, i) => Math.round(c * alpha + b[i] * (1 - alpha)));
  return `#${mix.map(c => c.toString(16).padStart(2, '0')).join('')}`;
}

/** An error box on a card (`colors.surface`), readable in light and dark. */
export function errorBoxColors(colors: StatusBoxTokens): StatusBoxColors {
  return {
    background: tintOver(colors.errorText, 0.1, colors.surface),
    border: colors.errorText,
    text: colors.errorText,
    note: colors.text,
    icon: colors.errorText,
  };
}
