// One entry per illustration. `title` is the SVG's own <title> (used when the file is opened on
// its own); pages pass their alt text to <Illustration>. Coordinates follow README.md.
import {
  D, GROUND, path, rect, circle, group,
  person, seated, ground, phone, laptop, desk, servers, database, bubble, sheet,
  cloudOffline, bell, envelope, browser, syncArrows, padlock, camera, photo, voice, swapMark,
  key, stethoscope, capsule, bed, checkRow, house,
} from "./parts.mjs";

const dot = (x, y) => circle(x, y, 2.6, "accent");
/** A small arrowhead on a link, pointing right (dir 1) or left (dir -1). */
const head = (x, y, dir = 1) => path(D`M${x - 5 * dir} ${y - 4} L${x} ${y} L${x - 5 * dir} ${y + 4}`, "accent-line");

function welcome() {
  let s = ground();
  // A clinician at a laptop (the web app).
  s += desk(84, 100, 166);
  s += laptop(108, 120);
  s += person({ x: 58, hair: "crop", coat: true, acc: ["steth"], arm: "type" }).svg;
  // Triage staff with the iPhone app.
  const staff = person({ x: 226, hair: "bun", acc: ["lanyard"], arm: "phone" });
  s += staff.svg;
  // The organization's server.
  s += servers(316, 106, { w: 60 });
  // A patient on Telegram.
  const pt = person({ x: 548, hair: "scarf", arm: "phone", flip: true });
  s += pt.svg;
  s += bubble(448, 40, 66, 34, { tail: "right", rows: [38, 24] });
  // Links into the server.
  s += path("M136 114 C136 22 300 22 330 100", "link") + dot(136, 114);
  s += path(D`M${staff.hand[0] + 9} ${staff.hand[1]} H310`, "link") + dot(staff.hand[0] + 9, staff.hand[1]);
  s += path(D`M382 ${staff.hand[1]} H${pt.hand[0] - 9}`, "link") + dot(pt.hand[0] - 9, staff.hand[1]);
  return s;
}

function journey() {
  const cy = 90;
  const xs = [70, 170, 270, 370, 470, 570];
  let s = path(D`M${xs[0]} ${cy} H${xs[5]}`, "link");
  for (const x of xs) s += circle(x, cy, 34);
  for (const x of xs) s += circle(x, cy, 28, "faint");
  // 1 first message
  s += bubble(xs[0] - 17, cy - 14, 34, 22, { tail: "left", rows: [18, 11] });
  // 2 intake form
  s += rect(xs[1] - 13, cy - 18, 26, 34, 3) + path(D`M${xs[1] - 7} ${cy - 11} H${xs[1] + 5}`, "row-ink");
  s += checkRow(xs[1] - 8, cy - 1, 6, true) + checkRow(xs[1] - 8, cy + 9, 6, false);
  // 3 triage: priority rows
  s += circle(xs[2] - 11, cy - 10, 3.5, "warm") + circle(xs[2] - 11, cy, 3.5, "accent-edge") + circle(xs[2] - 11, cy + 10, 3.5);
  s += path(D`M${xs[2] - 3} ${cy - 10} H${xs[2] + 14} M${xs[2] - 3} ${cy} H${xs[2] + 10} M${xs[2] - 3} ${cy + 10} H${xs[2] + 12}`, "row");
  // 4 care
  s += stethoscope(xs[3] - 4, cy - 2);
  // 5 prescription
  s += capsule(xs[4], cy);
  // 6 surgery and discharge
  s += bed(xs[5] - 21, cy + 2, 42);
  return s;
}

