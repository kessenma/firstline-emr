// Pictures for the docs pages listed in docs/features/docs-illustrations-plan.md (hosting).
// Same conventions as scenes.mjs (see README.md): parts from parts.mjs, class names only, no text.
import {
  D, path, rect, circle, ellipse, group,
  person, ground, phone, laptop, desk, servers, database, bubble, sheet,
  browser, syncArrows, padlock, camera, photo, swapMark, key, checkRow,
} from "./parts.mjs";

// ------------------------------------------------------------------ small local parts

const dot = (x, y) => circle(x, y, 2.6, "accent");
/** A small arrowhead on a link, pointing right (dir 1) or left (dir -1). */
const head = (x, y, dir = 1) => path(D`M${x - 5 * dir} ${y - 4} L${x} ${y} L${x - 5 * dir} ${y + 4}`, "accent-line");
/** The same arrowhead pointing down (dir 1) or up (dir -1). */
const headV = (x, y, dir = 1) => path(D`M${x - 4} ${y - 5 * dir} L${x} ${y} L${x + 4} ${y - 5 * dir}`, "accent-line");

/** A repository branch mark: a trunk with one branch (a fork). */
const branch = (cx, cy) =>
  path(D`M${cx - 9} ${cy - 10} V${cy + 10} M${cx - 9} ${cy + 5} C${cx - 9} ${cy - 3} ${cx + 9} ${cy - 1} ${cx + 9} ${cy - 10}`, "line") +
  circle(cx - 9, cy + 14, 4) + circle(cx - 9, cy - 14, 4) + circle(cx + 9, cy - 14, 4, "accent-edge");

/** A deployment dashboard: a window with a sidebar and a grid of tiles. */
function dashboard(x, y, w, h) {
  let s = rect(x, y, w, h, 5) + path(D`M${x} ${y + 9} H${x + w} M${x + w * 0.3} ${y + 9} V${y + h}`, "line");
  s += path(D`M${x + 4} ${y + 17} H${x + w * 0.3 - 4} M${x + 4} ${y + 25} H${x + w * 0.3 - 6}`, "row");
  const gx = x + w * 0.3 + 5, gw = (w * 0.7 - 15) / 2, gh = (h - 24) / 2;
  for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) s += rect(gx + i * (gw + 5), y + 14 + j * (gh + 5), gw, gh, 2);
  return s;
}

/** A terminal window: title bar, prompt mark and a command row. */
function terminal(x, y, w, h) {
  let s = rect(x, y, w, h, 5) + path(D`M${x} ${y + 10} H${x + w}`, "line");
  s += circle(x + 6, y + 5, 1.6, "detail") + circle(x + 11, y + 5, 1.6, "detail") + circle(x + 16, y + 5, 1.6, "detail");
  s += rect(x + 4, y + 14, w - 8, h - 18, 3, "screen");
  const py = y + 14 + (h - 18) / 2;
  s += path(D`M${x + 10} ${py - 5} L${x + 15} ${py} L${x + 10} ${py + 5}`, "accent-line");
  s += path(D`M${x + 20} ${py + 5} H${x + w * 0.72}`, "row-ink");
  return s;
}

/** A shipping-container box (a built service image). */
const box = (x, y, w, h, cls) => {
  let s = rect(x, y, w, h, 3, cls);
  const slats = [];
  for (let xx = x + 7; xx < x + w - 4; xx += 7) slats.push(D`M${xx} ${y + 5} V${y + h - 5}`);
  return s + path(slats.join(" "), "faint");
};

/** A small QR code: three finder squares and a fixed scatter of cells. */
function qr(x, y, size) {
  const c = size / 9;
  let s = rect(x - 4, y - 4, size + 8, size + 8, 4);
  for (const [i, j] of [[0, 0], [6, 0], [0, 6]]) s += rect(x + i * c, y + j * c, 3 * c, 3 * c, 1.5) + rect(x + (i + 1) * c, y + (j + 1) * c, c, c, 0.5, "ink");
  const cells = [[4, 0], [4, 2], [3, 4], [5, 4], [7, 4], [4, 5], [8, 5], [6, 6], [4, 7], [7, 7], [5, 8], [8, 8], [0, 4], [2, 4], [1, 5]];
  for (const [i, j] of cells) s += rect(x + i * c + 0.6, y + j * c + 0.6, c - 1.2, c - 1.2, 0.5, "ink");
  return s;
}

