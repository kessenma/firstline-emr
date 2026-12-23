// Pictures for the docs pages listed in docs/features/docs-illustrations-plan.md (tech).
// Same conventions as scenes.mjs (see README.md): parts from parts.mjs, class names only, no text.
import {
  D, path, rect, circle,
  person, ground, phone, laptop, desk, servers, database, browser, bell, padlock,
} from "./parts.mjs";

// ------------------------------------------------------------------ small parts (this file only)

const dot = (x, y) => circle(x, y, 2.6, "accent");
/** A small arrowhead on a link, pointing right (dir 1) or left (dir -1). */
const head = (x, y, dir = 1) => path(D`M${x - 5 * dir} ${y - 4} L${x} ${y} L${x - 5 * dir} ${y + 4}`, "accent-line");
const tick = (cx, cy, cls = "accent-line") => path(D`M${cx - 4.5} ${cy} L${cx - 1.5} ${cy + 3} L${cx + 4.5} ${cy - 3.5}`, cls);
/** Ready / done: a ticked accent circle. */
const okMark = (cx, cy, r = 8) => circle(cx, cy, r, "accent-edge") + tick(cx, cy);
/** Waiting: a warm circle with clock hands. */
const waitMark = (cx, cy, r = 8) => circle(cx, cy, r, "warm") + path(D`M${cx} ${cy - r + 3.5} V${cy} L${cx + r - 4} ${cy + 2}`, "warm-line");
/** Stopped: a warm circle with a bar. */
const stopMark = (cx, cy, r = 12) => circle(cx, cy, r, "warm") + path(D`M${cx - r + 5} ${cy} H${cx + r - 5}`, "warm-line");
/** Undo: an arc with its arrowhead, in a small round button. */
const undoMark = (cx, cy, r = 14) =>
  circle(cx, cy, r, "accent-edge") +
  path(D`M${cx - 6} ${cy - 3} A7 7 0 1 1 ${cx - 1} ${cy + 7} M${cx - 6} ${cy - 3} l-1 -5.5 M${cx - 6} ${cy - 3} l5.5 -1`, "accent-line");

/** A document with a folded corner. */
function doc(x, y, w, h, { rows = [], cls, rowCls = "row" } = {}) {
  const f = Math.min(11, w / 4);
  let s = path(D`M${x + 4} ${y} H${x + w - f} L${x + w} ${y + f} V${y + h - 4} Q${x + w} ${y + h} ${x + w - 4} ${y + h} H${x + 4} Q${x} ${y + h} ${x} ${y + h - 4} V${y + 4} Q${x} ${y} ${x + 4} ${y} Z`, cls);
  s += path(D`M${x + w - f} ${y} V${y + f} H${x + w}`, "line");
  if (rows.length) s += path(rows.map((len, i) => D`M${x + 7} ${y + f + 8 + i * 9} H${x + 7 + len}`).join(" "), rowCls);
  return s;
}

/** A small patient card (avatar and two rows), vertically centred on y. */
const miniCard = (x, y, w = 40, cls = "accent-edge") =>
  rect(x, y - 11, w, 22, 5, cls) + circle(x + 10, y, 4.5) + path(D`M${x + 19} ${y - 3} H${x + w - 6} M${x + 19} ${y + 4} H${x + w - 12}`, "row");

/** Another records system (OpenEMR): a tower, drawn unlike Firstline's server stack. */
function tower(x, y, w = 64, h = 140) {
  let s = rect(x, y, w, h, 9);
  for (let i = 0; i < 3; i++) s += rect(x + 10, y + 14 + i * 15, w - 20, 8, 2.5) + circle(x + w - 17, y + 18 + i * 15, 1.6, "detail");
  const vy = y + 70;
  const len = Math.min(30, h - 70 - 26);
  const vents = [];
  for (let i = 0; i < 5; i++) vents.push(D`M${x + 16 + i * ((w - 32) / 4)} ${vy} V${vy + len}`);
  if (len >= 10) s += path(vents.join(" "), "faint");
  s += circle(x + w / 2, y + h - 12, 3, "accent");
  return s;
}

