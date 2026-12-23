// Spike 003: can portal messages use the chat storage staff already read, with no Telegram call?
// Throwaway. Run from the repo root (see ../README.md):
//   DATABASE_URL=postgres://postgres@127.0.0.1:5513/pp_spike bun spikes/patient-portal/003-message-seam/check.ts
//
// It writes messages the way a portal send would (the same helper Telegram sends use for the
// save step, minus the Bot API call), listens on the channel the web chart's live updates use,
// and then checks what the web chart (JSON column) and the phone (telegram_messages) would show.
import { randomUUID } from "node:crypto";
import { getPool } from "../../../apps/web/db/connection";
import { addMessageToThread } from "../../../apps/web/lib/telegram-db-helpers";

const pool = getPool();
const chatId = String(900_000_000 + Math.floor(Math.random() * 99_999));
const patientId = randomUUID();

const listener = await pool.connect();
const heard: any[] = [];
listener.on("notification", (n: any) => {
  const p = JSON.parse(n.payload);
  if (p.chat_id === chatId) heard.push(p);
});
await listener.query("LISTEN telegram_threads_changes");

await pool.query(
  `insert into patients (id, first_name, last_name, telegram_chat_id) values ($1, 'Test', 'Portal', $2)`,
  [patientId, chatId],
);
await pool.query(`insert into telegram_threads (chat_id, patient_id) values ($1, $2)`, [chatId, patientId]);

const msg = (text: string, sender: string) => ({
  id: randomUUID(),
  text,
  sender,
  senderId: sender === "patient" ? null : randomUUID(),
  timestamp: new Date(),
  type: "text" as const,
});

// 1. One portal message from a doctor, no Telegram involved.
await addMessageToThread(chatId, msg("Hello from the portal", "Dr. Test"));
await Bun.sleep(300);
const one = await pool.query(
  `select (select count(*) from telegram_messages m join telegram_threads t on t.id = m.thread_id where t.chat_id = $1)::int as rows,
          (select json_array_length(messages) from telegram_threads where chat_id = $1) as json_len`,
  [chatId],
);
console.log("1. single portal message:", one.rows[0], "notifications heard:", heard.length);

// 2. Patient (portal) and doctor (web) writing at the same moment: 10 messages at once.
heard.length = 0;
await Promise.all(
  Array.from({ length: 10 }, (_, i) => addMessageToThread(chatId, msg(`burst ${i}`, i % 2 ? "patient" : "Dr. Test"))),
);
await Bun.sleep(300);
const burst = await pool.query(
  `select (select count(*) from telegram_messages m join telegram_threads t on t.id = m.thread_id where t.chat_id = $1)::int as rows,
          (select json_array_length(messages) from telegram_threads where chat_id = $1) as json_len`,
  [chatId],
);
console.log("2. after 10 simultaneous messages:", burst.rows[0], "(expected 11 in both)", "notifications heard:", heard.length);

// Clean up.
await pool.query(`delete from telegram_threads where chat_id = $1`, [chatId]);
await pool.query(`delete from patients where id = $1`, [patientId]);
listener.release();
await pool.end();