/** A clock face without numbers (something that expires). */
const clock = (cx, cy, r = 7) => circle(cx, cy, r) + path(D`M${cx} ${cy - r * 0.6} V${cy} L${cx + r * 0.45} ${cy + r * 0.3}`, "line");

/** A padlock inside an accent ring (HTTPS, a sign-in check). */
const lockRing = (cx, cy, r = 13) => circle(cx, cy, r, "accent-edge") + padlock(cx, cy - 1);

/** A person seen from the chest up, for small diagrams. */
function bust(cx, cy, hair = "crop") {
  let s = path(D`M${cx - 20} ${cy + 30} V${cy + 22} Q${cx - 20} ${cy + 8} ${cx - 6} ${cy + 8} H${cx + 6} Q${cx + 20} ${cy + 8} ${cx + 20} ${cy + 22} V${cy + 30} Z`);
  s += circle(cx, cy - 9, 11);
  if (hair === "crop") s += path(D`M${cx - 10.8} ${cy - 11} C${cx - 10} ${cy - 22} ${cx + 10} ${cy - 22} ${cx + 10.8} ${cy - 11} Q${cx} ${cy - 16} ${cx - 10.8} ${cy - 11} Z`, "tint");
  return s;
}

/** A filing cabinet with three drawers, standing on the ground. */
function cabinet(x, y, w, g) {
  let s = rect(x, y, w, g - y, 8);
  const dh = (g - y - 24) / 3;
  for (let i = 0; i < 3; i++) {
    const yy = y + 8 + i * (dh + 4);
    s += rect(x + 8, yy, w - 16, dh, 5) + path(D`M${x + w / 2 - 10} ${yy + 12} H${x + w / 2 + 10}`, "row-ink");
  }
  return s;
}

/** A server enclosure: frame, status dots, header row and legs. */
function serverFrame(x, y, w, h, g = 242) {
  return (
    rect(x, y, w, h, 14) +
    circle(x + 20, y + 16, 3, "detail") + circle(x + 32, y + 16, 3, "detail") + path(D`M${x + 48} ${y + 16} H${x + 110}`, "row") +
    path(D`M${x + 10} ${y + 30} H${x + w - 10}`, "faint") +
    path(D`M${x + 26} ${y + h} V${g} M${x + w - 26} ${y + h} V${g}`, "line")
  );
}

// ------------------------------------------------------------------ scenes

/** IT: start here. Coolify builds the fork into containers on one server. */
function forkToServer() {
  let s = ground();
  // The IT person at a laptop, using Coolify's dashboard.
  s += desk(78, 100, 166);
  s += laptop(102, 120);
  s += person({ x: 52, hair: "long", arm: "type" }).svg;
  // Your fork of the repository.
  s += rect(196, 40, 88, 76, 12) + branch(240, 78);
  // One server: Coolify and the services it runs as containers.
  s += serverFrame(326, 26, 290, 186);
  s += rect(344, 70, 80, 126, 8);
  s += dashboard(356, 82, 56, 42);
  s += path("M362 142 H404 M362 152 H392", "row");
  s += lockRing(384, 176, 12);
  const cols = [440, 498, 556];
  const cell = (i, y, cls, icon) => rect(cols[i], y, 50, 58, 8, cls) + icon(cols[i] + 25, y + 29);
  s += cell(0, 70, undefined, (x, y) => browser(x - 18, y - 15, 36, 30));
  s += cell(1, 70, undefined, (x, y) => database(x, y - 12, 14, 22, 4.5));
  s += cell(2, 70, undefined, (x, y) => photo(x - 15, y - 11, 30, 22));
  s += cell(0, 138, "optional", (x, y) => bubble(x - 15, y - 12, 30, 20, { tail: "left", rows: [16, 10] }));
  s += cell(1, 138, "optional", (x, y) => camera(x + 1, y));
  s += cell(2, 138, "optional", (x, y) => swapMark(x, y, 12));
  s += path("M424 99 H434 M424 167 H434", "accent-line") + head(436, 99) + head(436, 167);
  // Coolify pulls the fork; the IT person works in its dashboard.
  s += path("M284 78 H338", "link") + dot(284, 78) + head(340, 78);
  s += path("M164 140 C250 140 290 168 338 168", "link") + dot(164, 140) + head(340, 168);
  return s;
}

