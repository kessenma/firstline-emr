// Shared drawing parts for the docs illustrations (see README.md).
// Every part returns an SVG string. Colours never appear here: parts only set class names, and
// the style block in STYLE (and app/global.css on the site) maps them to the palette variables.

export const WIDTH = 640;
export const GROUND = 242;

/** Round to one decimal, no trailing zeros. */
export const n = (v) => {
  const r = Math.round(v * 10) / 10;
  return Object.is(r, -0) ? "0" : String(r);
};

/** Tagged template for path data: numbers are rounded with n(). */
export const D = (strings, ...vals) =>
  strings.reduce((out, s, i) => out + s + (i < vals.length ? (typeof vals[i] === "number" ? n(vals[i]) : vals[i]) : ""), "");

const attrs = (o) =>
  Object.entries(o)
    .filter(([, v]) => v !== undefined && v !== null && v !== false && v !== "")
    .map(([k, v]) => ` ${k}="${typeof v === "number" ? n(v) : v}"`)
    .join("");

export const path = (d, cls) => `<path${attrs({ class: cls, d })}/>`;
export const rect = (x, y, w, h, rx, cls, extra = {}) =>
  `<rect${attrs({ class: cls, x, y, width: w, height: h, rx, ...extra })}/>`;
export const circle = (cx, cy, r, cls) => `<circle${attrs({ class: cls, cx, cy, r })}/>`;
export const ellipse = (cx, cy, rx, ry, cls) => `<ellipse${attrs({ class: cls, cx, cy, rx, ry })}/>`;
export const group = (inner, transform) => `<g${attrs({ transform })}>${inner}</g>`;
/** Mirror a part around the vertical line x = cx. */
export const mirror = (inner, cx) => group(inner, `translate(${n(2 * cx)} 0) scale(-1 1)`);

/**
 * Class vocabulary. Default for every shape: paper fill, ink outline, 1.6 stroke, round joins.
 *   line         outline only (no fill)
 *   faint        light guide line (canopy, ground, callouts), no fill
 *   row          thick faint line standing in for a line of text
 *   row-ink      the same in ink, for a heading
 *   tint         light teal fill (hair, head coverings, highlighted areas)
 *   ink          solid ink fill (shoes, small solid marks)
 *   accent       solid accent fill, no outline (badges, dots)
 *   accent-line  accent outline, no fill
 *   accent-edge  accent outline with paper fill (a highlighted card)
 *   link         dashed accent line (data moving between things)
 *   warm         warm outline with paper fill (waiting, urgent)
 *   warm-line    warm outline, no fill
 *   screen       faint ink wash for a small screen
 *   detail       solid faint fill, no outline (LEDs, notches)
 *   optional     dashed outline (optional parts)
 */
export const STYLE = [
  ".fl-ill{--fl-ink:#236261;--fl-accent:#359d98;--fl-faint:#bcd5d2;--fl-paper:#fbfdfd;--fl-warm:#e07a45;--fl-tint:#d5ebe8}",
  "@media (prefers-color-scheme:dark){.fl-ill{--fl-ink:#abe4dd;--fl-accent:#4db4ad;--fl-faint:#2b4a49;--fl-paper:#071415;--fl-warm:#ffa270;--fl-tint:#1d4645}}",
  ".fl-ill *{fill:var(--fl-paper);stroke:var(--fl-ink);stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}",
  ".fl-ill .line{fill:none}",
  ".fl-ill .faint{fill:none;stroke:var(--fl-faint)}",
  ".fl-ill .row{fill:none;stroke:var(--fl-faint);stroke-width:2.4}",
  ".fl-ill .row-ink{fill:none;stroke-width:2.4}",
  ".fl-ill .tint{fill:var(--fl-tint)}",
  ".fl-ill .ink{fill:var(--fl-ink)}",
  ".fl-ill .accent{fill:var(--fl-accent);stroke:none}",
  ".fl-ill .accent-line{fill:none;stroke:var(--fl-accent)}",
  ".fl-ill .accent-edge{stroke:var(--fl-accent);stroke-width:1.8}",
  ".fl-ill .link{fill:none;stroke:var(--fl-accent);stroke-dasharray:3 5}",
  ".fl-ill .warm{stroke:var(--fl-warm)}",
  ".fl-ill .warm-line{fill:none;stroke:var(--fl-warm)}",
  ".fl-ill .screen{fill:var(--fl-ink);stroke:none;opacity:.25}",
  ".fl-ill .detail{fill:var(--fl-faint);stroke:none}",
  ".fl-ill .optional{stroke-dasharray:4 4}",
].join("");

