# Patient portal: questions

Every open question, answerable in one sitting, each with the default work goes on with. When
Kyle answers, the lead moves the answer to the README's "Decisions from Kyle" and rewrites what
it touches. Agents add new questions at the bottom of "Open", numbered on, with the default used.

## Open (round 2)

On the survey board `patient-portal-round2` (the lead publishes it). Questions marked
**blocks** decide something the first wave builds; the first wave starts on their defaults and
only the marked phase changes if the answer differs.

| # | Question | Default being used | Blocks the first wave? | Needed by |
|---|---|---|---|---|
| R2-Q1 | When a patient changes their chart, does it apply at once? | At once, but removing an allergy goes to the care team as a request | **blocks** | Phase 1 (table shape), 9 |
| R2-Q2 | Record staff chart edits too, in the same place? | One record for staff and patient edits, with History in the chart | **blocks** | Phase 1, 8 |
| R2-Q3 | Notice texts: one for the organization, or per mission? | Organization text, each mission may use its own | no | Phase 6 |
| R2-Q4 | Which of their details may patients change themselves? | Contact details and language; name and date of birth through the care team | no | Phase 9 |
| R2-Q5 | What do patients see of their chart? | That list, without clinical notes | no | Phase 7 |
| R2-Q6 | How often may the Telegram notice ring? | That rule | no | Phase 6 |
| R2-Q7 | The privacy statement for patients | Use this wording | no | Phase 6 |
| R2-Q8 | Patient chooses: where do they choose? | In the bot and in the portal | no | Phase 5, 6 |
| R2-Q9 | Prescriptions in the portal without the access code? | Show it directly to the signed-in patient | no | Phase 7 |
| R2-Q10 | Portal on the public demo? | Yes, with the demo-only button | no | Phase 10 |
| R2-Q11 | Translations before a native speaker has checked them? | Ship the drafts, marked for checking | no | Phases 2-9 |
| R2-Q12 | Phone app labels | In the next build that goes out anyway | no | Phase 12 |
| R2-Q13 | Reading the portal's docs before they go live | A private preview before the merge, pages listed for you | no | Phase 11 |
| P6-Q1 | Does the 4-a-day notice limit count invites and the "Telegram again" notice? | No: only notices of new messages count; invites go at most once a day anyway | no | Phase 6 |
| P6-Q2 | May the admin's own notice text hold a phone number or a call to action? | Yes, any words without braces (other than `{clinic}`) or web addresses, up to 300 characters | no | Phase 6 |

### Decided by the plan (say if you disagree)