function offline() {
  let s = path("M36 96 L214 36 L392 96 M58 89 L58 242 M370 89 L370 242", "faint");
  s += ground();
  s += seated({ x: 140, hy: 112, hair: "long" }).svg;
  const staff = person({ x: 268, hy: 72, hair: "short", acc: ["lanyard"], arm: "phone" });
  s += staff.svg;
  const [cx, cy] = staff.hand;
  s += circle(cx, cy, 18, "faint");
  s += path(D`M${cx + 13} ${cy - 12.5} L404 46 M${cx + 13} ${cy + 12.5} L404 210`, "faint");
  // The phone, close up: a new patient card waiting to sync above the list.
  s += phone(404, 30);
  s += path("M422 62 H462", "row-ink");
  s += rect(418, 74, 76, 42, 8, "accent-edge");
  s += circle(433, 95, 8.5) + path("M448 89 H472 M448 101 H464", "row");
  s += circle(483, 95, 6, "warm") + path("M483 98 V92 M480.2 94.6 L483 91.8 L485.8 94.6", "warm-line");
  [44, 34, 48, 30].forEach((len, i) => {
    const y = 134 + i * 21;
    s += circle(429, y, 5) + path(D`M441 ${y} H${441 + len}`, "row");
  });
  // No connection to the server.
  s += path("M514 140 H534 M558 140 H566", "link") + dot(514, 140);
  s += cloudOffline(546, 106);
  s += servers(568, 110);
  return s;
}

function roles() {
  let s = ground();
  // One chart.
  s += rect(238, 26, 168, 184, 12);
  s += circle(262, 54, 12) + path("M284 48 H358", "row-ink") + path("M284 61 H334", "row");
  s += path("M252 82 H392", "faint");
  s += path("M252 106 H272 L280 97 L288 114 L296 102 L314 104 H342 L350 94 L358 112 L366 104 H392", "accent-line");
  [96, 72, 108].forEach((len, i) => {
    const y = 134 + i * 18;
    s += rect(253, y - 3, 6, 6, 1.5, "accent") + path(D`M268 ${y} H${268 + len}`, "row");
  });
  s += path("M252 182 H392", "faint");
  s += circle(262, 196, 7) + circle(277, 196, 7, "accent") + circle(292, 196, 7);
  // Triage staff and a clinician on the phone.
  s += person({ x: 80, hy: 72, hair: "cap" }).svg;
  const p2 = person({ x: 160, hy: 72, hair: "short", acc: ["lanyard"], arm: "phone" });
  s += p2.svg;
  s += path(D`M${p2.hand[0] + 9} ${p2.hand[1] + 4} H234`, "link") + dot(234, p2.hand[1] + 4);
  // A clinician at a laptop.
  s += desk(430, 98, 174);
  s += laptop(450, 128);
  s += person({ x: 566, hy: 82, hair: "scarf", coat: true, acc: ["steth"], arm: "type", flip: true }).svg;
  s += path("M446 148 H410", "link") + dot(410, 148);
  return s;
}

function reach() {
  let s = ground();
  const pt = person({ x: 66, hair: "long", arm: "phone" });
  s += pt.svg;
  const y = pt.hand[1];
  s += path(D`M${pt.hand[0] + 9} ${y} H286`, "link") + dot(pt.hand[0] + 9, y);
  // What patients send: text, photos, voice notes.
  s += bubble(130, y - 34, 36, 22, { tail: "left", rows: [20, 12], cls: "accent-edge" });
  s += photo(176, y - 30, 30, 22, "accent-edge");
  s += rect(216, y - 30, 62, 20, 10, "accent-edge") + voice(226, y - 20);
  // The organization's Telegram bot.
  s += rect(290, y - 30, 60, 60, 14);
  s += bubble(304, y - 15, 32, 22, { tail: "left", rows: [16, 10] });
  s += path(D`M354 ${y} H428`, "link") + dot(354, y) + head(428, y);
  // The chart, where the messages land.
  s += rect(434, 30, 150, 192, 12);
  s += circle(456, 54, 10) + path("M474 50 H540", "row-ink") + path("M474 61 H520", "row");
  s += path("M448 78 H570", "faint");
  s += bubble(448, 90, 84, 28, { tail: "left", rows: [52, 30] });
  s += photo(448, 130, 44, 30);
  s += bubble(486, 172, 84, 28, { tail: "right", rows: [50], rtl: true, cls: "accent-edge" });
  return s;
}

