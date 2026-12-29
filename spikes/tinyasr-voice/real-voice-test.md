# Real-voice test sheet

For Q3 on the `voice-tinyasr` board. Read each line as its own **Telegram voice message** in the
voice-notes topic, in order, at your normal dictating speed. Don't say the number. The agent
downloads the audio, runs it through TinyASR (with and without the hotword list) and Apple's
on-device recognizer, and replies with a table: what each engine wrote, the key words it got right.

Any room is fine; one or two lines somewhere noisy (a hallway, a car) helps too. Say which ones.

## English (please do these)

1. Plan.
2. Start amoxicillin five hundred milligrams three times a day for seven days.
3. Assessment. Community acquired pneumonia.
4. Anesthesia note. Forty two year old male, ASA two, for laparoscopic cholecystectomy. Induction with propofol one hundred fifty milligrams, fentanyl one hundred micrograms and rocuronium fifty milligrams.
5. Intubated with a seven point five endotracheal tube on the first attempt. Ondansetron four milligrams for nausea. Extubated awake.
6. Open reduction internal fixation of a comminuted left distal radius fracture with a volar locking plate and two Kirschner wires.
7. Irrigation and debridement of the right tibia, then an intramedullary nail. IV cefazolin for twenty four hours, non weight bearing.
8. Temperature thirty eight point nine, heart rate one hundred twelve, blood pressure ninety over sixty, oxygen saturation ninety four percent on room air.
9. Allergies: penicillin and sulfa. No known latex allergy.
10. Follow up in two weeks for a wound check and suture removal. Return sooner if the fever comes back.

Line 1 is a single word on purpose (the file mode dropped words said on their own), and line 4
is long and fast on purpose (beam search dropped a whole sentence like it).

## German (if you like)

11. Plan.
12. Amoxicillin fünfhundert Milligramm dreimal täglich für sieben Tage.
13. Offene Reposition und Plattenosteosynthese einer distalen Radiusfraktur links.
14. Temperatur achtunddreißig Komma neun, Sauerstoffsättigung vierundneunzig Prozent.
15. Wiedervorstellung in zwei Wochen zur Wundkontrolle und zum Fadenzug.

## Arabic or Farsi (if a colleague can read them)

Machine-written. A speaker may change the wording before reading; the test only needs the text
that was read.

16. (ar) الخطة: أموكسيسيلين خمسمائة ملغ ثلاث مرات يومياً لمدة سبعة أيام.
17. (ar) الحرارة ثمانية وثلاثون فاصلة تسعة، وتشبع الأكسجين أربعة وتسعون بالمئة.
18. (fa) برنامه: آموکسی‌سیلین پانصد میلی‌گرم، روزی سه بار، به مدت هفت روز.
19. (fa) دمای بدن سی و هشت و نه دهم درجه، اشباع اکسیژن نود و چهار درصد.