/** Quick install: the order the installer works in. */
function quickInstall() {
  const cy = 90;
  const xs = [70, 170, 270, 370, 470, 570];
  let s = path(D`M${xs[0]} ${cy} H${xs[5]}`, "link");
  const card = (x, cls) => rect(x - 38, cy - 38, 76, 76, 14, cls);
  // 1 one command
  s += card(xs[0]) + terminal(xs[0] - 27, cy - 21, 54, 42);
  // 2 Docker and Coolify, only if the server lacks them
  s += card(xs[1], "optional");
  s += box(xs[1] - 21, cy - 2, 42, 24);
  s += path(D`M${xs[1]} ${cy - 26} V${cy - 9}`, "accent-line") + headV(xs[1], cy - 8);
  // 3 the installer waits until you log in to Coolify
  s += card(xs[2], "warm");
  s += rect(xs[2] - 20, cy - 24, 40, 48, 5);
  s += rect(xs[2] - 14, cy - 16, 28, 8, 3) + rect(xs[2] - 14, cy - 3, 28, 8, 3) + rect(xs[2] - 9, cy + 11, 18, 7, 3.5, "accent");
  // 4 builds Firstline and waits for the HTTPS certificate
  s += card(xs[3]);
  s += servers(xs[3] - 32, cy - 24, { w: 38, count: 3, uh: 13, gap: 4, stand: false });
  s += lockRing(xs[3] + 22, cy - 12, 11);
  // 5 the address and a one-time setup code
  s += card(xs[4]);
  s += key(xs[4] + 1, cy - 12);
  s += rect(xs[4] - 25, cy + 4, 50, 16, 8);
  for (let i = 0; i < 5; i++) s += circle(xs[4] - 16 + i * 8, cy + 12, 2, "ink");
  // 6 the first account becomes the admin
  s += card(xs[5]);
  s += bust(xs[5], cy - 6);
  s += circle(xs[5] + 15, cy + 18, 7, "accent-edge") + path(D`M${xs[5] + 11.8} ${cy + 18} L${xs[5] + 14.2} ${cy + 20.5} L${xs[5] + 18.4} ${cy + 15.5}`, "accent-line");
  return s;
}

/** Requirements: the web app build needs memory on top of what is running. */
function memoryHeadroom() {
  let s = "";
  const top = 146, bh = 40;
  // The server's memory as one bar.
  s += rect(40, top, 500, bh, 10);
  const segs = [
    [46, 56, (x) => dashboard(x - 20, 94, 40, 30)],
    [106, 90, (x) => browser(x - 24, 90, 48, 36)],
    [200, 34, (x) => database(x, 98, 12, 22, 4)],
    [238, 40, (x) => photo(x - 13, 100, 26, 20)],
    [282, 20, (x) => bubble(x - 13, 98, 26, 18, { tail: "left", rows: [12] })],
  ];
  for (const [x, w, icon] of segs) {
    const cx = x + w / 2;
    s += rect(x, top + 5, w, bh - 10, 5, "tint");
    s += icon(cx) + path(D`M${cx} 132 V${top - 4}`, "faint");
  }
  // The new version being built: a large extra share on top.
  const bx = 306, bw = 196;
  s += rect(bx, top + 5, bw, bh - 10, 5, "warm");
  const hatch = [];
  for (let x = bx + 8; x < bx + bw - 14; x += 14) hatch.push(D`M${x} ${top + 30} L${x + 12} ${top + 10}`);
  s += path(hatch.join(" "), "warm-line");
  const wx = bx + bw / 2;
  s += rect(wx - 42, 52, 84, 64, 6, "warm") + path(D`M${wx - 42} 63 H${wx + 42}`, "warm-line");
  s += path(D`M${wx - 32} 76 H${wx + 10} M${wx - 32} 86 H${wx + 22}`, "row");
  s += rect(wx - 32, 98, 64, 8, 4) + rect(wx - 32, 98, 36, 8, 4, "accent");
  s += path(D`M${wx} 120 V${top - 4}`, "faint");
  // A swap file extends it on small servers.
  s += rect(552, top, 64, bh, 10, "optional");
  s += rect(566, 98, 36, 24, 5, "optional") + circle(594, 110, 2.4, "detail") + path("M574 110 H586", "row");
  s += path(D`M584 126 V${top - 4}`, "faint");
  return group(s, "translate(0 -24)");
}