/** A terminal window: title bar, a prompt chevron with a command row, then output rows. */
function terminal(x, y, w, h, { rows = [], cmd = 0.5 } = {}) {
  let s = rect(x, y, w, h, 6) + path(D`M${x} ${y + 12} H${x + w}`, "line");
  s += circle(x + 7, y + 6, 1.6, "detail") + circle(x + 12, y + 6, 1.6, "detail") + circle(x + 17, y + 6, 1.6, "detail");
  const py = y + 25;
  s += path(D`M${x + 10} ${py - 4} L${x + 15} ${py} L${x + 10} ${py + 4}`, "accent-line");
  s += path(D`M${x + 21} ${py} H${x + 21 + (w - 34) * cmd}`, "row-ink");
  if (rows.length) s += path(rows.map((f, i) => D`M${x + 10} ${py + 12 + i * 10} H${x + 10 + (w - 22) * f}`).join(" "), "row");
  return s;
}

const clock = (cx, cy, r = 15) => circle(cx, cy, r) + path(D`M${cx} ${cy - r + 5} V${cy} L${cx + r - 6} ${cy + 3}`, "line");

/** A key whose bow can be filled (tint / accent) to match an app icon. */
const keyMark = (cx, cy, cls) => circle(cx - 7, cy, 5.5, cls) + path(D`M${cx - 1.5} ${cy} H${cx + 12} M${cx + 7} ${cy} V${cy + 5} M${cx + 11.5} ${cy} V${cy + 5}`, "line");

/** A round badge on a link line: paper circle with a part inside. */
const badge = (cx, cy, inner, r = 13) => circle(cx, cy, r) + inner;

// ------------------------------------------------------------------ OpenEMR

function openemrDirections() {
  let s = "";
  // FHIR files on the left.
  s += doc(52, 36, 62, 86) + doc(40, 46, 62, 86, { rows: [36, 44, 30, 40, 26] });
  // Firstline's server in the middle, OpenEMR on the right.
  s += servers(280, 46, { w: 76, count: 3, uh: 24, gap: 6, stand: false });
  s += tower(532, 30, 70, 118);
  // Rightward lane: a file is imported, patients are sent.
  const top = 70, bot = 108;
  s += path(D`M124 ${top} H268`, "link") + dot(124, top) + head(270, top);
  s += path(D`M366 ${top} H522`, "link") + dot(366, top) + head(524, top);
  // Leftward lane: patients are pulled, charts are exported to a file.
  s += path(D`M524 ${bot} H366`, "link") + dot(524, bot) + head(364, bot, -1);
  s += path(D`M270 ${bot} H124`, "link") + dot(270, bot) + head(122, bot, -1);
  for (const x of [170, 425]) s += miniCard(x, top) + miniCard(x, bot);
  return s;
}

function openemrSend() {
  let s = "";
  // The send panel: picked patients, checked first.
  s += browser(26, 26, 184, 148, { rows: false });
  const ys = [62, 100, 138];
  ys.forEach((y, i) => {
    s += circle(50, y, 8) + path(D`M66 ${y - 5} H132 M66 ${y + 5} H${[114, 120, 106][i]}`, "row");
    s += i < 2 ? okMark(186, y) : stopMark(186, y, 8);
  });
  // Ready patients go to OpenEMR; the one not ready stays.
  s += path("M200 62 C246 62 250 84 290 84", "link") + dot(200, 62) + head(292, 84);
  s += path("M200 100 C246 100 250 96 290 96", "link") + dot(200, 100) + head(292, 96);
  s += tower(298, 36, 58, 128);
  // In OpenEMR, close up: lists, a visit with vitals, and notes as documents.
  s += path("M356 46 L436 26 M356 154 L436 174", "faint");
  s += rect(436, 24, 178, 152, 12);
  s += circle(456, 46, 9) + path("M472 42 H534", "row-ink") + path("M472 52 H512", "row");
  s += path("M448 66 H602", "faint");
  [[80, 56], [94, 44], [108, 60]].forEach(([y, len]) => {
    s += rect(449, y - 3, 6, 6, 1.5, "accent") + path(D`M462 ${y} H${462 + len}`, "row");
  });
  s += rect(448, 122, 96, 42, 6);
  s += path("M456 143 H472 L478 134 L485 152 L491 138 L498 145 H536", "accent-line");
  s += doc(562, 76, 40, 50) + doc(554, 86, 40, 50, { rows: [20, 24, 14] });
  return s;
}