// ------------------------------------------------------------------ people

function hairBack(x, hy, kind) {
  if (kind === "long")
    return path(D`M${x - 15} ${hy} C${x - 17} ${hy - 20} ${x + 17} ${hy - 20} ${x + 15} ${hy} L${x + 17} ${hy + 27} Q${x} ${hy + 31} ${x - 17} ${hy + 27} Z`, "tint");
  if (kind === "scarf")
    return path(D`M${x - 18} ${hy + 1} A18 18 0 0 1 ${x + 18} ${hy + 1} L${x + 20} ${hy + 29} Q${x} ${hy + 37} ${x - 20} ${hy + 29} Z`, "tint");
  if (kind === "bun") return circle(x + 5, hy - 15, 6.5, "tint");
  return "";
}

function headFront(x, hy, kind) {
  if (kind === "scarf") return circle(x, hy + 2, 11.5);
  let s = circle(x, hy, 14);
  if (kind === "short" || kind === "long" || kind === "bun")
    s += path(D`M${x - 14.6} ${hy + 3} C${x - 16.5} ${hy - 17.5} ${x + 16.5} ${hy - 17.5} ${x + 14.6} ${hy + 3} C${x + 12} ${hy - 6} ${x - 5} ${hy - 9} ${x - 14.6} ${hy + 3} Z`, "tint");
  if (kind === "crop")
    s += path(D`M${x - 13.8} ${hy - 3} C${x - 13} ${hy - 17} ${x + 13} ${hy - 17} ${x + 13.8} ${hy - 3} Q${x} ${hy - 9} ${x - 13.8} ${hy - 3} Z`, "tint");
  if (kind === "cap")
    s += path(D`M${x - 15.2} ${hy} C${x - 16.5} ${hy - 19} ${x + 16.5} ${hy - 19} ${x + 15.2} ${hy} Q${x} ${hy - 5} ${x - 15.2} ${hy} Z`, "tint");
  return s;
}

function forearm(ex, ey, hx, hy) {
  const L = Math.hypot(hx - ex, hy - ey);
  const a = (Math.atan2(hy - ey, hx - ex) * 180) / Math.PI;
  return rect(ex, ey - 4.75, L, 9.5, 4.75, undefined, { transform: `rotate(${n(a)} ${n(ex)} ${n(ey)})` }) + circle(hx, hy, 4.6);
}

export const smallPhone = (hx, hy) => rect(hx - 3, hy - 18, 12, 20, 2.5) + rect(hx - 1, hy - 16, 8, 14, 1, "screen");

/**
 * A standing person, facing the viewer. Head centre (x, hy); feet on GROUND.
 * hair: short | long | bun | crop | cap | scarf | none.  arm: down | phone | card | type.
 * acc: ["lanyard", "steth"]. coat: white coat over scrubs. flip: hold things in the other hand.
 * Returns { svg, hand: [x, y] } (hand = where a held thing is, after flipping).
 */
