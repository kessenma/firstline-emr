// Pictures for the docs pages listed in docs/features/docs-illustrations-plan.md (admin).
// Same conventions as scenes.mjs (see README.md): parts from parts.mjs, class names only, no text.
import {
  D, GROUND, n, path, rect, circle, group,
  person, ground, phone, laptop, desk, servers, database, bubble, sheet,
  cloudOffline, bell, envelope, browser, syncArrows, photo, voice, key,
} from "./parts.mjs";

// ------------------------------------------------------------------ small local parts

const dot = (x, y) => circle(x, y, 2.6, "accent");
/** A small arrowhead at (x, y) pointing along `deg` (0 = right, 90 = down). */
const arrow = (x, y, deg = 0) => group(path("M-5 -4 L0 0 L-5 4", "accent-line"), `translate(${n(x)} ${n(y)}) rotate(${n(deg)})`);

/** A toggle switch; the knob sits right and accent when on. */
const toggle = (x, y, on, w = 36, h = 20) =>
  rect(x, y, w, h, h / 2, on ? "accent-edge" : undefined) + circle(on ? x + w - h / 2 : x + h / 2, y + h / 2, h / 2 - 4, on ? "accent" : "detail");

/** A gear (a service that does work). */
function gear(cx, cy, r1 = 8.5, r2 = 12) {
  const pts = [];
  for (let i = 0; i < 8; i++) {
    const b = i * 45;
    for (const [r, a] of [[r1, b - 15], [r2, b - 8], [r2, b + 8], [r1, b + 15]]) {
      const t = (a * Math.PI) / 180;
      pts.push(`${n(cx + r * Math.cos(t))} ${n(cy + r * Math.sin(t))}`);
    }
  }
  return path(`M${pts.join(" L")} Z`) + circle(cx, cy, 3.6);
}

/** A tick in a circle (approved) and a cross in a circle (denied). */
const tickMark = (cx, cy, r = 9) => circle(cx, cy, r, "accent-edge") + path(D`M${cx - 4} ${cy} L${cx - 1} ${cy + 3.5} L${cx + 4.5} ${cy - 3.5}`, "accent-line");
const crossMark = (cx, cy, r = 9) => circle(cx, cy, r) + path(D`M${cx - 3.5} ${cy - 3.5} L${cx + 3.5} ${cy + 3.5} M${cx + 3.5} ${cy - 3.5} L${cx - 3.5} ${cy + 3.5}`, "line");

/** A small person card: avatar and two text rows. */
const personCard = (x, y, w, h, cls) =>
  rect(x, y, w, h, 6, cls) + circle(x + 13, y + h / 2, 6) + path(D`M${x + 25} ${y + h / 2 - 4} H${x + w - 12} M${x + 25} ${y + h / 2 + 5} H${x + w - 22}`, "row");

/** A small flag on a pole, foot at (x, y). */
const flag = (x, y, cls = "accent") => path(D`M${x} ${y} V${y - 26}`, "line") + path(D`M${x} ${y - 26} L${x + 15} ${y - 21} L${x} ${y - 16} Z`, cls);

/** A bin with a lid; bottom centre (cx, y). */
const bin = (cx, y, w = 40, h = 48) =>
  path(D`M${cx - w / 2} ${y - h} L${cx - w / 2 + 4} ${y} H${cx + w / 2 - 4} L${cx + w / 2} ${y - h} Z`) +
  path(D`M${cx - 8} ${y - h + 9} V${y - 8} M${cx} ${y - h + 9} V${y - 8} M${cx + 8} ${y - h + 9} V${y - 8}`, "line") +
  rect(cx - w / 2 - 5, y - h - 8, w + 10, 7, 3) + path(D`M${cx - 7} ${y - h - 8} V${y - h - 12} H${cx + 7} V${y - h - 8}`, "line");

/** A generic organization mark (not any real logo): a tinted disc with a ring. */
const orgMark = (cx, cy, r = 6) => circle(cx, cy, r, "tint") + circle(cx, cy, r * 0.42, "accent");

