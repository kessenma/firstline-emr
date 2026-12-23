// Pictures for the docs pages listed in docs/features/docs-illustrations-plan.md (clinical).
// Same conventions as scenes.mjs (see README.md): parts from parts.mjs, class names only, no text.
import {
  D, GROUND, n, path, rect, circle, ellipse, group, mirror,
  person, seated, ground, phone, laptop, desk, servers, database, bubble, sheet, smallPhone,
  cloudOffline, bell, envelope, browser, syncArrows, padlock, camera, photo, voice, swapMark,
  key, stethoscope, capsule, bed, checkRow, house,
} from "./parts.mjs";

// ------------------------------------------------------------------ small local parts

const dot = (x, y) => circle(x, y, 2.6, "accent");
/** A small arrowhead on a link, pointing right (dir 1) or left (dir -1). */
const head = (x, y, dir = 1) => path(D`M${x - 5 * dir} ${y - 4} L${x} ${y} L${x - 5 * dir} ${y + 4}`, "accent-line");
/** The same, pointing down (dir 1) or up (dir -1). */
const headV = (x, y, dir = 1) => path(D`M${x - 4} ${y - 5 * dir} L${x} ${y} L${x + 4} ${y - 5 * dir}`, "accent-line");

/** Faint circle round a held phone and two lines to its close-up (to the right, or left with dir -1). */
function callout([cx, cy], px, top, bottom, dir = 1) {
  return (
    circle(cx, cy, 18, "faint") +
    path(D`M${cx + 13 * dir} ${cy - 12.5} L${px} ${top} M${cx + 13 * dir} ${cy + 12.5} L${px} ${bottom}`, "faint")
  );
}

/** A small head-and-shoulders mark for a person in a list. */
const bust = (cx, cy, cls) =>
  path(D`M${cx - 9} ${cy + 9} Q${cx - 9} ${cy + 1} ${cx} ${cy + 1} Q${cx + 9} ${cy + 1} ${cx + 9} ${cy + 9} Z`, cls) + circle(cx, cy - 5, 5, cls);

/** A clock face (time, waiting). */
const clock = (cx, cy, r = 9, cls) =>
  circle(cx, cy, r, cls) + path(D`M${cx} ${cy - r * 0.55} V${cy} L${cx + r * 0.45} ${cy + r * 0.3}`, cls === "warm" ? "warm-line" : "line");

/** A round tick badge (done, approved, allowed). */
const tick = (cx, cy, r = 9) =>
  circle(cx, cy, r, "accent-edge") + path(D`M${cx - r * 0.42} ${cy + 0.5} L${cx - r * 0.08} ${cy + r * 0.38} L${cx + r * 0.45} ${cy - r * 0.35}`, "accent-line");

/** A code field: six boxes, each hiding one character as a dot. */
function codeBoxes(x, y, w = 9, gap = 3) {
  let s = "";
  for (let i = 0; i < 6; i++) {
    const bx = x + i * (w + gap);
    s += rect(bx, y, w, w + 2, 2) + circle(bx + w / 2, y + (w + 2) / 2, 1.4, "ink");
  }
  return s;
}

/** A QR-like square: three corner marks and a few modules. */
function qr(x, y, s, cls) {
  const f = s * 0.3;
  const finder = (fx, fy) => rect(fx, fy, f, f, 1.5, "line") + rect(fx + f * 0.3, fy + f * 0.3, f * 0.4, f * 0.4, 0.8, "ink");
  let out = rect(x - 4, y - 4, s + 8, s + 8, 3, cls);
  out += finder(x, y) + finder(x + s - f, y) + finder(x, y + s - f);
  const m = s * 0.11;
  const cells = [[0.45, 0.05], [0.45, 0.25], [0.6, 0.45], [0.05, 0.45], [0.25, 0.45], [0.45, 0.6], [0.75, 0.6], [0.6, 0.78], [0.85, 0.85], [0.45, 0.85], [0.85, 0.45]];
  for (const [u, v] of cells) out += rect(x + u * s, y + v * s, m, m, 0.6, "ink");
  return out;
}

/** A rounded button. */
const pill = (x, y, w, h = 12, cls = "accent") => rect(x, y, w, h, h / 2, cls);