function fhirImportSteps() {
  let s = "";
  // Two ways in: a FHIR file, or a pull from the connected OpenEMR.
  s += doc(30, 28, 54, 70, { rows: [30, 36, 24, 32] });
  s += tower(34, 112, 46, 76);
  s += path("M92 63 C132 63 136 94 172 94", "link") + dot(92, 63) + head(174, 94);
  s += path("M88 147 C132 147 136 106 172 106", "link") + dot(88, 147) + head(174, 106);
  // The preview: counts per record type and one possible duplicate to decide. Nothing saved yet.
  s += browser(180, 26, 168, 152, { rows: false });
  [[52, 82], [68, 64], [84, 96]].forEach(([y, len]) => {
    s += rect(192, y - 3, 6, 6, 1.5, "accent") + path(D`M206 ${y} H${206 + len}`, "row") + path(D`M318 ${y} H334`, "row");
  });
  s += rect(190, 100, 148, 66, 8, "warm");
  s += circle(212, 122, 8) + path("M224 122 H238", "warm-line") + circle(250, 122, 8);
  s += path("M266 118 H322 M266 127 H306", "row");
  s += circle(206, 150, 4, "accent") + path("M216 150 H244", "row") + circle(266, 150, 4) + path("M276 150 H304", "row");
  // Import: the records are saved in Firstline, with a report and an undo.
  s += path("M352 102 H436", "link") + head(438, 102);
  s += rect(372, 94, 34, 16, 8, "accent");
  s += servers(444, 60, { w: 70, count: 3, uh: 24, gap: 6, stand: false });
  s += path("M520 102 H542", "faint");
  s += doc(546, 52, 58, 76, { rows: [34, 40, 26, 36, 30] });
  s += undoMark(575, 156);
  return s;
}

function openemrConnection() {
  let s = "";
  // Firstline: the server, and below it the pull key and the OpenEMR sign-in, stored encrypted.
  s += servers(36, 36, { w: 78, count: 3, uh: 24, gap: 6, stand: false });
  s += path("M75 120 V138", "faint");
  s += rect(28, 138, 94, 50, 10, "accent-edge");
  s += padlock(48, 164);
  s += keyMark(80, 156);
  s += rect(66, 168, 42, 11, 3) + circle(75, 173.5, 1.4, "detail") + circle(81, 173.5, 1.4, "detail") + circle(87, 173.5, 1.4, "detail") + circle(93, 173.5, 1.4, "detail");
  // OpenEMR with its two clients: pulling (holds only the public key) and sending (a person's sign-in).
  s += tower(546, 28, 66, 156);
  s += path("M522 62 H546 M522 114 H546", "faint");
  s += rect(424, 40, 98, 44, 9) + keyMark(474, 62);
  s += rect(424, 92, 98, 44, 9);
  s += circle(458, 107, 6) + path("M446 126 Q446 116 458 116 Q470 116 470 126", "line") + okMark(494, 114);
  // Pulling brings patients to Firstline; sending takes them to OpenEMR. Both over HTTPS.
  s += path("M420 62 H120", "link") + dot(420, 62) + head(118, 62, -1);
  s += path("M120 114 H420", "link") + dot(120, 114) + head(422, 114);
  s += badge(270, 62, padlock(270, 63), 12) + badge(270, 114, padlock(270, 115), 12);
  s += miniCard(176, 62, 40) + miniCard(330, 114, 40);
  return s;
}

// ------------------------------------------------------------------ command line