function data() {
  let s = "";
  // Your organization: a staff iPhone with its copy, the database, storage and the server.
  s += rect(24, 22, 366, 210, 18, "faint optional");
  s += phone(48, 62, 58, 108);
  s += database(77, 96, 13, 22, 4.5);
  s += padlock(77, 138);
  s += database(166, 98, 24, 44);
  s += rect(216, 100, 52, 42, 6) + photo(226, 108, 32, 26);
  s += servers(300, 70, { w: 64, count: 4, stand: false });
  s += path("M112 116 H138", "link") + head(112, 116, -1);
  s += path("M194 120 H212 M272 120 H296", "faint");
  // The outside services the page lists, each reached on its own line.
  const icons = [
    (x, y) => bubble(x + 10, y + 10, 28, 20, { tail: "left", rows: [14, 8] }),
    (x, y) => bell(x + 24, y + 22),
    (x, y) => envelope(x + 24, y + 23),
    (x, y) => servers(x + 9, y + 8, { w: 30, count: 2, uh: 12, gap: 4, stand: false }),
  ];
  icons.forEach((icon, i) => {
    const x = 520, y = 18 + i * 56;
    s += rect(x, y, 48, 46, 10) + icon(x, y);
    s += path(D`M370 120 C450 120 450 ${y + 23} 516 ${y + 23}`, "link");
  });
  s += dot(370, 120);
  return s;
}

function triage() {
  let s = ground();
  const t = person({ x: 66, hair: "bun", acc: ["lanyard"], arm: "card" });
  s += t.svg;
  // The dashboard: three priority rows of patient cards.
  s += rect(150, 30, 254, 190, 12);
  const lanes = [
    [70, "warm", 2],
    [126, "accent-edge", 3],
    [182, undefined, 2],
  ];
  for (const [y, cls, count] of lanes) {
    s += circle(170, y, 5, cls);
    for (let i = 0; i < count; i++) {
      const x = 186 + i * 70;
      s += rect(x, y - 18, 60, 36, 6) + circle(x + 13, y, 6) + path(D`M${x + 24} ${y - 5} H${x + 50} M${x + 24} ${y + 5} H${x + 42}`, "row");
    }
  }
  // The new card going into the urgent row.
  s += rect(326, 52, 60, 36, 6, "accent-edge") + circle(339, 70, 6) + path("M350 65 H376 M350 75 H368", "row");
  s += path(D`M${t.hand[0] + 6} ${t.hand[1] - 14} C140 20 300 10 344 46`, "link") + head(343, 46);
  // Picking the specialty notifies the clinicians.
  s += path("M408 126 H448", "link") + dot(408, 126);
  s += bell(468, 128, "accent-edge");
  s += path("M450 108 Q446 116 448 124 M486 108 Q490 116 488 124", "accent-line");
  s += path("M490 140 H516", "link");
  s += person({ x: 566, hair: "short", coat: true, acc: ["steth"], arm: "phone", flip: true }).svg;
  return s;
}

function chart() {
  let s = ground();
  s += rect(150, 20, 330, 214, 14);
  // Header: patient, record number, latest vitals.
  s += circle(178, 48, 13) + path("M200 42 H286", "row-ink") + path("M200 55 H250", "row");
  s += rect(370, 30, 96, 36, 6) + path("M378 50 H392 L398 40 L405 58 L411 46 L420 49 H458", "accent-line");
  // Sections, one open.
  const bars = [80, 108, 192, 214];
  const bar = (y, open) =>
    rect(166, y - 10, 298, 20, 6, open ? "accent-edge" : undefined) +
    circle(180, y, 3.5, open ? "accent" : "detail") +
    path(D`M192 ${y} H${open ? 280 : 260}`, open ? "row-ink" : "row") +
    path(open ? D`M446 ${y + 2} L451 ${y - 3} L456 ${y + 2}` : D`M446 ${y - 2} L451 ${y + 3} L456 ${y - 2}`, "line");
  s += bar(bars[0], false) + bar(bars[1], true);
  // The open section: a list with one allergy marked.
  [[132, "warm"], [150, "accent"], [168, "accent"]].forEach(([y, cls], i) => {
    s += (cls === "warm" ? circle(186, y, 3.5, "warm") : rect(183, y - 3, 6, 6, 1.5, cls)) + path(D`M198 ${y} H${[150, 120, 170][i]+ 198}`, "row");
  });
  s += bar(bars[2], false) + bar(bars[3], false);
  s += person({ x: 560, hair: "crop", coat: true, acc: ["steth"] }).svg;
  return s;
}