/** An input field with an optional faint row inside. */
const field = (x, y, w, len = 0) => rect(x, y, w, 13, 3) + (len ? path(D`M${x + 6} ${y + 6.5} H${x + 6 + len}`, "row") : "");

/** A pencil tilted at 45 degrees, tip at the bottom left. */
const pencil = (cx, cy) =>
  group(rect(-4, -14, 8, 22, 1.5) + path("M-4 8 L0 15 L4 8 Z") + path("M-4 -9 H4", "line"), `translate(${n(cx)} ${n(cy)}) rotate(45)`);

/** A small medicine bottle. */
const bottle = (x, yBase, w = 14, h = 20, cls) =>
  rect(x, yBase - h, w, h, 3, cls) + rect(x + 2, yBase - h - 5, w - 4, 5, 1.5) + path(D`M${x + 3} ${yBase - h / 2} H${x + w - 3}`, "line");

/** A small document with a folded corner. */
function doc(x, y, w, h, cls) {
  const f = 9;
  return path(D`M${x + 4} ${y} H${x + w - f} L${x + w} ${y + f} V${y + h - 4} Q${x + w} ${y + h} ${x + w - 4} ${y + h} H${x + 4} Q${x} ${y + h} ${x} ${y + h - 4} V${y + 4} Q${x} ${y} ${x + 4} ${y} Z`, cls) +
    path(D`M${x + w - f} ${y} V${y + f} H${x + w}`, "line");
}

// ------------------------------------------------------------------ scenes

/** Create your account: sign up, an admin approves, then sign in on the web or the iPhone. */
function accountApproval() {
  let s = ground();
  const me = person({ x: 60, hair: "long", arm: "phone" });
  s += me.svg;
  s += callout(me.hand, 136, 46, 210);
  // Close up: the sign-up form with the authenticator step and a license attached.
  s += phone(136, 30);
  s += path("M154 62 H194", "row-ink");
  s += field(152, 72, 72, 30) + field(152, 92, 72, 22);
  s += key(160, 122) + codeBoxes(174, 116, 6.4, 2.2);
  s += doc(152, 140, 40, 46) + path("M159 156 H180 M159 165 H176", "row") + circle(181, 177, 5, "accent");
  s += pill(152, 196, 72);
  // Waiting for an admin, who checks the license and approves.
  s += path("M246 90 C266 30 360 22 372 116", "link") + dot(246, 90) + headV(371.6, 116);
  s += clock(312, 38, 10, "warm");
  s += desk(318, 104, 174);
  s += laptop(342, 128, 60, 40, false);
  s += tick(372, 148, 10);
  s += person({ x: 292, hy: 82, hair: "crop", acc: ["lanyard"], arm: "type" }).svg;
  // Approved: sign in on the web or on the iPhone.
  s += path("M410 140 C440 140 440 86 466 86", "link") + head(466, 86);
  s += path("M410 140 C440 140 448 188 534 188", "link") + head(534, 188) + dot(410, 140);
  s += browser(472, 40, 138, 90, { rows: false });
  s += circle(490, 66, 8) + path("M504 62 H556 M504 72 H538", "row");
  for (const [i, x] of [486, 526, 566].entries()) s += rect(x, 96, 32, 22, 4, i === 0 ? "accent-edge" : undefined);
  s += phone(540, 140, 56, 100);
  s += circle(568, 176, 7) + path("M554 194 H582 M554 204 H576", "row");
  return s;
}