/** Provision a server: only a few openings in the provider's firewall. */
function providerFirewall() {
  let s = ground();
  // The hosting provider: firewall in front of the server.
  s += path("M282 242 V22 Q282 14 290 14 H608 Q616 14 616 22 V242", "faint");
  // People using Firstline in a browser, and the IT person over SSH.
  s += browser(150, 30, 96, 62);
  s += desk(78, 100, 166);
  s += laptop(102, 120);
  s += person({ x: 52, hair: "scarf", arm: "type" }).svg;
  // The wall, with three openings.
  s += rect(298, 30, 30, 212, 3);
  const bricks = [];
  for (let y = 44, i = 0; y < 242; y += 14, i++) {
    bricks.push(D`M298 ${y} H328`);
    const x = i % 2 ? 308 : 318;
    bricks.push(D`M${x} ${y} V${Math.min(y + 14, 242)}`);
  }
  s += path("M308 30 V44", "faint") + path(bricks.join(" "), "faint");
  const ring = (y, icon) => circle(313, y, 14, "accent-edge") + icon(313, y);
  s += ring(62, (x, y) => padlock(x, y - 1));
  s += ring(104, (x, y) => circle(x, y - 3, 4.5, "accent-edge") + path(D`M${x - 3} ${y + 1} L${x - 4.5} ${y + 8} L${x} ${y + 5.5} L${x + 4.5} ${y + 8} L${x + 3} ${y + 1}`, "accent-line"));
  s += ring(150, (x, y) => key(x + 1, y));
  // The server behind it.
  s += servers(476, 92, { w: 76, count: 4 });
  s += path("M246 54 C272 54 276 62 297 62", "link") + dot(246, 54);
  s += path("M246 76 C274 76 276 104 297 104", "link") + dot(246, 76);
  s += path("M164 140 C230 140 256 150 297 150", "link") + dot(164, 140);
  s += path("M329 62 C410 62 420 105 470 105", "link") + head(472, 105);
  s += path("M329 104 C410 104 420 131 470 131", "link") + head(472, 131);
  s += path("M329 150 C410 150 420 157 470 157", "link") + head(472, 157);
  return s;
}

/** Domains: each hostname reaches its own service through the proxy. */
function hostnameRouting() {
  let s = "";
  const ys = [38, 74, 110, 146, 182, 218];
  const optional = [false, false, false, true, true, true];
  const names = [72, 92, 64, 80, 86, 70];
  const rows = [56, 48, 60, 44, 52, 50];
  const icons = [
    (x, y) => browser(x - 13, y - 10, 26, 20, { rows: false }),
    (x, y) => photo(x - 12, y - 8, 24, 16),
    (x, y) => dashboard(x - 13, y - 10, 26, 20),
    (x, y) => syncArrows(x, y, 7),
    (x, y) => camera(x + 1, y),
    (x, y) => key(x + 1, y),
  ];
  // The server, with the proxy that holds the certificates.
  s += rect(282, 12, 334, 232, 16, "faint");
  ys.forEach((y, i) => {
    const cls = optional[i] ? "optional" : undefined;
    // Hostname on the left, service on the right.
    const yy = 128 + (y - 128) * 0.38;
    s += path(D`M178 ${y} C240 ${y} 250 ${yy} 294 ${yy}`, "link");
    s += path(D`M362 ${yy} C410 ${yy} 420 ${y} 466 ${y}`, "link");
    s += rect(28, y - 13, 150, 26, 13, cls) + padlock(46, y - 1) + path(D`M62 ${y} H${62 + names[i]}`, "row");
    s += rect(470, y - 15, 122, 30, 8, cls) + icons[i](491, y) + path(D`M514 ${y} H${514 + rows[i]}`, "row");
  });
  s += rect(298, 80, 60, 96, 12) + lockRing(328, 128, 15);
  return s;
}