/** A small bar chart icon. */
const bars = (x, y) => path(D`M${x} ${y} H${x + 26} M${x + 5} ${y} V${y - 10} M${x + 13} ${y} V${y - 18} M${x + 21} ${y} V${y - 13}`, "accent-line");

/** Two small heads with shoulders (a group of people). */
const people2 = (cx, cy) =>
  circle(cx - 7, cy - 6, 5) + path(D`M${cx - 16} ${cy + 9} Q${cx - 16} ${cy + 1} ${cx - 7} ${cy + 1} Q${cx + 2} ${cy + 1} ${cx + 2} ${cy + 9}`, "line") +
  circle(cx + 8, cy - 4, 4.5) + path(D`M${cx + 4} ${cy + 2.5} Q${cx + 8} ${cy + 2} ${cx + 11} ${cy + 2.5} Q${cx + 16} ${cy + 4} ${cx + 16} ${cy + 9}`, "line");

// ------------------------------------------------------------------ scenes

/** about/how-it-works: from a patient's Telegram message to the chart on the web and the phone. */
function telegramToChart() {
  let s = "";
  const y = 132;
  // The patient's phone, with the chat.
  s += phone(24, 80, 58, 106);
  s += bubble(34, 102, 34, 20, { tail: "left", rows: [18, 10] });
  s += bubble(39, 136, 34, 20, { tail: "right", rows: [16], cls: "accent-edge" });
  s += path(D`M88 ${y} H108`, "link") + dot(88, y) + arrow(110, y);
  // Telegram.
  s += rect(114, y - 26, 52, 52, 14) + bubble(126, y - 13, 28, 20, { tail: "left", rows: [14, 8] });
  s += path(D`M170 ${y} H186`, "link") + arrow(188, y);
  // The notifications server.
  s += servers(192, y - 25, { w: 52, count: 2, uh: 22, gap: 6, stand: false });
  // Photos, video and voice go to object storage.
  s += path(D`M218 101 C218 64 236 50 264 50`, "link") + arrow(266, 50);
  s += photo(186, 56, 22, 16, "accent-edge");
  s += rect(272, 26, 58, 48, 8) + photo(285, 36, 32, 28);
  // The message text and the file's path go to the web API, then into PostgreSQL.
  s += path(D`M250 ${y} H280`, "link") + arrow(282, y);
  s += rect(255, y - 7, 18, 14, 3, "accent-edge") + path(D`M259 ${y} H269`, "row");
  s += rect(288, y - 28, 56, 56, 12) + gear(316, y);
  s += path(D`M350 ${y} H368`, "link") + arrow(370, y);
  s += database(402, y - 24, 26, 46, 8);
  // Open charts get it as live updates; phones through offline sync.
  s += browser(470, 30, 142, 98, { rows: false });
  s += circle(486, 56, 7) + path("M499 52 H552 M499 61 H530", "row");
  s += path("M480 74 H600", "faint");
  s += bubble(480, 84, 70, 26, { tail: "left", rows: [40], cls: "accent-edge" });
  s += path(D`M434 ${y - 8} C454 ${y - 8} 452 80 464 80`, "link") + dot(434, y - 8) + arrow(466, 80);
  s += phone(532, 140, 58, 104);
  s += bubble(542, 168, 38, 22, { tail: "left", rows: [20], cls: "accent-edge" });
  s += path(D`M434 ${y + 8} C456 ${y + 8} 452 192 526 192`, "link") + dot(434, y + 8) + arrow(528, 192);
  s += syncArrows(474, 206, 9);
  return s;
}