export function person({ x, hy = 76, hair = "short", arm = "down", acc = [], coat = false, flip = false, ground = GROUND }) {
  const sh = hy + 24;
  const hip = hy + 92;
  let g = hairBack(x, hy, hair);
  for (const lx of [x - 17, x + 3]) g += rect(lx, hip - 6, 14, ground - hip + 2, 3);
  g += path(D`M${x - 19} ${ground} L${x - 19} ${ground - 3} Q${x - 19} ${ground - 6} ${x - 15} ${ground - 6} L${x - 3} ${ground - 6} L${x - 3} ${ground} Z`, "ink");
  g += path(D`M${x + 3} ${ground} L${x + 3} ${ground - 6} L${x + 15} ${ground - 6} Q${x + 19} ${ground - 6} ${x + 19} ${ground - 3} L${x + 19} ${ground} Z`, "ink");
  g += rect(x - 5, hy + 8, 10, sh - hy - 4, 3);
  if (coat) {
    const bot = hip + 26;
    g += path(D`M${x - 15} ${hip + 4} L${x - 15} ${sh + 20} L${x + 15} ${sh + 20} L${x + 15} ${hip + 4} Z`);
    g += path(D`M${x - 26} ${bot} L${x - 23} ${sh + 12} Q${x - 23} ${sh} ${x - 11} ${sh} L${x - 8} ${sh} L${x - 1} ${sh + 30} L${x - 1} ${bot} Z`);
    g += path(D`M${x + 26} ${bot} L${x + 23} ${sh + 12} Q${x + 23} ${sh} ${x + 11} ${sh} L${x + 8} ${sh} L${x + 1} ${sh + 30} L${x + 1} ${bot} Z`);
    g += path(D`M${x - 15} ${sh + 16} L${x - 15} ${hip + 10} M${x + 8} ${sh + 44} L${x + 17} ${sh + 44}` + (arm === "down" ? D` M${x + 15} ${sh + 16} L${x + 15} ${hip + 10}` : ""), "line");
  } else {
    g += path(D`M${x - 22} ${hip} L${x - 23} ${sh + 12} Q${x - 23} ${sh} ${x - 11} ${sh} L${x + 11} ${sh} Q${x + 23} ${sh} ${x + 23} ${sh + 12} L${x + 22} ${hip} Z`);
    let det = acc.includes("lanyard") ? "" : D`M${x - 7} ${sh} L${x} ${sh + 10} L${x + 7} ${sh}`;
    det += D` M${x - 15} ${sh + 16} L${x - 15} ${hip - 10}`;
    if (arm === "down") det += D` M${x + 15} ${sh + 16} L${x + 15} ${hip - 10}`;
    g += path(det.trim(), "line");
  }
  if (acc.includes("lanyard")) {
    g += path(D`M${x - 8} ${sh + 1} L${x - 2} ${sh + 28} M${x + 8} ${sh + 1} L${x + 2} ${sh + 28}`, "line");
    g += rect(x - 5, sh + 28, 10, 13, 2, "accent");
  }
  if (acc.includes("steth")) {
    g += path(D`M${x - 9} ${sh + 1} C${x - 13} ${sh + 26} ${x - 6} ${sh + 34} ${x - 6} ${sh + 42} M${x + 9} ${sh + 1} C${x + 12} ${sh + 14} ${x + 8} ${sh + 22} ${x + 8} ${sh + 22}`, "accent-line");
    g += circle(x - 6, sh + 46, 4, "accent-edge");
  }
  let hand = null;
  if (arm === "phone" || arm === "card") {
    const ex = x + 16, ey = sh + 42, hx = x + 38, hyy = sh + 36;
    g += path(D`M${x + 15} ${sh + 16} L${x + 16} ${sh + 38}`, "line");
    g += arm === "phone" ? smallPhone(hx, hyy) : rect(hx - 2, hyy - 20, 18, 13, 2.5, "accent-edge");
    g += forearm(ex, ey, hx, hyy);
    hand = [hx + 3, hyy - 8];
  }
  if (arm === "type") {
    const ex = x + 16, ey = sh + 42, hx = x + 42, hyy = sh + 60;
    g += path(D`M${x + 15} ${sh + 16} L${x + 16} ${sh + 38}`, "line");
    g += forearm(ex, ey, hx, hyy);
    hand = [hx, hyy];
  }
  g += headFront(x, hy, hair);
  if (flip) {
    g = mirror(g, x);
    if (hand) hand = [2 * x - hand[0], hand[1]];
  }
  return { svg: g, hand };
}

/** A person seated on a stool, seen from the side, facing right; feet on GROUND. */
export function seated({ x, hy = 112, hair = "long", flip = false, phone = false, ground = GROUND }) {
  const sh = hy + 24;
  const seat = hy + 80;
  let g = path(D`M${x - 20} ${seat + 6} L${x - 25} ${ground} M${x + 22} ${seat + 6} L${x + 27} ${ground} M${x - 22} ${seat + 36} L${x + 24} ${seat + 36}`, "line");
  g += hairBack(x, hy, hair);
  g += rect(x - 5, hy + 8, 10, sh - hy - 4, 3);
  g += path(D`M${x - 21} ${seat} L${x - 22} ${sh + 12} Q${x - 22} ${sh} ${x - 11} ${sh} L${x + 11} ${sh} Q${x + 22} ${sh} ${x + 22} ${sh + 12} L${x + 21} ${seat} Z`);
  g += path(D`M${x - 6} ${sh} Q${x} ${sh + 7} ${x + 6} ${sh}`, "line");
  g += rect(x - 27, seat, 56, 7, 3);
  g += rect(x - 12, seat - 14, 54, 14, 6);
  g += rect(x + 28, seat - 10, 14, ground - seat + 6, 5);
  g += path(D`M${x + 28} ${ground} L${x + 28} ${ground - 6} L${x + 44} ${ground - 6} Q${x + 50} ${ground - 6} ${x + 50} ${ground - 2} L${x + 50} ${ground} Z`, "ink");
  let hand;
  if (phone) {
    const hx = x + 34, hyy = sh + 28;
    g += smallPhone(hx, hyy);
    g += forearm(x + 12, sh + 38, hx, hyy);
    hand = [hx + 3, hyy - 8];
  } else {
    g += forearm(x + 12, sh + 38, x + 30, seat - 18);
  }
  g += path(D`M${x + 13} ${sh + 16} L${x + 13} ${sh + 36}`, "line");
  g += headFront(x, hy, hair);
  if (flip) {
    g = mirror(g, x);
    if (hand) hand = [2 * x - hand[0], hand[1]];
  }
  return { svg: g, hand };
}