/** Backups: what the built-in backup holds, and the copies kept off the server. */
function backupCopies() {
  let s = ground();
  s += serverFrame(24, 22, 368, 190);
  // Records in the database; the built-in backup file, encrypted.
  s += database(84, 104, 30, 56, 8);
  s += sheet(132, 66, 54, 64, { rows: [30, 22, 32] });
  s += lockRing(186, 68, 11);
  s += path("M114 116 C122 100 124 98 128 98", "link") + head(130, 98);
  // Object storage: media files, and the backup saved beside them.
  s += rect(232, 62, 126, 120, 10);
  s += photo(244, 74, 46, 32) + photo(300, 74, 46, 32);
  s += rect(244, 118, 46, 52, 5, "accent-edge") + path("M252 132 H280 M252 142 H272 M252 152 H278", "row");
  s += rect(300, 118, 46, 52, 5) + path("M308 132 H334 M308 142 H326 M308 152 H336", "row");
  s += path("M200 98 H228", "link") + head(230, 98);
  // Off the server: three copies, one per drawer.
  s += cabinet(512, 52, 96, 242);
  const ys = [92, 152, 210];
  s += path(D`M358 ${ys[0]} H412`, "link") + dot(358, ys[0]);
  s += path(D`M358 ${ys[1]} H412`, "link") + dot(358, ys[1]);
  s += path("M114 150 C150 150 150 196 200 196 H414", "link") + dot(114, 150);
  s += rect(418, ys[0] - 20, 34, 40, 5, "accent-edge") + path(D`M425 ${ys[0] - 8} H444 M425 ${ys[0]} H440 M425 ${ys[0] + 8} H445`, "row");
  s += lockRing(452, ys[0] - 18, 9);
  s += photo(416, ys[1] - 14, 40, 28);
  s += database(436, 184, 16, 22, 5);
  s += path(D`M462 ${ys[0]} H504`, "link") + head(506, ys[0]);
  s += path(D`M462 ${ys[1]} H504`, "link") + head(506, ys[1]);
  s += path(D`M460 196 C484 196 482 ${ys[2]} 504 ${ys[2]}`, "link") + head(506, ys[2]);
  return s;
}

/** Updating: the database check decides whether the new version starts. */
function deployCheck() {
  const cy = 100;
  let s = "";
  const card = (x, cls) => rect(x - 36, cy - 36, 72, 72, 12, cls);
  // Upstream, your fork, the new build, the check.
  s += card(60) + branch(60, cy);
  s += card(168, "accent-edge") + branch(168, cy);
  s += card(276) + box(254, cy - 16, 44, 32);
  s += card(384) + checkRow(366, cy - 16, 26, true) + checkRow(366, cy, 26, true) + checkRow(366, cy + 16, 26, true);
  for (const x of [96, 204, 312]) s += path(D`M${x} ${cy} H${x + 30}`, "link") + head(x + 32, cy);
  // Only additions: applied, and the new version starts.
  s += path(D`M420 ${cy - 12} C446 ${cy - 12} 444 56 466 56`, "link") + head(468, 56);
  s += rect(472, 22, 144, 68, 12, "accent-edge");
  s += database(506, 40, 16, 28, 5);
  s += browser(536, 36, 64, 40);
  // Anything that could lose data: nothing applied, the deploy stops.
  s += path(D`M420 ${cy + 12} C446 ${cy + 12} 444 146 466 146`, "warm-line optional");
  s += path("M461 142 L466 146 L461 150", "warm-line");
  s += rect(472, 112, 144, 68, 12, "warm");
  s += circle(504, 146, 13, "warm") + path("M498 146 H510", "warm-line");
  s += path("M530 134 H594 M530 146 H580 M530 158 H588", "row");
  return s;
}

/** The iPhone app with your server: an invite carries only the server's address. */
function connectApp() {
  let s = "";
  // The invite: a QR code and a link.
  s += rect(28, 48, 124, 160, 12);
  s += qr(54, 70, 72);
  s += rect(46, 168, 88, 22, 11) + path("M60 179 H118", "row");
  // Only the address travels.
  s += path("M152 128 H256", "link") + dot(152, 128) + head(258, 128);
  s += rect(176, 116, 56, 24, 12, "accent-edge") + path("M188 128 H220", "row");
  // The phone, close up: a card with the organization's name and logo to confirm.
  s += phone(266, 30, 108, 196);
  s += rect(280, 62, 80, 112, 10, "accent-edge");
  s += circle(320, 92, 15, "tint") + path("M320 101 C312 95 312 87 320 82 C328 87 328 95 320 101 Z M320 101 V90", "line");
  s += path("M296 120 H344", "row-ink") + path("M302 132 H338", "row");
  s += rect(292, 146, 56, 16, 8, "accent");
  s += rect(292, 186, 56, 16, 8);
  // The server answers with the name and logo.
  s += servers(540, 82, { w: 64, count: 3, stand: false });
  s += path("M534 116 H380", "link") + dot(534, 116) + head(380, 116, -1);
  s += rect(430, 98, 60, 36, 7) + circle(447, 116, 8, "tint") + path("M447 121 C443 118 443 113 447 110 C451 113 451 118 447 121 Z", "line") + path("M460 112 H480 M460 121 H474", "row");
  return s;
}