/** admin/users: a sign-up waits for an admin, who approves or denies; denied can be re-approved. */
function signupApproval() {
  let s = ground();
  const nb = person({ x: 56, hair: "bun", arm: "phone" });
  s += nb.svg;
  // The waiting sign-up travels to the admin.
  s += path(D`M${nb.hand[0] + 9} ${nb.hand[1] - 4} C122 70 130 58 142 56`, "link") + dot(nb.hand[0] + 9, nb.hand[1] - 4);
  s += personCard(146, 38, 76, 36, "warm");
  s += path("M226 56 C276 56 300 70 300 112", "link") + arrow(300, 114, 90);
  // The admin at the web app.
  s += desk(272, 104, 166);
  s += laptop(296, 120);
  s += person({ x: 246, hair: "cap", arm: "type" }).svg;
  // Approved, or denied (and re-approved later).
  s += path("M362 136 C396 136 392 70 420 70", "link") + dot(362, 136) + arrow(422, 70);
  s += path("M362 146 C396 146 392 178 420 178", "link") + dot(362, 146) + arrow(422, 178);
  s += rect(426, 34, 160, 72, 10, "accent-edge") + tickMark(446, 54);
  s += personCard(440, 70, 132, 28);
  s += path("M462 54 H540", "row");
  s += rect(426, 142, 160, 72, 10) + crossMark(446, 162);
  s += personCard(440, 178, 132, 28);
  s += path("M462 162 H520", "row");
  s += path("M590 166 C616 156 616 92 592 84", "link") + arrow(590, 83, 200);
  return s;
}

/** admin/beta-features: one switch, off until an admin turns it on, for the whole organization. */
function betaSwitch() {
  let s = ground();
  s += desk(84, 100, 166);
  s += laptop(108, 120);
  s += person({ x: 58, hair: "long", arm: "type" }).svg;
  // Close up: the feature's row and its switch.
  s += circle(136, 140, 18, "faint");
  s += path("M149 127.5 L236 44 M149 152.5 L236 206", "faint");
  s += rect(236, 40, 176, 170, 12);
  s += path("M252 62 H330", "row-ink");
  s += rect(250, 84, 148, 52, 8, "accent-edge");
  s += rect(262, 100, 18, 22, 3) + path("M266 107 H276 M266 114 H273", "line");
  s += path("M290 104 H332 M290 116 H320", "row");
  s += toggle(348, 100, true);
  s += circle(358, 110, 5.5, "faint optional");
  s += path("M352 92 Q366 82 380 92", "accent-line") + arrow(381, 93, 40) + arrow(351, 93, 140);
  s += path("M252 156 H352 M252 172 H318 M252 188 H340", "row");
  // On the web and in the iPhone app.
  s += browser(466, 36, 140, 88, { rows: false });
  s += rect(478, 56, 116, 24, 6, "accent-edge") + path("M488 68 H540", "row");
  s += path("M490 94 H580 M490 106 H556", "row");
  s += path("M416 110 C440 110 440 80 460 80", "link") + dot(416, 110) + arrow(462, 80);
  s += phone(522, 138, 58, 102);
  s += rect(534, 160, 34, 20, 5, "accent-edge") + path("M540 170 H560", "row");
  s += path("M540 194 H562 M540 206 H556", "row");
  s += path("M416 122 C450 122 470 190 516 190", "link") + dot(416, 122) + arrow(518, 190);
  return s;
}

/** admin/missions: new patients join the one mission set as the active intake mission. */
function intakeMission() {
  let s = ground();
  const pt = person({ x: 52, hair: "scarf", arm: "phone" });
  const staff = person({ x: 150, hair: "short", acc: ["lanyard"], arm: "phone" });
  s += pt.svg + staff.svg;
  const card = (x0, active, count) => {
    let c = rect(x0, 40, 104, 176, 12, active ? "accent-edge" : undefined);
    c += circle(x0 + 20, 60, 6) + circle(x0 + 36, 60, 6) + circle(x0 + 52, 60, 6);
    c += bubble(x0 + 68, 50, 24, 18, { tail: "left", rows: [10] });
    c += path(D`M${x0 + 10} 84 H${x0 + 94}`, "faint");
    for (let i = 0; i < count; i++) c += personCard(x0 + 10, 96 + i * 36, 84, 28, active && i === 0 ? "accent-edge" : undefined);
    return c;
  };
  s += card(262, true, 3) + flag(350, 40);
  s += card(382, false, 2) + card(502, false, 3);
  // Both ways in: the intake form and staff adding a patient.
  s += path(D`M${pt.hand[0] + 9} ${pt.hand[1] - 6} C112 30 220 34 260 104`, "link") + dot(pt.hand[0] + 9, pt.hand[1] - 6) + arrow(262, 107, 58);
  s += path(D`M${staff.hand[0] + 9} ${staff.hand[1]} C228 128 236 112 266 112`, "link") + dot(staff.hand[0] + 9, staff.hand[1]) + arrow(268, 112);
  return s;
}

