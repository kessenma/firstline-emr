# The machine-translation line (not confirmed)

The one line a patient page in a machine-written language carries (README D7, Kyle's answers
to Q4 and Q17). The page shows it in its own language and in English, also next to a consent
text. Code: `packages/shared/src/constants/patientMachineLine.ts`.

All seven lines below were written by a machine on 2026-12-24 (package `lang-p6-settings`).
**None is confirmed.** A reader of each language should check its line; until then the line
says what it is about itself.

English (the source):

> A machine translated this text. No person has checked it yet. Ask the staff if something is unclear.

| Language | Line | Confirmed by | Date |
|---|---|---|---|
| German | Dieser Text wurde maschinell übersetzt. Noch hat ihn kein Mensch geprüft. Fragen Sie das Personal, wenn etwas unklar ist. | | |
| Farsi | این متن را ماشین ترجمه کرده است. هنوز هیچ انسانی آن را بررسی نکرده است. اگر چیزی روشن نیست، از کارکنان بپرسید. | | |
| Pashto | دا متن ماشین ژباړلی دی. تر اوسه کوم انسان نه دی کتلی. که کوم شی روښانه نه وي، له کارکوونکو وپوښتئ. | | |
| Turkish | Bu metni bir makine çevirdi. Henüz hiçbir kişi kontrol etmedi. Anlaşılmayan bir şey olursa personele sorun. | | |
| Urdu | اس متن کا ترجمہ مشین نے کیا ہے۔ ابھی تک کسی شخص نے اسے نہیں جانچا۔ اگر کچھ واضح نہ ہو تو عملے سے پوچھیں۔ | | |
| Spanish | Una máquina tradujo este texto. Ninguna persona lo ha revisado todavía. Pregunte al personal si algo no está claro. | | |
| French | Une machine a traduit ce texte. Personne ne l'a encore vérifié. Demandez au personnel si quelque chose n'est pas clair. | | |

Where it shows:

- the intake form, under the language menu (every step, and the page after sending);
- next to the patient agreement, when the text shown is machine-written and not marked checked
  (the stored consent then has `draft_text = true`);
- the patient's prescription page.

Not yet: the video-call page for patients and the access-denied page. A later small change.