function cliKeyPairing() {
  let s = ground();
  // An admin makes a key in the web app: a one-time pairing code.
  s += desk(84, 104, 166);
  s += laptop(108, 120, 60, 42, false);
  s += rect(118, 134, 40, 14, 4, "accent-edge") + [126, 134, 142, 150].map((x) => circle(x, 141, 1.8, "accent")).join("");
  s += person({ x: 56, hair: "long", arm: "type" }).svg;
  // Firstline's server.
  s += servers(298, 106, { w: 62 });
  // The machine that gets the key: a terminal, and its private key in a file only its owner reads.
  s += desk(446, 160, 166);
  s += terminal(462, 86, 102, 64, { rows: [0.7, 0.5, 0.8], cmd: 0.6 });
  s += path("M513 150 V166", "line");
  s += doc(570, 104, 38, 62);
  s += keyMark(589, 128) + padlock(589, 150);
  // The code is typed on the machine once; the machine sends only its public key.
  s += path("M140 116 C176 20 430 14 500 82", "link") + dot(140, 116) + head(500, 82, 1);
  s += rect(298, 26, 48, 18, 5, "accent-edge") + [308, 317, 326, 335].map((x) => circle(x, 35, 1.8, "accent")).join("");
  s += path("M458 128 H366", "link") + head(364, 128, -1);
  s += badge(412, 128, keyMark(414, 128));
  return s;
}

function cliScheduledRun() {
  let s = "";
  // A scheduled job runs the command on the backup host.
  s += terminal(96, 54, 140, 92, { rows: [0.8, 0.55, 0.7, 0.4] });
  s += clock(94, 52, 17);
  // Done: a new export file; the oldest kept file is removed.
  s += path("M240 74 C270 74 272 52 300 52", "link") + head(302, 52);
  s += okMark(266, 64, 9);
  const xs = [308, 362, 416, 470];
  xs.forEach((x, i) => {
    s += doc(x, 24, 42, 54, { rows: [22, 26, 18], cls: i === 0 ? "accent-edge" : undefined });
  });
  s += doc(530, 24, 42, 54, { cls: "faint optional" });
  // Needs a decision: the run waits, admins get a notice, an admin decides in the web app.
  s += path("M240 126 C270 126 272 150 300 150", "link") + head(302, 150);
  s += rect(308, 130, 66, 40, 8, "warm");
  s += circle(326, 150, 6.5) + circle(346, 150, 6.5) + waitMark(364, 132, 7);
  s += path("M380 150 H412", "link") + head(414, 150);
  s += bell(432, 152, "accent-edge");
  s += path("M452 150 H486", "link") + head(488, 150);
  s += browser(494, 112, 116, 72, { rows: false });
  s += rect(504, 132, 96, 24, 5, "warm") + circle(516, 144, 5) + path("M528 144 H566", "row");
  s += circle(510, 170, 3.5, "accent") + path("M518 170 H538", "row") + circle(556, 170, 3.5) + path("M564 170 H584", "row");
  return s;
}

// ------------------------------------------------------------------ developers

function chartAccessChecks() {
  let s = "";
  // Requests from the web app and the phone.
  s += browser(26, 30, 86, 58);
  s += rect(50, 104, 38, 66, 8) + rect(56, 112, 26, 46, 3, "screen");
  s += path("M114 60 C140 60 140 90 164 90 M92 136 C130 136 140 90 164 90", "link");
  // Three questions in order: who is calling, what kind of account, may they open this chart.
  const xs = [214, 326, 438];
  s += path(D`M164 90 H${xs[2]} M${xs[2] + 34} 90 H518`, "link") + head(520, 90);
  for (const x of xs) s += circle(x, 90, 34) + circle(x, 90, 28, "faint");
  // 1 the session: a person.
  s += circle(214, 80, 8.5) + path("M199 106 Q199 92 214 92 Q229 92 229 106 Z");
  // 2 the account type, read from the database on each request: a staff badge.
  s += rect(305, 74, 24, 32, 4) + rect(313, 78, 8, 3, 1.5, "detail") + circle(317, 89, 4.5) + path("M311 99 H323", "row");
  s += database(343, 84, 9, 18, 3);
  // 3 the chart rule: a chart and its care team.
  s += rect(422, 68, 32, 40, 4) + path("M429 77 H445", "row-ink") + path("M429 86 H441", "row");
  s += circle(430, 99, 3.2) + circle(438, 99, 3.2, "accent") + circle(446, 99, 3.2);
  // The chart opens.
  s += rect(526, 26, 88, 128, 10, "accent-edge");
  s += circle(544, 46, 8) + path("M558 42 H600", "row-ink") + path("M558 51 H586", "row");
  s += path("M536 66 H604", "faint");
  s += path("M538 86 H550 L555 78 L561 94 L566 82 L571 88 H602", "accent-line");
  s += path("M538 110 H590 M538 122 H574 M538 134 H596", "row");
  return s;
}