// ------------------------------------------------------------------ objects

export const ground = (x1 = 24, x2 = 616, y = GROUND) => path(D`M${x1} ${y} H${x2}`, "faint");

/** A large phone; returns the frame. Draw screen content inside (x+7 .. x+w-7). */
export function phone(x, y, w = 104, h = 192) {
  return (
    rect(x, y, w, h, Math.round(w / 6)) +
    rect(x + 7, y + 7, w - 14, h - 14, Math.round(w / 9.5)) +
    rect(x + w / 2 - 12, y + 13, 24, 5, 2.5, "detail") +
    rect(x + w / 2 - 12, y + h - 13, 24, 3.5, 1.75, "detail")
  );
}

/** A laptop whose screen's top-left corner is (x, y). */
export function laptop(x, y, w = 56, h = 40, rows = true) {
  let s = rect(x, y, w, h, 4) + rect(x + 4, y + 4, w - 8, h - 8, 2);
  if (rows) s += circle(x + 13, y + 14, 4) + path(D`M${x + 21} ${y + 14} H${x + w - 14} M${x + 10} ${y + 26} H${x + w - 12}`, "row");
  s += path(D`M${x - 8} ${y + h} H${x + w + 8} L${x + w + 4} ${y + h + 6} H${x - 4} Z`);
  return s;
}

/** A table: top at y, legs to the ground. */
export const desk = (x, w, y, g = GROUND) =>
  rect(x, y, w, 7, 3) + path(D`M${x + 10} ${y + 7} L${x + 10} ${g} M${x + w - 10} ${y + 7} L${x + w - 10} ${g}`, "line");

/** A stack of server units with a stand down to the ground. */
export function servers(x, y, { w = 50, count = 3, uh = 22, gap = 4, stand = true, g = GROUND } = {}) {
  let s = "";
  for (let i = 0; i < count; i++) {
    const yy = y + i * (uh + gap);
    s += rect(x, yy, w, uh, 4) + circle(x + 11, yy + uh / 2, 2.4, "detail") + path(D`M${x + 20} ${yy + uh / 2} H${x + w - 10}`, "row");
  }
  const bottom = y + count * (uh + gap) - gap;
  if (stand && bottom < g - 4) s += path(D`M${x + 8} ${bottom + 4} L${x + 8} ${g} M${x + w - 8} ${bottom + 4} L${x + w - 8} ${g}`, "line");
  return s;
}

/** A database cylinder. */
export function database(cx, top, rx = 22, h = 40, ry = 7, cls) {
  return (
    path(D`M${cx - rx} ${top} V${top + h} A${rx} ${ry} 0 0 0 ${cx + rx} ${top + h} V${top} Z`, cls) +
    path(D`M${cx - rx} ${top + h / 2} A${rx} ${ry} 0 0 0 ${cx + rx} ${top + h / 2}`, "line") +
    ellipse(cx, top, rx, ry, cls)
  );
}