function messaging() {
  let s = ground();
  s += desk(88, 100, 166);
  s += laptop(112, 120);
  s += person({ x: 62, hair: "short", coat: true, acc: ["steth"], arm: "type" }).svg;
  const pt = seated({ x: 566, hy: 112, hair: "scarf", phone: true, flip: true });
  s += pt.svg;
  s += bubble(196, 44, 132, 44, { tail: "left", rows: [86, 58] });
  s += swapMark(330, 114);
  s += bubble(330, 140, 132, 44, { tail: "right", rows: [90, 62], rtl: true, cls: "accent-edge" });
  s += path("M172 116 C186 104 188 96 196 92", "link") + dot(172, 116);
  s += path(D`M466 186 C490 200 ${pt.hand[0] - 20} ${pt.hand[1] + 10} ${pt.hand[0] - 8} ${pt.hand[1] + 2}`, "link") + dot(pt.hand[0] - 8, pt.hand[1] + 2);
  return s;
}

function forPatients() {
  let s = house(40, 250, 110, 40);
  s += ground();
  const pt = seated({ x: 120, hy: 112, hair: "short", phone: true });
  s += pt.svg;
  const [cx, cy] = pt.hand;
  s += circle(cx, cy, 18, "faint");
  s += path(D`M${cx + 13} ${cy - 12.5} L330 46 M${cx + 13} ${cy + 12.5} L330 210`, "faint");
  // The phone, close up: the bot's welcome with the form link, and a reply.
  s += phone(330, 30);
  s += bubble(344, 58, 72, 40, { tail: "left", rows: [48, 34] });
  s += path("M354 88 H392", "accent-line");
  s += bubble(358, 116, 64, 28, { tail: "right", rows: [36], rtl: true, cls: "accent-edge" });
  s += bubble(344, 162, 72, 30, { tail: "left", rows: [44, 30] });
  // The short form the link opens.
  s += path("M440 104 H470", "link") + dot(440, 104) + head(470, 104);
  s += rect(478, 44, 114, 160, 8);
  s += path("M492 62 H550", "row-ink");
  for (const y of [78, 106, 134]) s += path(D`M492 ${y} H530`, "row") + rect(492, y + 6, 86, 14, 4);
  s += checkRow(492, 172, 50, true);
  s += rect(492, 184, 44, 12, 6, "accent");
  return s;
}

function sync() {
  let s = "";
  // The iPhone: an encrypted local copy and a queue of changes made offline.
  s += phone(40, 30);
  s += database(92, 66, 26, 38, 7);
  s += padlock(92, 126);
  for (const y of [158, 174, 190]) s += rect(64, y - 6, 56, 12, 4, "accent-edge") + path(D`M72 ${y} H100`, "row");
  // Up: changes go to the web app and into PostgreSQL.
  s += browser(282, 34, 92, 64);
  s += path("M150 70 C200 70 230 66 278 66", "link") + head(278, 66);
  s += rect(196, 62, 18, 12, 3, "accent-edge");
  s += path("M378 66 C470 66 540 66 552 90", "link") + head(552, 90);
  // PostgreSQL.
  s += database(564, 100, 40, 70, 11);
  // Down: the sync service copies records to the phone.
  s += rect(282, 150, 92, 60, 10);
  s += syncArrows(328, 180, 14);
  s += path("M548 186 C520 196 430 190 378 186", "link") + head(378, 186, -1);
  s += path("M278 182 C230 182 200 178 150 178", "link") + head(150, 178, -1);
  return s;
}