/** Getting started for clinicians: joining a care team opens the chart and adds you to the conversation. */
function joinCareTeam() {
  let s = ground();
  const doc_ = person({ x: 60, hair: "bun", coat: true, acc: ["steth"], arm: "phone" });
  s += doc_.svg;
  // Notified for your specialty.
  s += bell(110, 72, "accent-edge");
  s += path("M92 54 Q88 62 90 70 M128 54 Q132 62 130 70", "accent-line");
  // The chart with its care team.
  s += rect(196, 24, 178, 204, 12);
  s += circle(218, 50, 11) + path("M238 45 H300", "row-ink") + path("M238 57 H280", "row");
  s += path("M210 74 H360", "faint");
  s += rect(210, 84, 150, 40, 8, "accent-edge");
  s += bust(232, 104) + circle(232, 89, 3, "accent");
  s += bust(260, 104) + bust(288, 104);
  s += bust(320, 104, "accent-edge") + path("M336 96 H346 M341 91 V101", "accent-line");
  for (const [i, y] of [142, 168, 194].entries()) {
    s += rect(210, y - 10, 150, 20, 6) + circle(222, y, 3.5, "detail") + path(D`M232 ${y} H${[288, 270, 300][i]}`, "row");
  }
  s += path(D`M${doc_.hand[0] + 9} ${doc_.hand[1]} C150 128 160 104 206 104`, "link") + dot(doc_.hand[0] + 9, doc_.hand[1]) + head(206, 104);
  // The patient's conversation, which now includes the new team member.
  const pt = seated({ x: 570, hy: 112, hair: "scarf", phone: true, flip: true });
  s += pt.svg;
  s += rect(400, 36, 104, 140, 12);
  s += bubble(412, 50, 70, 26, { tail: "left", rows: [44, 26] });
  s += bubble(422, 92, 70, 26, { tail: "right", rows: [40], rtl: true, cls: "accent-edge" });
  s += bubble(412, 134, 70, 26, { tail: "left", rows: [46, 30] });
  s += path("M364 104 H396", "link") + dot(364, 104) + head(396, 104);
  s += path(D`M508 150 C518 154 ${pt.hand[0] - 14} ${pt.hand[1] - 4} ${pt.hand[0] - 9} ${pt.hand[1]}`, "link") + dot(pt.hand[0] - 9, pt.hand[1]);
  return s;
}

/** Medications and prescriptions: an Rx goes to the patient and on to a pharmacy; a request goes to the admins. */
function medicationOrders() {
  let s = ground();
  s += desk(84, 100, 166);
  s += laptop(108, 120);
  s += person({ x: 58, hair: "cap", coat: true, acc: ["steth"], arm: "type" }).svg;
  // Two kinds of order.
  s += rect(214, 26, 66, 74, 8, "accent-edge") + capsule(234, 48) + path("M226 72 H266 M226 84 H256", "row");
  s += rect(214, 152, 66, 74, 8);
  s += rect(226, 170, 22, 16, 2) + path("M226 176 H248 M237 170 V176", "line");
  s += path("M226 200 H266 M226 212 H256", "row");
  s += path("M136 114 C136 64 170 62 208 62", "link") + dot(136, 114) + head(208, 62);
  s += path("M168 142 C190 142 186 188 208 188", "link") + dot(168, 142) + head(208, 188);
  // The Rx: link and code to the patient's phone, then the QR code at a pharmacy.
  s += phone(300, 12, 76, 132);
  s += bubble(312, 30, 52, 22, { tail: "left" }) + path("M321 41 H351", "accent-line");
  s += bubble(312, 62, 52, 18, { tail: "left" }) + codeBoxes(317, 65, 5, 2);
  s += qr(327, 94, 22);
  s += path("M284 62 H294", "link") + head(294, 62);
  s += path("M380 106 C424 106 440 140 470 152", "link") + dot(380, 106) + head(470, 152);
  // The pharmacy: shelves of medicines and a counter.
  s += rect(476, 22, 136, 98, 8);
  s += path("M476 54 H612 M476 86 H612", "line");
  for (const x of [488, 508, 530, 552, 572, 590]) s += bottle(x, 52, 12, 16);
  for (const x of [494, 518, 542, 566, 588]) s += bottle(x, 84, 12, 18);
  s += rect(476, 152, 136, 90, 6) + path("M490 168 H560", "row");
  s += circle(544, 206, 15, "accent-edge") + path("M544 198 V214 M536 206 H552", "accent-line");
  // The request: to the admins' list of medical orders, not to the patient.
  s += path("M284 188 H316", "link") + head(316, 188);
  s += browser(322, 154, 120, 80, { rows: false });
  s += checkRow(334, 186, 54, true) + checkRow(334, 204, 50, false) + checkRow(334, 222, 58, false);
  s += bust(424, 188, "accent-edge");
  return s;
}