/** admin/staff-bot: how much a Telegram notice says, chosen once for everyone. */
function noticeDetail() {
  let s = ground();
  s += servers(28, 104, { w: 52 });
  s += path("M84 130 H98 M98 58 V198 M98 58 H108 M98 128 H108 M98 198 H108", "faint");
  // Three detail levels; the first (the default) is picked.
  const opts = [[40, 34, [34]], [104, 46, [90, 58]], [168, 58, [126, 110, 74]]];
  opts.forEach(([y, h, rows], i) => {
    const cy = y + h / 2;
    s += circle(116, cy, 6, i === 0 ? "accent-edge" : undefined) + (i === 0 ? circle(116, cy, 2.8, "accent") : "");
    s += bubble(132, y, 152, h, { tail: "left", rows, cls: i === 0 ? "accent-edge" : undefined });
  });
  // Through the staff bot in Telegram to a colleague's phone.
  s += path("M290 57 C330 57 340 130 366 130", "link") + dot(290, 57) + arrow(368, 130);
  s += rect(374, 104, 52, 52, 14) + bubble(386, 117, 28, 20, { tail: "left", rows: [14, 8] });
  const p = person({ x: 568, hair: "crop", acc: ["lanyard"], arm: "phone", flip: true });
  s += path(D`M430 130 H${p.hand[0] - 9}`, "link") + arrow(p.hand[0] - 9, 130);
  s += p.svg;
  return s;
}

/** admin/danger-zone: what deleting a patient removes, and what stays behind. */
function patientDeletion() {
  let s = "";
  // The chart, its photos and messages, into the bin.
  s += rect(28, 40, 130, 172, 12);
  s += circle(50, 64, 10) + path("M68 60 H128 M68 70 H106", "row");
  s += path("M40 88 H146", "faint");
  s += path("M42 102 H120 M42 114 H100", "row");
  s += photo(42, 128, 40, 30) + bubble(90, 130, 56, 24, { tail: "left", rows: [30] });
  s += bubble(42, 172, 68, 24, { tail: "left", rows: [40] });
  s += path("M164 126 H196", "link") + dot(164, 126) + arrow(198, 126);
  s += bin(232, 168);
  s += path("M280 30 V222", "faint");
  // What stays: the patient's own chat, older backups, offline phones, notifications,
  // call audio, and anything already downloaded.
  const tiles = [
    (x, y) => rect(x + 28, y + 10, 32, 52, 6) + rect(x + 32, y + 19, 17, 9, 3) + rect(x + 39, y + 33, 17, 9, 3) + rect(x + 32, y + 47, 15, 9, 3, "accent-edge"),
    (x, y) => database(x + 44, y + 22, 20, 30, 6),
    (x, y) => rect(x + 18, y + 14, 26, 44, 6) + rect(x + 22, y + 20, 18, 30, 2, "screen") + cloudOffline(x + 64, y + 34),
    (x, y) => bell(x + 44, y + 36),
    (x, y) => voice(x + 22, y + 36),
    (x, y) => sheet(x + 28, y + 12, 32, 42, { rows: [12, 10] }) + path(D`M${x + 66} ${y + 26} V${y + 46} M${x + 61} ${y + 41} L${x + 66} ${y + 46} L${x + 71} ${y + 41}`, "accent-line"),
  ];
  tiles.forEach((icon, i) => {
    const x = 306 + (i % 3) * 104, y = 40 + Math.floor(i / 3) * 96;
    s += rect(x, y, 88, 72, 10) + icon(x, y);
  });
  return s;
}