/** A speech bubble with its tail at the bottom left (or right) and text rows inside. */
export function bubble(x, y, w, h, { tail = "left", rows = [], rtl = false, cls, rowCls = "row" } = {}) {
  const r = 8;
  const bottom =
    tail === "left"
      ? D`H${x + 22} L${x + 8} ${y + h + 10} L${x + 12} ${y + h} H${x + r}`
      : tail === "right"
        ? D`H${x + w - 12} L${x + w - 8} ${y + h + 10} L${x + w - 22} ${y + h} H${x + r}`
        : D`H${x + r}`;
  let s = path(
    D`M${x + r} ${y} H${x + w - r} Q${x + w} ${y} ${x + w} ${y + r} V${y + h - r} Q${x + w} ${y + h} ${x + w - r} ${y + h} ` +
      bottom +
      D` Q${x} ${y + h} ${x} ${y + h - r} V${y + r} Q${x} ${y} ${x + r} ${y} Z`,
    cls,
  );
  if (rows.length) {
    const step = (h - 8) / (rows.length + 1);
    const d = rows
      .map((len, i) => {
        const yy = y + 4 + step * (i + 1);
        return rtl ? D`M${x + w - 10} ${yy} H${x + w - 10 - len}` : D`M${x + 10} ${yy} H${x + 10 + len}`;
      })
      .join(" ");
    s += path(d, rowCls);
  }
  return s;
}

/** A document sheet with a heading row and text rows. */
export function sheet(x, y, w, h, { rows = [], heading = true, cls } = {}) {
  let s = rect(x, y, w, h, 6, cls);
  let yy = y + 14;
  if (heading) {
    s += path(D`M${x + 10} ${yy} H${x + w * 0.6}`, "row-ink");
    yy += 12;
  }
  if (rows.length) s += path(rows.map((len, i) => D`M${x + 10} ${yy + i * 10} H${x + 10 + len}`).join(" "), "row");
  return s;
}

export const cloudOffline = (cx, cy) =>
  group(path("M-13 8 H12 A7 7 0 0 0 12 -6 A10 10 0 0 0 -7 -7 A8 8 0 0 0 -13 8 Z") + path("M-15 -13 L15 13", "line"), `translate(${n(cx)} ${n(cy)})`);

export const bell = (cx, cy, cls) =>
  path(D`M${cx - 9} ${cy + 6} C${cx - 9} ${cy - 3} ${cx - 8} ${cy - 11} ${cx} ${cy - 11} C${cx + 8} ${cy - 11} ${cx + 9} ${cy - 3} ${cx + 9} ${cy + 6} L${cx + 12} ${cy + 9} H${cx - 12} Z`, cls) +
  path(D`M${cx - 3} ${cy + 12} A3 3 0 0 0 ${cx + 3} ${cy + 12} M${cx} ${cy - 11} V${cy - 14}`, "line");

export const envelope = (cx, cy) => rect(cx - 14, cy - 10, 28, 20, 3) + path(D`M${cx - 12} ${cy - 8} L${cx} ${cy + 2} L${cx + 12} ${cy - 8}`, "line");

/** A browser window (the web app). */
export function browser(x, y, w, h, { rows = true } = {}) {
  let s = rect(x, y, w, h, 5) + path(D`M${x} ${y + 10} H${x + w}`, "line");
  s += circle(x + 6, y + 5, 1.6, "detail") + circle(x + 11, y + 5, 1.6, "detail") + circle(x + 16, y + 5, 1.6, "detail");
  if (rows) s += path(D`M${x + 7} ${y + 18} H${x + w * 0.55} M${x + 7} ${y + 26} H${x + w * 0.75}`, "row");
  return s;
}

/** Two arrows chasing each other in a circle (syncing). */
export function syncArrows(cx, cy, r = 9) {
  const a = (deg) => [cx + r * Math.cos((deg * Math.PI) / 180), cy + r * Math.sin((deg * Math.PI) / 180)];
  const [x1, y1] = a(200), [x2, y2] = a(340), [x3, y3] = a(20), [x4, y4] = a(160);
  return path(
    D`M${x1} ${y1} A${r} ${r} 0 0 1 ${x2} ${y2} l-4.5 -0.6 M${x2} ${y2} l0.9 -4.4 M${x3} ${y3} A${r} ${r} 0 0 1 ${x4} ${y4} l4.5 0.6 M${x4} ${y4} l-0.9 4.4`,
    "accent-line",
  );
}

export const padlock = (cx, cy) =>
  rect(cx - 7, cy - 2, 14, 11, 2) + path(D`M${cx - 4.5} ${cy - 2} V${cy - 6} A4.5 4.5 0 0 1 ${cx + 4.5} ${cy - 6} V${cy - 2}`, "line");