/** For pharmacists: scan the patient's QR code, check last name and date of birth, record what was given. */
function pharmacyCheck() {
  let s = ground();
  const pt = person({ x: 58, hair: "scarf", arm: "phone" });
  s += pt.svg;
  s += callout(pt.hand, 134, 52, 204);
  // The patient's phone, close up: the prescription page with its QR code.
  s += phone(134, 36, 96, 176);
  s += path("M150 66 H190", "row-ink");
  s += qr(156, 80, 52);
  s += path("M150 158 H206 M150 170 H196 M150 182 H200", "row");
  // Scanning.
  s += path("M236 104 H372", "link") + dot(236, 104) + head(372, 104);
  // The pharmacist's phone, close up: verify, then the status and dispenser.
  s += phone(380, 36, 96, 176);
  s += padlock(407, 70) + path("M421 70 H458", "row-ink");
  s += field(394, 78, 68, 30) + field(394, 96, 68, 22);
  s += path("M394 122 H462", "faint");
  s += checkRow(396, 132, 40, false) + checkRow(396, 145, 34, true) + checkRow(396, 158, 44, false) + checkRow(396, 171, 30, false);
  s += pill(394, 182, 68, 11);
  // The pharmacist behind the counter, with shelves.
  s += path("M510 63 H616 M510 30 H616", "faint");
  for (const x of [516, 534, 588, 602]) s += bottle(x, 61, 10, 14);
  const ph = person({ x: 566, hy: 78, hair: "short", arm: "phone", flip: true });
  s += ph.svg;
  s += rect(500, 164, 116, 78, 6) + path("M512 178 H560", "row");
  s += callout(ph.hand, 476, 52, 204, -1);
  return s;
}

/** Video calls: the invite goes on Telegram; the call is one to one; photos come from the patient's camera with consent. */
function videoConsult() {
  let s = house(424, 182, 110, 50);
  s += ground();
  s += desk(84, 100, 166);
  s += laptop(108, 120, 56, 40, false);
  s += bust(136, 142);
  s += person({ x: 58, hair: "crop", coat: true, acc: ["steth"], arm: "type" }).svg;
  const pt = seated({ x: 564, hy: 112, hair: "long", phone: true, flip: true });
  s += pt.svg;
  const [px, py] = pt.hand;
  // The invite on Telegram.
  s += path(D`M136 114 C150 30 330 20 ${px - 4} ${py - 18}`, "link") + dot(136, 114) + head(px - 4, py - 18);
  s += bubble(256, 30, 58, 30, { tail: "left" }) + path("M266 40 H296", "row") + path("M266 50 H288", "accent-line");
  // The call: one clinician, one patient.
  s += path(D`M186 150 H${px - 12}`, "link") + head(186, 150, -1) + head(px - 12, 150);
  s += circle(332, 150, 18) + camera(334, 150);
  // A photo from the patient's camera, after they allow it, saved to the chart.
  s += path(D`M${px - 12} 166 C470 196 420 202 400 202`, "link") + dot(px - 12, 166);
  s += photo(354, 188, 40, 28, "accent-edge") + tick(398, 186, 7);
  s += path("M350 202 C290 202 230 196 196 172", "link") + head(196, 172, -1);
  return s;
}

/** Telegram notices: a short notice without names; the details stay in Firstline behind Open. */
function telegramNotices() {
  let s = ground();
  const me = person({ x: 58, hair: "scarf", coat: true, arm: "phone" });
  s += me.svg;
  s += callout(me.hand, 136, 46, 210);
  // Close up: the chat with the bot: a short notice and its Open button.
  s += phone(136, 30);
  s += bubble(150, 54, 70, 28, { tail: "left", rows: [40] });
  s += bubble(150, 100, 76, 54, { tail: "left", cls: "accent-edge" });
  s += bell(166, 116, undefined) + path("M182 114 H214", "row");
  s += pill(158, 136, 60, 12, "accent-edge") + path("M178 142 H198", "accent-line");
  s += bubble(150, 176, 70, 22, { tail: "left", rows: [36] });
  // Open: the details, in Firstline.
  s += path("M222 142 H338", "link") + dot(222, 142) + head(338, 142);
  s += browser(344, 82, 150, 120, { rows: false });
  s += padlock(362, 108);
  s += circle(366, 134, 11) + path("M386 129 H446 M386 141 H430", "row-ink");
  s += path("M356 162 H476 M356 174 H460 M356 186 H470", "row");
  // Firstline's server sends the notice and holds the details.
  s += servers(548, 96, { w: 62 });
  s += path("M578 90 C572 20 330 14 246 58", "link") + head(246, 58, -1) + dot(578, 90);
  s += path("M544 142 H498", "link") + head(498, 142, -1);
  return s;
}