/** admin/data-exchange: FHIR files in and out, OpenEMR both ways, other systems read only. */
function dataExchange() {
  let s = "";
  // Firstline in the middle.
  s += servers(286, 90, { w: 68, count: 3, stand: false });
  s += database(320, 184, 24, 28, 7);
  s += path("M320 166 V178", "faint");
  // FHIR files: export out, import in.
  for (let i = 2; i >= 0; i--) s += sheet(40 + i * 8, 70 + i * 8, 70, 88, { rows: i === 0 ? [44, 36, 48, 30] : [] });
  s += path("M282 106 C220 106 190 98 136 98", "link") + dot(282, 106) + arrow(134, 98, 180);
  s += path("M136 146 C190 146 220 138 280 138", "link") + dot(136, 146) + arrow(282, 138);
  // An OpenEMR server: pull in, send out.
  s += servers(518, 30, { w: 72, count: 2, stand: false });
  s += path("M358 104 C428 104 450 50 512 50", "link") + dot(358, 104) + arrow(514, 50);
  s += path("M512 70 C462 70 438 118 360 118", "link") + dot(512, 70) + arrow(358, 118, 180);
  // Another system, registered with its key, reads only.
  s += rect(518, 164, 72, 56, 12) + database(554, 180, 16, 22, 5);
  s += path("M358 144 C428 144 450 192 512 192", "link") + dot(358, 144) + arrow(514, 192);
  s += circle(470, 196, 13, "accent-edge") + key(472, 196);
  return s;
}

/** admin/organization: one profile, shown wherever patients and staff meet the organization. */
function orgIdentity() {
  let s = "";
  // The organization profile: mark, name, contact rows and two patient page colours.
  s += rect(48, 40, 150, 172, 12);
  s += orgMark(123, 80, 22);
  s += path("M84 122 H162", "row-ink") + path("M78 140 H168 M88 152 H158", "row");
  s += circle(108, 182, 9, "accent") + circle(136, 182, 9, "tint");
  // Where it shows: patient pages, Telegram messages, emails, the browser tab, exported charts.
  const tiles = [
    (x, y) => rect(x + 34, y + 5, 22, 36, 5) + orgMark(x + 45, y + 15, 4) + path(D`M${x + 39} ${y + 25} H${x + 51} M${x + 39} ${y + 32} H${x + 48}`, "row"),
    (x, y) => bubble(x + 24, y + 8, 42, 24, { tail: "left" }) + path(D`M${x + 32} ${y + 17} H${x + 52}`, "row-ink") + path(D`M${x + 32} ${y + 25} H${x + 58}`, "row"),
    (x, y) => envelope(x + 45, y + 23) + path(D`M${x + 66} ${y + 18} H${x + 78}`, "row-ink"),
    (x, y) => rect(x + 20, y + 12, 50, 26, 4) + path(D`M${x + 20} ${y + 12} V${y + 6} H${x + 48} V${y + 12}`, "line") + orgMark(x + 28, y + 9, 2.6) + path(D`M${x + 34} ${y + 9} H${x + 44}`, "row"),
    (x, y) => path(D`M${x + 30} ${y + 5} H${x + 52} L${x + 61} ${y + 14} V${y + 39} H${x + 30} Z`) + path(D`M${x + 52} ${y + 5} V${y + 14} H${x + 61}`, "line") + orgMark(x + 38, y + 13, 3.6) + path(D`M${x + 35} ${y + 24} H${x + 55} M${x + 35} ${y + 31} H${x + 50}`, "row"),
  ];
  tiles.forEach((icon, i) => {
    const x = 500, y = 15 + i * 46;
    s += rect(x, y, 92, 42, 10) + icon(x, y - 1);
    const sy = 126 + (i - 2) * 14;
    s += path(D`M204 ${sy} C300 ${sy} 380 ${y + 21} 496 ${y + 21}`, "link") + dot(204, sy);
  });
  return s;
}