function signInSecondStep() {
  let s = "";
  // 1 The password.
  s += browser(24, 40, 110, 100, { rows: false });
  s += path("M36 64 H90", "row-ink");
  s += rect(36, 78, 86, 18, 4) + [46, 56, 66, 76, 86, 96].map((x) => circle(x, 87, 2, "ink")).join("");
  s += rect(36, 106, 40, 14, 7, "accent");
  // A short-lived login token comes back.
  s += path("M138 90 H160", "link") + head(162, 90);
  s += rect(166, 76, 40, 28, 6, "warm") + waitMark(186, 90, 7);
  // 2 One second step: a passkey, an authenticator code or a Telegram approval.
  const ys = [42, 90, 138];
  const tiles = [
    (y) => keyMark(272, y),
    (y) => rect(260, y - 13, 22, 26, 4) + [265, 271, 277].map((x) => circle(x, y, 1.7, "ink")).join(""),
    (y) => path(D`M260 ${y - 9} H284 Q288 ${y - 9} 288 ${y - 5} V${y + 3} Q288 ${y + 7} 284 ${y + 7} H268 L262 ${y + 12} L263 ${y + 7} H260 Q256 ${y + 7} 256 ${y + 3} V${y - 5} Q256 ${y - 9} 260 ${y - 9} Z`) + tick(272, y - 1),
  ];
  ys.forEach((y, i) => {
    s += path(D`M210 90 C228 90 228 ${y} 244 ${y}`, "link");
    s += rect(246, y - 20, 52, 40, 9) + tiles[i](y);
    s += path(D`M302 ${y} C320 ${y} 320 90 336 90`, "link");
  });
  s += dot(210, 90);
  // 3 The proof, used to sign in again: the session opens.
  s += rect(338, 74, 42, 32, 7, "accent-edge") + tick(359, 90);
  s += path("M384 90 H420", "link") + head(422, 90);
  s += browser(428, 30, 186, 120, { rows: false });
  s += circle(448, 60, 9) + path("M464 56 H540", "row-ink") + path("M464 65 H510", "row");
  s += path("M440 80 H602", "faint");
  [96, 116, 136].forEach((y, i) => {
    s += rect(441, y - 4, 7, 7, 1.5, "accent") + path(D`M456 ${y} H${[540, 512, 556][i]}`, "row");
  });
  return s;
}