/** Exporting a chart: full PDF, anonymous PDF or a FHIR file for another system. */
function chartExport() {
  let s = "";
  // The chart.
  s += rect(30, 24, 150, 208, 12);
  s += circle(54, 50, 12) + path("M74 44 H118", "row-ink") + path("M74 57 H120", "row");
  s += path("M44 76 H166", "faint");
  for (const [i, y] of [94, 120, 146, 172, 198].entries()) {
    s += rect(44, y - 9, 122, 18, 6) + circle(56, y, 3.5, "detail") + path(D`M66 ${y} H${[120, 104, 130, 110, 124][i]}`, "row");
  }
  s += pill(130, 34, 38, 12, "accent-edge") + path("M142 40 H156", "accent-line");
  // Full PDF: name, contact details and everything else.
  const sx = 290;
  s += doc(sx, 14, 64, 70);
  s += circle(sx + 15, 32, 7) + path(D`M${sx + 27} 30 H${sx + 52}`, "row-ink");
  s += path(D`M${sx + 10} 48 H${sx + 44} M${sx + 10} 58 H${sx + 50} M${sx + 10} 68 H${sx + 38}`, "row");
  // Anonymous PDF: initials and birth year; contact details and staff names left out.
  s += doc(sx, 96, 64, 70);
  s += circle(sx + 15, 114, 7, "optional") + path(D`M${sx + 27} 112 H${sx + 31} M${sx + 36} 112 H${sx + 40}`, "row-ink");
  s += path(D`M${sx + 10} 130 H${sx + 44} M${sx + 10} 150 H${sx + 38}`, "row");
  s += path(D`M${sx + 10} 140 H${sx + 50}`, "faint optional");
  // FHIR file: the whole chart, structured, for another system.
  s += doc(sx, 178, 64, 62, "accent-edge");
  s += path(D`M${sx + 10} 194 H${sx + 30} M${sx + 18} 204 H${sx + 46} M${sx + 18} 214 H${sx + 40} M${sx + 10} 224 H${sx + 26}`, "row");
  // From the chart to each.
  s += path("M184 128 C236 128 238 49 284 49", "link") + head(284, 49);
  s += path("M184 128 C236 128 238 131 284 131", "link") + head(284, 131);
  s += path("M184 128 C236 128 238 209 284 209", "link") + head(284, 209) + dot(184, 128);
  // The PDFs go to the browser's print dialog: a printer or a saved file.
  const pr = (x, y) =>
    rect(x + 12, y, 44, 16, 3) + rect(x, y + 14, 68, 30, 7) + rect(x + 12, y + 34, 44, 22, 3) + path(D`M${x + 20} ${y + 42} H${x + 46} M${x + 20} ${y + 49} H${x + 40}`, "row") + circle(x + 58, y + 24, 2.4, "detail");
  s += path("M360 49 C400 49 400 84 430 84 M360 131 C400 131 400 96 430 96", "faint");
  s += pr(436, 64);
  s += doc(530, 54, 46, 58) + path("M538 76 H560 M538 86 H566 M538 96 H554", "row");
  s += path("M510 88 H524", "faint");
  // The FHIR file goes to another records system.
  s += path("M360 209 H520", "link") + head(520, 209);
  s += servers(528, 178, { w: 66, count: 2, uh: 24, gap: 6, stand: false });
  return s;
}