function selfHosting() {
  let s = ground();
  s += person({ x: 62, hair: "long", acc: ["lanyard"] }).svg;
  // One server, its parts as blocks: required solid, optional dashed.
  s += rect(140, 22, 470, 196, 14);
  s += circle(160, 40, 3, "detail") + circle(172, 40, 3, "detail") + path("M190 40 H260", "row");
  s += path("M150 54 H600", "faint");
  s += path("M166 218 V242 M584 218 V242", "line");
  const bx = (i) => 160 + i * 110;
  const block = (i, y, optional, icon) => rect(bx(i), y, 98, 66, 10, optional ? "optional" : undefined) + icon(bx(i) + 49, y + 33);
  s += block(0, 68, false, (x, y) => browser(x - 28, y - 20, 56, 40));
  s += block(1, 68, false, (x, y) => database(x, y - 16, 20, 30, 6));
  s += block(2, 68, false, (x, y) => photo(x - 18, y - 13, 36, 26));
  s += block(3, 68, true, (x, y) => bubble(x - 18, y - 14, 36, 22, { tail: "left", rows: [20, 12] }));
  s += block(0, 142, true, (x, y) => camera(x + 2, y));
  s += block(1, 142, true, (x, y) => swapMark(x, y, 15));
  s += block(2, 142, true, (x, y) => key(x - 2, y - 2));
  s += block(3, 142, true, (x, y) => syncArrows(x, y, 13));
  return s;
}

const CORE = [
  { name: "welcome", height: 256, draw: welcome,
    title: "A clinician at a laptop, triage staff with a phone and a patient with a phone and a chat bubble, all linked to one server in the middle." },
  { name: "patient-journey", height: 180, draw: journey,
    title: "Six stations on one line: a chat message, an intake form, priority rows, a stethoscope, a medicine capsule and a hospital bed." },
  { name: "offline-triage", height: 256, draw: offline,
    title: "Triage staff register a seated patient on a phone with no connection; the new record waits on the phone until the server can be reached." },
  { name: "care-team", height: 256, draw: roles,
    title: "Triage staff, a clinician on a phone and a clinician at a laptop, all linked to one patient chart." },
  { name: "patient-messages", height: 256, draw: reach,
    title: "A patient sends a message, a photo and a voice note from their phone to the organization's bot, which passes them into the patient's chart." },
  { name: "data-location", height: 256, draw: data,
    title: "Inside the organization: a staff phone with a locked copy of the records, the database, file storage and the server. Separate lines lead out to four outside services: chat, push notifications, email and another records system." },
  { name: "triage-board", height: 256, draw: triage,
    title: "Triage staff place a new patient card into the top of three priority rows; a bell links the board to a clinician holding a phone." },
  { name: "chart-sections", height: 256, draw: chart,
    title: "A patient chart as one page: a header with the patient and latest vitals, and a stack of sections with one open showing a list. A clinician stands beside it." },
  { name: "translated-messages", height: 256, draw: messaging,
    title: "A clinician at a laptop and a seated patient with a phone exchange two speech bubbles, with a translation mark between them." },
  { name: "patient-at-home", height: 256, draw: forPatients,
    title: "A patient at home with their phone; close up, the phone shows a chat with the care team and a link that opens a short form." },
  { name: "offline-sync", height: 256, draw: sync,
    title: "An iPhone with a locked local database and a queue of changes. Changes go up to the web app and into the main database; the sync service copies records back down to the phone." },
  { name: "server-parts", height: 256, draw: selfHosting,
    title: "An IT person beside one server holding eight blocks: the web app, database and file storage drawn solid, and five optional services drawn dashed." },
];

// More pictures, one file per docs section (each exports a default array of the same shape).
import CLINICAL from "./scenes-clinical.mjs";
import ADMIN from "./scenes-admin.mjs";
import HOSTING from "./scenes-hosting.mjs";
import TECH from "./scenes-tech.mjs";

export const SCENES = [...CORE, ...CLINICAL, ...ADMIN, ...HOSTING, ...TECH];