- The doorbell's button mints a fresh sign-in link when tapped; the doorbell never carries a link that signs in by itself (D4).
- The sign-in link carries its token after `#`, so it never reaches server logs, and the landing page needs a tap (D2).
- Pairing codes are checked before link codes in the bot; a 6-digit message that isn't a code is still saved as today (D23).
- The portal polls every 10 s while visible instead of a live stream (D24).
- Messages a portal patient sends on Telegram get the portal reply at most once per 10 minutes per chat.
- Switching a mission back to Telegram does not re-send portal messages to Telegram; the patient gets one notice (README → Switching mode).
- The intake form opens as it does today (the existing page), not a portal copy (D14).
- No files (PDFs) to patients in v1: nothing sends them today (F26).
- Session bounds: idle 5-240 minutes, at most 1-72 hours; defaults 30 minutes and 12 hours (D16).
- The chart change record isn't in the chart PDF or FHIR export in v1.
- Staff texts stay English (the staff UI isn't translated today); all patient texts in 8 languages.
- No date-of-birth or PIN switch anywhere in the admin UI (D3).
- No beta switch and no Beta marks (your message of 2026-12-23): every mission starts on Telegram and portal routes refuse every other patient, so each part can reach main safely (D19, D28).
- The patient help is three short docs pages in a folder (opening the portal, messages and language, documents and health), so packages that run side by side never edit the same page (docs.md).

## Answered

### Round 1: board `patient-portal`, Kyle, 2026-12-23

Word for word from the survey page (last answer per question). Quoted notes are his own typing.

**Q1. How should patients sign in to the portal?**  
Choice: Link from the bot, plus a code for another device (current default)  
Answered: 2026-12-23 06:31 UTC

**Q2. Ask for something besides Telegram when signing in?**  
Choice: Nothing else: Telegram plus short sessions (current default)  
Note: "I think the birthday option and pin options are good, but… I’m a bit worried about how the edge cases to get around those when patients forget them?"  
Answered: 2026-12-23 06:32 UTC

**Q3. Which modes can an admin pick for a mission?**  
Choice: Telegram chat / Portal / Patient chooses (current default)  
Note: "I think in this we should put in some sort of information about to research the country the mission is in to figure out if it’s legal to have medical conversations in telegram… or maybe we should also setup some sort of privacy statement informing patients that communicate through telegram is not encrypted… idk how to phrase it delicately. I’m not trying to insinuate that telegram is likely going to be hacked, but this is the impetus for building out this feature. I still want to setup logic so that patients get noticed via telegram when a firstline staff member responds to them, but then I don’t want to over kill it so if the patient is in the web browser chatting with their first line agent they aren’t also getting notified over telegram."  
Answered: 2026-12-23 06:39 UTC

**Q4. What may the Telegram notice say?**  
Choice: (no choice ticked)  
Other: "I think some boilerplate options we can let the admin choose from in a form, but then also let them edit it and save a custom one if they want. With ideally being able to edit one of the boilerplates"  
Answered: 2026-12-23 06:40 UTC

**Q5. A portal patient writes in Telegram anyway. What happens?**  
Choice: Keep it in the chart and reply with a portal button (current default)  
Note: "I’m ok.. with it staying, but when using the patient portal I want to make sure we aren’t using the telegram endpoints so we are getting around the encryption aspect. And keep it close looped"  
Answered: 2026-12-23 06:42 UTC

**Q6. Which home screen fits your patients better?**  
Choice: B, chat first (current default)  
Note: "Yeah I think… for the first version just keeping chat is good. I would … like a way for patients to see their charts though, and then being able to edit it if they need to. But if they do edit the chart I want to ensure those edits are logged the same way it’s logged when/if clinical staff edits the chart."  
Answered: 2026-12-23 06:44 UTC

**Q7. What should the first version include?**  
Choice: All of that plus the intake form and visit summaries  
Note: "This looks good, but similar to the patient intake- I want to ensure this chat interface and patient portal is in the patients language. In the intake we are taking the patients language, and we can use that to show the patient language. But then in the UU should be able to let them change it elegantly too. If they do change it can ask them if they want to update their preferred language too. Or if it’s just a one time switch type of deal."  
Answered: 2026-12-23 06:47 UTC

**Q8. Patients without a Telegram account?**  
Choice: Not in the first version (current default)  
Note: "Right… there is a world where we add in sms and other messaging platforms, but for a completely free and as easy to setup system as possible — telegram is kinda the play."  
Answered: 2026-12-23 06:48 UTC

**Q9. How long does a portal sign-in last?**  
Choice: Admin chooses per mission  
Note: "Yeah letting admins choose sounds good. Also, want to make sure we translate this correctly for patients"  
Answered: 2026-12-23 06:50 UTC

**Q10. Where does the portal live?**  
Choice: /portal on the same address as the staff app (current default)  
Note: "Yeah- I think just putting it on the same server and not setting up a whole new sub domain… I wouldn’t be surprised if some org in the future wants the sub domain, but for now- just a route works"  
Answered: 2026-12-23 06:51 UTC

**Q11. What next, once you've answered?**  
Choice: Write the full phased plan, then build phase 0 (no visible change) (current default)  
Note: "Yeah I’m down to build it out to fruition overnight honestly. I have a Claude reset that only lasts 36 hours. So we can even get onto main. I know I need this"  
Answered: 2026-12-23 06:56 UTC

**FIX-JSON. Merge the lost-message fix to main?**  
Choice: Merge it when ready  
Answered: 2026-12-23 06:56 UTC

What changed because of them: README → Decisions from Kyle (D1-D29).