export const camera = (cx, cy, cls) => rect(cx - 13, cy - 8, 18, 16, 3, cls) + path(D`M${cx + 5} ${cy - 3} L${cx + 13} ${cy - 7} V${cy + 7} L${cx + 5} ${cy + 3} Z`, cls);

/** A photo: frame, hills and a sun. */
export const photo = (x, y, w, h, cls) =>
  rect(x, y, w, h, 3, cls) +
  path(D`M${x + 3} ${y + h - 3} L${x + w * 0.38} ${y + h * 0.48} L${x + w * 0.6} ${y + h * 0.72} L${x + w * 0.74} ${y + h * 0.58} L${x + w - 3} ${y + h - 3}`, "line") +
  circle(x + w * 0.74, y + h * 0.28, Math.min(w, h) * 0.1, "accent");

/** A voice note: a play mark and level bars. */
export function voice(x, cy, cls = "accent-line") {
  const bars = [4, 9, 14, 8, 12, 5, 9];
  return path(D`M${x} ${cy - 5} L${x + 7} ${cy} L${x} ${cy + 5} Z`, "accent") + path(bars.map((b, i) => D`M${x + 14 + i * 5} ${cy - b / 2} V${cy + b / 2}`).join(" "), cls);
}

/** Swap mark: two opposite arrows (translation) inside a small circle. */
export const swapMark = (cx, cy, r = 14) =>
  circle(cx, cy, r, "accent-edge") +
  path(D`M${cx - 7} ${cy - 3} H${cx + 7} L${cx + 3.5} ${cy - 6.5} M${cx + 7} ${cy + 3} H${cx - 7} L${cx - 3.5} ${cy + 6.5}`, "accent-line");

export const key = (cx, cy) => circle(cx - 6, cy, 4.5) + path(D`M${cx - 1.5} ${cy} H${cx + 10} M${cx + 6} ${cy} V${cy + 4} M${cx + 10} ${cy} V${cy + 4}`, "line");

export const stethoscope = (cx, cy) =>
  path(D`M${cx - 9} ${cy - 14} C${cx - 11} ${cy + 2} ${cx - 4} ${cy + 6} ${cx} ${cy + 6} C${cx + 4} ${cy + 6} ${cx + 11} ${cy + 2} ${cx + 9} ${cy - 14} M${cx} ${cy + 6} V${cy + 10} C${cx} ${cy + 16} ${cx + 13} ${cy + 16} ${cx + 13} ${cy + 8}`, "accent-line") +
  circle(cx + 13, cy + 4, 4, "accent-edge");

/** A capsule tilted at 45 degrees. */
export const capsule = (cx, cy) =>
  group(rect(-12, -5, 24, 10, 5) + path("M0 -5 V5", "line") + path("M0 -5 H7 A5 5 0 0 1 7 5 H0 Z", "tint"), `translate(${n(cx)} ${n(cy)}) rotate(-40)`);

/** A hospital bed seen from the side. */
export const bed = (x, y, w = 46) =>
  path(D`M${x} ${y - 16} V${y + 12} M${x} ${y + 4} H${x + w} M${x + w} ${y - 4} V${y + 12}`, "line") +
  rect(x + 3, y - 4, w - 6, 8, 3) +
  rect(x + 4, y - 11, 12, 7, 3, "tint");

/** A checkbox row: box (ticked or not) and a text row. */
export const checkRow = (x, y, len, ticked) =>
  rect(x, y - 4, 8, 8, 2, ticked ? "accent-edge" : undefined) + (ticked ? path(D`M${x + 1.8} ${y} L${x + 3.6} ${y + 2} L${x + 6.4} ${y - 2}`, "accent-line") : "") + path(D`M${x + 14} ${y} H${x + 14 + len}`, "row");

/** A house outline (faint) for "at home" scenes. */
export const house = (x, w, wall, peak, g = GROUND) =>
  path(D`M${x - 10} ${wall + 8} L${x + w / 2} ${peak} L${x + w + 10} ${wall + 8} M${x} ${wall} V${g} M${x + w} ${wall} V${g}`, "faint");

/** Assemble a standalone SVG file. */
export function svgFile({ height, title, body }) {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" class="fl-ill" viewBox="0 0 ${WIDTH} ${height}" width="${WIDTH}" height="${height}" role="img">` +
    `<title>${title}</title><style>${STYLE}</style>${body}</svg>\n`
  );
}