/** The iPhone app: every patient in the list, but only the charts you may open, kept encrypted on the phone. */
function chartsOnPhone() {
  let s = ground();
  // The server's records: the patient list and every chart.
  s += servers(30, 100, { w: 56, count: 4 });
  s += rect(110, 30, 200, 190, 12);
  s += path("M124 48 H196", "row-ink");
  const picked = { "3,0": 1, "3,2": 1, "3,3": 1 };
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const x = 124 + c * 44, y = 64 + r * 38;
      const k = picked[`${c},${r}`];
      s += rect(x, y, 36, 30, 5, k ? "accent-edge" : undefined) + circle(x + 10, y + 10, 4, k ? undefined : "detail") + path(D`M${x + 18} ${y + 10} H${x + 28} M${x + 7} ${y + 21} H${x + 28}`, "row");
    }
  }
  s += path("M88 124 H106", "faint");
  // The staff member's phone, close up.
  const me = person({ x: 572, hair: "bun", acc: ["lanyard"], arm: "phone", flip: true });
  s += me.svg;
  s += callout(me.hand, 486, 46, 210, -1);
  s += phone(382, 30);
  // Every patient in the list.
  s += padlock(400, 56) + path("M414 56 H450", "row-ink");
  for (const [i, y] of [74, 86, 98].entries()) s += circle(402, y, 3.5) + path(D`M412 ${y} H${[56, 44, 50][i] + 412}`, "row");
  s += path("M396 110 H472", "faint");
  // Only the charts you may open: care team, specialty, a 24-hour look.
  const card = (y, icon) => rect(396, y, 72, 26, 5, "accent-edge") + circle(406, y + 13, 4) + path(D`M414 ${y + 9} H446 M414 ${y + 17} H436`, "row") + icon;
  s += card(118, bust(458, y0(118) - 2, undefined));
  s += card(150, group(stethoscope(0, 0), "translate(455 165) scale(0.55)"));
  s += card(182, clock(458, 195, 6.5));
  s += path("M296 79 C344 79 344 131 392 131", "link") + dot(296, 79) + head(392, 131);
  s += path("M296 155 C344 155 344 163 392 163", "link") + dot(296, 155) + head(392, 163);
  s += path("M296 193 C344 193 344 195 392 195", "link") + dot(296, 193) + head(392, 195);
  s += path("M210 48 C300 30 350 86 392 86", "link") + dot(210, 48) + head(392, 86);
  return s;
}
const y0 = (y) => y + 13;

/** Anesthesia record: charted on the phone beside the patient, then read and printed from the web chart. */
function anesthesiaRecord() {
  let s = ground();
  // The operating table with the patient.
  s += rect(30, 164, 160, 10, 4) + path("M110 174 V236 M84 242 Q84 236 92 236 H128 Q136 236 136 242", "line");
  s += rect(42, 154, 22, 10, 4, "tint");
  s += circle(54, 146, 11);
  s += path("M66 164 C70 146 86 144 100 144 H178 Q186 144 186 152 V164 Z", "tint");
  // The provider charts on the phone.
  const me = person({ x: 236, hair: "cap", acc: ["steth"], arm: "phone" });
  s += me.svg;
  s += callout(me.hand, 304, 46, 210);
  s += phone(304, 30);
  s += path("M322 62 H362", "row-ink");
  s += path("M332 74 V190", "faint");
  const marks = [
    (y) => circle(332, y, 4, "accent-edge"),
    (y) => rect(328, y - 4, 8, 8, 2, "accent-edge"),
    (y) => circle(332, y, 4, "accent-edge"),
    (y) => path(D`M332 ${y - 5} L337 ${y + 4} H327 Z`, "accent-edge"),
    (y) => circle(332, y, 4, "accent-edge"),
  ];
  [80, 102, 124, 146, 168].forEach((y, i) => (s += marks[i](y) + path(D`M344 ${y} H${[388, 376, 384, 370, 380][i]}`, "row")));
  s += circle(332, 190, 4, "optional");
  // The same record on the web chart, and on paper with a signature.
  s += path("M414 126 H446", "link") + dot(414, 126) + head(446, 126);
  s += browser(452, 70, 98, 112, { rows: false });
  s += path("M462 96 H520", "row-ink");
  [112, 126, 140, 154].forEach((y, i) => (s += circle(466, y, 2.6, "detail") + path(D`M474 ${y} H${[526, 510, 520, 504][i]}`, "row")));
  s += path("M554 126 H568", "link") + head(568, 126);
  s += doc(572, 88, 46, 76);
  s += path("M580 106 H606 M580 116 H600 M580 126 H608 M580 136 H596", "row");
  s += path("M580 152 C584 144 588 156 592 148 C596 142 598 154 606 150", "accent-line");
  return s;
}