/** admin/index: admin is an extra right on a few ordinary accounts, and opens the dashboard. */
function adminRights() {
  let s = ground();
  const ps = [
    { x: 52, hair: "short", coat: true, acc: ["steth"], admin: true },
    { x: 130, hair: "long", acc: ["lanyard"] },
    { x: 208, hair: "crop", acc: ["lanyard"], admin: true },
    { x: 286, hair: "scarf", coat: true, acc: ["steth"] },
  ];
  for (const p of ps) s += person(p).svg;
  // The dashboard: sections as tiles.
  s += browser(352, 34, 262, 182, { rows: false });
  const icons = [
    (cx, cy) => people2(cx, cy),
    (cx, cy) => bell(cx, cy + 1),
    (cx, cy) => flag(cx - 6, cy + 13),
    (cx, cy) => bars(cx - 13, cy + 10),
    (cx, cy) => database(cx, cy - 9, 12, 18, 4),
    (cx, cy) => gear(cx, cy),
    (cx, cy) => bubble(cx - 14, cy - 10, 28, 18, { tail: "left", rows: [12] }),
    (cx, cy) => bin(cx, cy + 12, 20, 20),
  ];
  icons.forEach((icon, i) => {
    const x = 368 + (i % 4) * 60, y = 56 + Math.floor(i / 4) * 76;
    s += rect(x, y, 50, 58, 8) + icon(x + 25, y + 29);
  });
  // Admin badges, linked to the dashboard.
  for (const p of ps.filter((q) => q.admin)) {
    s += circle(p.x + 24, 50, 11, "accent-edge") + key(p.x + 26, 50);
  }
  s += path("M87 42 C150 6 300 6 348 60", "link") + dot(87, 42) + arrow(350, 62, 45);
  s += path("M243 44 C280 34 316 60 348 96", "link") + dot(243, 44) + arrow(350, 98, 45);
  return s;
}

export default [
  { name: "telegram-to-chart", height: 256, draw: telegramToChart,
    title: "A patient's message goes from their phone through Telegram to the notifications server; photos go to file storage, the message goes through the web API into the database, and from there to an open chart in the browser and to staff phones through offline sync." },
  { name: "signup-approval", height: 256, draw: signupApproval,
    title: "A new staff member signs up on a phone; the waiting sign-up reaches an admin at a laptop, who puts it in the approved list or the denied list, from which it can be approved again." },
  { name: "beta-switch", height: 256, draw: betaSwitch,
    title: "An admin at a laptop moves one switch for a feature, which can be moved back; the feature then shows in the web app and in the iPhone app." },
  { name: "intake-mission", height: 256, draw: intakeMission,
    title: "A patient with a phone and a staff member with a phone both add new patients to the one mission marked with a flag; the other missions keep their own patients." },
  { name: "notice-detail", height: 256, draw: noticeDetail,
    title: "Three notice sizes, from one short line to several lines, with the shortest picked; the notice goes from the server through the staff Telegram bot to a colleague's phone." },
  { name: "patient-deletion", height: 256, draw: patientDeletion,
    title: "A patient's chart with its photos and messages goes into a bin. Beside it, six things that stay: the patient's own chat, older backups, an offline staff phone, notifications, call audio and downloaded files." },
  { name: "data-exchange", height: 256, draw: dataExchange,
    title: "The Firstline server in the middle: files go out and come in on the left, an OpenEMR server is pulled from and sent to on the right, and another system with a key only reads." },
  { name: "org-identity", height: 256, draw: orgIdentity,
    title: "An organization profile with a mark, a name and two colors, linked to the places it shows: patient pages, chat messages, emails, the browser tab and exported charts." },
  { name: "admin-rights", height: 256, draw: adminRights,
    title: "Four staff members, two of them with an admin key, linked to the admin dashboard with its tiles for users, notifications, missions, statistics, backups, system tools, the bot's message and deleting." },
];