function recordsAndLogs() {
  let s = ground();
  // Records: rows in the database that say who did what, read by admins.
  s += person({ x: 56, hair: "crop", acc: ["lanyard"] }).svg;
  s += rect(104, 32, 196, 186, 12);
  s += database(128, 46, 12, 20, 4) + path("M150 52 H232", "row-ink");
  s += path("M116 84 H288", "faint");
  [102, 126, 150, 174, 198].forEach((y, i) => {
    s += circle(126, y - 3, 4) + path(D`M119 ${y + 7} Q119 ${y + 2} 126 ${y + 2} Q133 ${y + 2} 133 ${y + 7}`, "line") + path(D`M142 ${y} H${[214, 196, 226, 204, 218][i]}`, "row") + rect(266, y - 5, 10, 10, 2.5, "accent");
  });
  // Server logs: what the containers print, ids and error kinds only, read by IT.
  s += servers(334, 112, { w: 56 });
  s += path("M394 136 H412", "link") + head(414, 136);
  s += rect(418, 32, 136, 186, 10) + path("M418 46 H554", "line");
  s += circle(426, 39, 1.6, "detail") + circle(432, 39, 1.6, "detail") + circle(438, 39, 1.6, "detail");
  const seg = [[10, 22, 14], [10, 16, 26], [10, 28, 8], [10, 20, 18], [10, 14, 24], [10, 24, 12], [10, 18, 20], [10, 26, 10], [10, 12, 22]];
  seg.forEach((parts, i) => {
    const y = 62 + i * 17;
    let x = 430;
    s += path(parts.map((len) => { const d = D`M${x} ${y} H${x + len}`; x += len + 7; return d; }).join(" "), "row");
  });
  s += person({ x: 588, hair: "cap", flip: true }).svg;
  return s;
}

function migrationWatermark() {
  let s = "";
  // The journal: migrations in time order.
  const xs = [32, 88, 144, 200, 256, 312];
  s += path("M32 124 H356", "faint");
  xs.forEach((x, i) => {
    const neu = i >= 4;
    s += doc(x, 40, 44, 58, { rows: [24, 28, 18], cls: neu ? "accent-edge" : undefined });
    s += neu ? circle(x + 22, 124, 5, "accent-edge") : okMark(x + 22, 124, 7);
  });
  // The newest migration this database has applied: the watermark.
  s += path("M250 26 V140", "accent-line") + path("M250 26 L262 30.5 L250 35 Z", "accent");
  // The one-shot migrate step applies the newer ones, then the new web app starts.
  s += path("M360 69 H420", "link") + dot(360, 69) + head(422, 69);
  s += rect(428, 30, 92, 120, 12, "faint");
  s += database(474, 56, 26, 58, 8);
  s += path("M524 90 H554", "link") + head(556, 90);
  s += browser(562, 62, 54, 56);
  return s;
}

function demoRequestRules() {
  let s = "";
  // A visitor's request, from the web or the phone.
  s += browser(28, 36, 82, 56);
  s += rect(50, 110, 38, 64, 8) + rect(56, 118, 26, 44, 3, "screen");
  s += path("M112 64 C140 64 140 100 168 100 M92 142 C130 142 140 100 168 100", "link") + head(170, 100);
  // One table decides: allow, block or simulate.
  s += rect(176, 34, 120, 132, 10);
  s += path("M190 54 H256", "row-ink") + path("M188 70 H284", "faint");
  const rows = [[92, (x, y) => circle(x, y, 5, "accent")], [118, (x, y) => circle(x, y, 5, "warm")], [144, (x, y) => circle(x, y, 5, "optional")]];
  for (const [y, mark] of rows) s += mark(196, y) + path(D`M210 ${y} H272`, "row");
  // Allow: stored for real, undone by the next reset.
  s += path("M300 92 C340 92 344 54 384 54 H468", "link") + head(470, 54);
  s += database(500, 34, 24, 40, 7) + undoMark(560, 54, 13);
  // Block: refused.
  s += path("M300 118 C344 118 344 108 468 108", "link") + head(470, 108);
  s += stopMark(490, 108, 14);
  // Simulate: answered as if it worked, nothing stored.
  s += path("M300 144 C340 144 344 162 468 162", "link") + head(470, 162);
  s += okMark(490, 162, 14);
  s += database(552, 142, 24, 40, 7, "optional");
  return s;
}

// ------------------------------------------------------------------ publishing