/** Object storage: who reaches the files, and by which way. */
function fileAccess() {
  let s = "";
  // Staff browsers and phones, outside the server.
  s += laptop(44, 52, 64, 44);
  s += rect(58, 140, 40, 74, 8) + rect(63, 149, 30, 56, 4) + rect(70, 144, 16, 2.5, 1.25, "detail");
  s += photo(67, 154, 22, 16) + path("M68 182 H88 M68 192 H82", "row");
  // The server: web app, notifications server and storage.
  s += rect(222, 16, 394, 224, 16, "faint");
  s += browser(292, 34, 100, 62);
  s += rect(292, 166, 100, 56, 10) + bubble(322, 178, 40, 26, { tail: "left", rows: [22, 14] });
  s += rect(478, 64, 118, 128, 12);
  s += photo(492, 78, 40, 30) + photo(542, 78, 40, 30) + photo(492, 120, 40, 30) + rect(542, 120, 40, 30, 3) + path("M550 130 H574 M550 140 H566", "row");
  s += path("M500 172 H574", "row");
  // Everyone but the notifications server comes in through the public HTTPS address.
  s += path("M116 82 C170 82 180 120 206 124", "link") + dot(116, 82);
  s += path("M100 178 C170 178 180 136 206 132", "link") + dot(100, 178);
  const ticket = (x, y) => rect(x - 15, y - 10, 30, 20, 5, "accent-edge") + clock(x, y, 6);
  s += ticket(162, 99) + ticket(162, 160);
  s += path("M288 64 C250 64 236 92 236 110", "link") + headV(236, 112);
  s += lockRing(236, 128, 15);
  s += path("M252 128 H472", "link") + head(474, 128);
  // The notifications server uses the internal network.
  s += path("M396 194 C440 194 440 170 472 170", "link") + dot(396, 194) + head(474, 170);
  return s;
}

/** Staff bot: notices queue in the database and reach staff in Telegram. */
function staffNoticeQueue() {
  let s = "";
  // The web app writes notices to a queue in the database.
  s += browser(24, 40, 96, 66);
  s += path("M160 40 V168 A36 9 0 0 0 232 168 V40 Z") + ellipse(196, 40, 36, 9);
  const cards = [["warm", 72], [undefined, 100], [undefined, 128], [undefined, 156]];
  for (const [cls, y] of cards) s += rect(172, y - 9, 48, 18, 5, cls) + circle(182, y, 4, cls === "warm" ? "warm" : undefined) + path(D`M191 ${y} H212`, "row");
  s += path("M124 74 H156", "link") + dot(124, 74) + head(158, 74);
  // Urgent first, out through the notifications server to the chat service.
  s += path("M222 72 H280", "link") + head(282, 72);
  s += servers(288, 50, { w: 56, count: 2, uh: 18, gap: 4, stand: false });
  s += path("M348 72 H380", "link") + head(382, 72);
  s += rect(388, 48, 48, 48, 12) + bubble(398, 58, 28, 20, { tail: "left", rows: [14, 8] });
  s += path("M440 72 H486", "link") + head(488, 72);
  // The staff member's phone: a short notice with an Open button.
  s += phone(496, 26, 104, 196);
  s += bubble(508, 52, 80, 46, { tail: "left", rows: [52, 36] });
  s += rect(514, 116, 66, 18, 9, "accent");
  s += bubble(508, 158, 80, 32, { tail: "left", rows: [44], cls: "faint" });
  // Open leads back to the web app, which checks who is signed in.
  s += path("M512 125 C470 125 470 232 330 232 H120 C76 232 72 160 72 112", "link") + dot(512, 125) + headV(72, 110, -1);
  s += lockRing(300, 232, 13);
  return s;
}