/** Notes: write from a template, keep a draft, publish (then it can't change); the edit history records each step. */
function noteLifecycle() {
  let s = ground();
  s += person({ x: 58, hair: "short", coat: true, acc: ["steth"] }).svg;
  // The draft: unfinished, can be picked up again.
  s += rect(116, 60, 104, 134, 10, "warm");
  s += path("M130 80 H176", "row-ink");
  s += field(130, 92, 76, 40) + field(130, 112, 76, 30) + field(130, 132, 76, 0);
  s += pencil(204, 150);
  s += path("M146 206 C156 222 186 222 196 206", "warm-line") + path("M191 206 L196 205 L198 210", "warm-line");
  // Publish: the note is fixed.
  s += path("M224 126 H262", "link") + dot(224, 126) + head(262, 126);
  s += rect(268, 60, 104, 134, 10, "accent-edge");
  s += path("M282 80 H328", "row-ink");
  s += path("M282 98 H356 M282 110 H346 M282 122 H352 M282 134 H336 M282 146 H350", "row");
  s += circle(356, 176, 11) + padlock(356, 176);
  // A correction is a new note.
  s += path("M282 194 C282 212 284 220 292 220", "link") + head(294, 220);
  s += rect(298, 206, 74, 28, 8, "accent-edge") + path("M310 220 H350", "row") + path("M358 216 V224 M354 220 H362", "accent-line");
  // The edit history: who created, updated and published it, and when.
  s += rect(422, 52, 194, 150, 12);
  s += path("M438 72 H506", "row-ink");
  s += path("M452 96 V172", "faint");
  [[96, "warm"], [134, "warm"], [172, "accent-edge"]].forEach(([y, cls], i) => {
    s += circle(452, y, 5, cls === "warm" ? "warm" : "accent-edge");
    s += bust(478, y - 1) + path(D`M496 ${y - 4} H${[566, 552, 572][i]} M496 ${y + 6} H${[540, 530, 548][i]}`, "row");
    s += clock(592, y, 6);
  });
  s += path("M376 126 H418", "faint");
  return s;
}

export default [
  { name: "account-approval", height: 256, draw: accountApproval,
    title: "A new staff member signs up on a phone with an authenticator code and a license; after a wait, an admin at a laptop approves, and the account then opens in a browser and in the iPhone app." },
  { name: "join-care-team", height: 256, draw: joinCareTeam,
    title: "A clinician, notified on a phone, joins a patient's care team in the chart, which also adds them to the conversation with the patient, who holds a phone." },
  { name: "medication-orders", height: 256, draw: medicationOrders,
    title: "A clinician at a laptop makes two kinds of order: a prescription goes to the patient's phone as a link and a separate code, then to a pharmacy as a QR code; a request for unavailable medicines goes to a list read by an admin." },
  { name: "pharmacy-check", height: 256, draw: pharmacyCheck,
    title: "A patient's phone shows a QR code; the pharmacist scans it, enters the patient's last name and date of birth, and ticks one status on their own phone." },
  { name: "video-consult", height: 256, draw: videoConsult,
    title: "A clinician at a laptop sends a call invite to a patient at home, holds a one-to-one video call with them, and a photo allowed by the patient goes from the patient's phone into the chart." },
  { name: "telegram-notices", height: 256, draw: telegramNotices,
    title: "A clinician's phone shows a short notice from the server with an Open button; opening it shows the details in Firstline, which may ask them to sign in." },
  { name: "chart-export", height: 256, draw: chartExport,
    title: "A chart exports three ways: a full PDF, an anonymous PDF with fewer details, both going to a printer or a saved file, and a structured file that goes to another records system." },
  { name: "charts-on-phone", height: 256, draw: chartsOnPhone,
    title: "The server holds every chart; a staff member's phone keeps, locked, the whole patient list but only three charts: one from their care team, one in their specialty and one with a time-limited look." },
  { name: "anesthesia-record", height: 256, draw: anesthesiaRecord,
    title: "Beside a patient on the operating table, a clinician taps entries into a timeline on a phone; the same record shows on the web chart and prints on paper with a signature." },
  { name: "note-lifecycle", height: 256, draw: noteLifecycle,
    title: "A clinician's draft note, which can be picked up again, is published and locked; a correction is added as a new note, and an edit history lists who did each step and when." },
];