function pushSigningKey() {
  let s = "";
  // Firstline's key reaches the shared app; your server, signing with your key, reaches your copy.
  s += rect(36, 34, 96, 44, 10) + keyMark(84, 56, "tint");
  s += servers(36, 112, { w: 64, count: 2, uh: 24, gap: 6, stand: false });
  s += badge(118, 136, keyMark(120, 136, "accent"), 16);
  // The push service.
  s += rect(282, 62, 108, 76, 14) + bell(336, 100, "accent-edge");
  s += path("M136 56 C210 56 226 86 278 86", "link") + dot(136, 56) + head(280, 86);
  s += path("M138 136 C210 136 226 114 278 114", "link") + head(280, 114);
  s += path("M394 86 C450 86 456 51 520 51", "link") + head(522, 51);
  s += path("M394 114 C450 114 456 149 520 149", "link") + head(522, 149);
  // Two phones: the shared app and your own copy, each with the icon that matches its key.
  const phones = [[528, 8, "tint"], [528, 106, "accent"]];
  for (const [x, y, cls] of phones) {
    s += phone(x, y, 56, 86);
    s += rect(x + 10, y + 24, 36, 11, 4, "accent-edge") + path(D`M${x + 16} ${y + 29.5} H${x + 38}`, "row");
    s += rect(x + 18, y + 46, 20, 20, 6, cls);
  }
  return s;
}

export default [
  { name: "openemr-directions", height: 180, draw: openemrDirections,
    title: "FHIR files on the left, Firstline's server in the middle and an OpenEMR server on the right. Patients move both ways: a file comes in and charts go out to a file; patients are sent to OpenEMR and pulled from it." },
  { name: "openemr-send-check", height: 200, draw: openemrSend,
    title: "Three picked patients are checked first: two are ready and go to the OpenEMR server, one is not ready and stays. Close up, the patient in OpenEMR has lists, a visit with vitals and the notes as documents." },
  { name: "fhir-import-steps", height: 200, draw: fhirImportSteps,
    title: "A FHIR file or a pull from OpenEMR leads to a preview with counts and one possible duplicate to decide. Only after the import button do the records reach Firstline's server, with a report and an undo button." },
  { name: "openemr-connection", height: 200, draw: openemrConnection,
    title: "Firstline's server keeps its key and the OpenEMR sign-in in a locked store. OpenEMR holds two clients: one for pulling, with only a copy of the public key, and one for sending, signed in by a person. Patients are pulled one way and sent the other, each over a locked connection." },
  { name: "cli-key-pairing", height: 256, draw: cliKeyPairing,
    title: "An admin at a laptop gets a one-time pairing code that is typed into a terminal on another machine. That machine keeps its private key in a locked file and sends only its public key to Firstline's server." },
  { name: "cli-scheduled-run", height: 200, draw: cliScheduledRun,
    title: "A terminal with a clock runs a scheduled command. When it finishes, a new export file joins the kept files and the oldest is removed. When an import finds possible duplicates, the run waits, admins get a notice, and an admin decides in the web app." },
  { name: "chart-access-checks", height: 180, draw: chartAccessChecks,
    title: "A request from the web app or the phone passes three checks in order: who is calling, what kind of account it is, and whether the chart's rule lets them open it. Then the chart opens." },
  { name: "sign-in-second-step", height: 180, draw: signInSecondStep,
    title: "A password brings back a short-lived login token. One second step follows: a passkey, an authenticator code or a Telegram approval. It gives a proof, which signs in and opens the session." },
  { name: "records-and-logs", height: 256, draw: recordsAndLogs,
    title: "On the left an admin beside the records: database rows that each name a person and an action. On the right an IT person beside a server's log, whose rows hold only short ids." },
  { name: "migration-watermark", height: 180, draw: migrationWatermark,
    title: "Migrations in time order, with a marker after the newest one the database has applied. The two after the marker go into the database in a one-shot step, and then the web app starts." },
  { name: "demo-request-rules", height: 200, draw: demoRequestRules,
    title: "A request from the web or the phone meets one table of rules. It is allowed and stored until the next reset, blocked, or answered as if it worked with nothing stored." },
  { name: "push-signing-key", height: 200, draw: pushSigningKey,
    title: "Two keys and two phones on either side of a push service. Firstline's key reaches the shared app; your server, signing with your own key, reaches your own copy of the app." },
];