/** Admin SSO: the sign-in gate in front of the admin consoles. */
function adminSso() {
  let s = ground();
  // An admin opens a console; the gate asks Zitadel, which asks the web app.
  const admin = person({ x: 56, hair: "bun", arm: "phone" });
  s += admin.svg;
  s += path(D`M${admin.hand[0] + 9} 128 H154`, "link") + dot(admin.hand[0] + 9, 128);
  s += lockRing(172, 128, 16);
  // The two consoles behind it.
  s += browser(236, 28, 104, 64, { rows: false });
  s += database(288, 56, 13, 22, 4.5);
  s += browser(236, 110, 104, 64, { rows: false });
  s += photo(272, 128, 32, 24);
  s += path("M172 110 C172 70 196 60 230 60", "link") + head(232, 60);
  s += path("M190 128 H230", "link") + head(232, 128);
  // Zitadel, using the web app as the identity source.
  s += path("M172 146 V176", "link");
  s += circle(172, 196, 17) + key(173, 196);
  s += path("M191 196 H384", "link") + head(386, 196);
  // The web app with its own sign-in, which staff use directly.
  s += browser(392, 158, 124, 76, { rows: false });
  s += rect(412, 184, 52, 10, 3) + rect(412, 200, 52, 10, 3) + rect(412, 216, 30, 8, 4, "accent");
  s += padlock(490, 202);
  const staff = person({ x: 584, hair: "short", arm: "phone", flip: true });
  s += staff.svg;
  s += path(D`M${staff.hand[0] - 9} 128 C500 128 470 132 470 150`, "link") + dot(staff.hand[0] - 9, 128) + headV(470, 152);
  return s;
}

export default [
  { name: "fork-to-server", height: 256, draw: forkToServer,
    title: "An IT person at a laptop works in a deployment dashboard on one server. The dashboard pulls the organization's fork of the repository and runs each service as its own block: the web app, database and file storage solid, other services dashed." },
  { name: "quick-install-steps", height: 128, draw: () => group(quickInstall(), "translate(0 -26)"),
    title: "Six steps in a row: one command in a terminal, Docker and Coolify installed if missing, a pause for the Coolify login, the server built with an HTTPS certificate, a setup code, and the first account marked as admin." },
  { name: "memory-headroom", height: 160, draw: () => group(memoryHeadroom(), "translate(0 -26)"),
    title: "A server's memory as one bar: Coolify, the web app, the database, file storage and the bot each take a share, the build of a new web app version takes a large extra share on top, and a dashed swap file extends the bar." },
  { name: "provider-firewall", height: 256, draw: providerFirewall,
    title: "Browser traffic and an IT person's SSH connection with a key pass through three openings in a firewall wall at the hosting provider, in front of the server." },
  { name: "hostname-routing", height: 256, draw: hostnameRouting,
    title: "Six web addresses, each with a padlock, all lead to one proxy on the server, which passes each to its own service: the web app, file storage, the Coolify dashboard, and dashed optional services for offline sync, video and sign-in." },
  { name: "backup-copies", height: 256, draw: backupCopies,
    title: "On the server, the database's records become an encrypted backup file saved in file storage next to the media files. Three copies leave the server for a filing cabinet elsewhere: the backup file, the media files and a database dump." },
  { name: "deploy-check", height: 200, draw: deployCheck,
    title: "Upstream changes go to the organization's fork, are built into a new image and pass a database check. Additions lead on to the database and the new web app; changes that could lose data lead to a stopped deploy and a log." },
  { name: "connect-app", height: 256, draw: connectApp,
    title: "An invite with a QR code and a link passes only an address to a phone. The server sends back its name and logo, which the phone shows on a card to confirm before sign-in." },
  { name: "file-access", height: 256, draw: fileAccess,
    title: "Staff laptops and phones fetch files from storage with short-lived links, through the server's public HTTPS address, which the web app uses too; the notifications server reaches storage directly inside the server." },
  { name: "staff-notice-queue", height: 256, draw: staffNoticeQueue,
    title: "The web app puts notices in a queue in the database, urgent ones first. The notifications server sends them through a chat service to a staff phone, where an Open button leads back to the web app through a sign-in check." },
  { name: "admin-sso", height: 256, draw: adminSso,
    title: "An admin reaches the database and storage consoles through a sign-in gate that asks Zitadel, which uses the web app as the identity source. A staff member signs in to the web app directly." },
];