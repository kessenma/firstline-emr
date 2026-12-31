# Gxza Health (Amana Telehealth): what they do, and what Firstline would need

Status: research only, nothing built. Written 30 Dec 2026 on `docs/gxza-research` from `main` at
d9610b28. Read with the [programs plan](../README.md) and the
[consultation queue plan](../../consultation-queue/README.md), which were written with this client in
mind.

## Who they are

- Free telehealth (medical and mental health) and medicines for people in Gaza and Gazans in Egypt.
  US 501(c)(3), zakat-eligible, EIN 93-4666235
  ([site](https://gxzahealth.org/), [donate](https://gxzahealth.org/donate/)).
- Legal name changed in 2025 to **Amana Telehealth**; the site and socials still say Gxza Health
  ([GuideStar, from the Form 990](https://www.guidestar.org/profile/93-4666235)).
- Scale: "more than 12,000 medical and mental-health consultations", over 6,000 patients, medicine
  bought for over 5,000
  ([LaunchGood campaign](https://beta.launchgood.com/v4/campaign/provide_telehealth_for_gaza_and_beyond)).
- Medicine spend is large and rising: they project a monthly medication need of roughly
  $69,851–$94,819
  ([LaunchGood, Keep Them Alive](https://www.launchgood.com/v4/campaign/keep_them_alive_daily_medicine__telehealth_for_gaza)).
- Volunteers are worldwide (New Zealand, Jordan, Canada on the volunteer page) and Arabic-speaking;
  three volunteer tracks: clinician/therapist, healthcare operations, other skills
  ([volunteer](https://gxzahealth.org/volunteer/)).
- Two departments work together on one family: **Medicine** and **MHPSS** (the "Mona" story: the
  girl to a psychotherapist, her father to a rheumatologist) ([site](https://gxzahealth.org/)).
- Their donate page already budgets for "Tech Development for Patient Care: hiring developers to
  create automated software to match and aid more patients and utilize more of our provider
  network" ([donate](https://gxzahealth.org/donate/)). That is the opening.

## How a patient moves through today

From the site's "How does our service work?" ([site](https://gxzahealth.org/)) and the Form 990
([GuideStar](https://www.guidestar.org/profile/93-4666235)):

1. **Google Form** (Arabic), one form per family member.
2. **A volunteer triages** and assigns a doctor or specialist (the 990 says the triage team is
   reached "via WhatsApp").
3. **The specialist is notified and contacts the patient on WhatsApp**; follow-up is on WhatsApp.
   Video calls happen for some cases (the "Taysir" story).
4. **A pharmacist contacts the patient** for guidance and pickup. The 990: the organisation pays for
   medicines by **reimbursing Altakaful on presentation of pharmacy receipts**. The intake form lists
   three pickup points, all in Cairo/Giza.

Beyond medicines, campaigns mention covering labs, imaging, procedures, dental care, hearing aids,
glasses, breast cancer therapy, palliative care and hospital debt
([LaunchGood](https://beta.launchgood.com/v4/campaign/provide_telehealth_for_gaza_and_beyond)).

Notion is not mentioned anywhere public. From Kyle's meeting, it is where cases are tracked.

## Their intake form, field by field

Read from the live form's page data (`FB_PUBLIC_LOAD_DATA_`), not submitted
([form](https://docs.google.com/forms/d/e/1FAIpQLScRDB2bmjtz44PsZx-yThJiU1rXFXud0S5xERkPP-H9k1D8ww/viewform)).
Sections branch on where the patient lives.

| Section | Fields | Firstline intake today |
| --- | --- | --- |
| General | Full name; **applied before?** (no / same number / different number); sex; date of birth (MM-DD-YYYY); **national ID number**; **WhatsApp country code** (+970, +972, +20) and number; country (Palestine / Egypt) | Name, sex, DOB yes. No returning-patient question, no national ID, no phone/WhatsApp |
| Inside Gaza | Area, from a list of ~20 (Gaza Port, Sheikh Zayed, Deir al-Balah, Mawasi…); **good internet?** | No location list, no connectivity flag |
| eSIM request | Mobile networks at your location (Cellcom, Partner, Pelephone, Hot, Orange/Vodafone/Etisalat Egypt). Partner **Gaza Online** supplies eSIMs to keep patients reachable | No partner referrals |
| Egypt | Governorate (Cairo / Giza / other) | — |
| Medical | Complaint in detail; onset date; duration; happened before (how often); severity; constant or comes and goes; what eases it; what worsens it; chronic diseases; current medicines; **weight (kg)**; **last HbA1c**; **last blood pressure**; "done" | Complaint, medicines, allergies yes. No structured symptom questions, no weight/HbA1c/BP |
| Hidden section | Which chronic medicines you get from government/**UNRWA** clinics; **can you afford your medicine?**; **nearest pickup point** (New Cairo; 6th October; Sheikh Zayed, Giza; none) | None of these |
| Consent | Patient from Gaza since Oct 2023; agrees data is shared with Gxza Health and licensed clinicians, **and may be passed to other NGOs** that can help or supply medicine | Registration terms exist; no NGO-sharing clause |

Two things to ask about: the form says no medicines are dispensed "except antibiotics depending on
the complaint", while the site and campaigns talk about chronic medicines; and the Egypt pickup
points suggest the pharmacy flow is mainly for Gazans in Egypt.

## What Firstline already covers

- **Triage → specialty → clinicians notified**, with MedGemma suggestions that a person approves
  (`apps/docs/content/docs/clinicians/triage.mdx`, `docs/features/medgemma/triage-specialty.md`).
- **Prescriptions** with a patient link + 6-digit code, a pharmacist QR page with Not Reviewed /
  Partially Filled / Declined / Completed, cancellation by clinician, pharmacy or patient, and
  "Request for Unavailable Medications" to the admins
  (`apps/docs/content/docs/clinicians/prescriptions.mdx`, `.../patients/for-pharmacists.mdx`).
- **Video calls**, care teams, charts, notes, Arabic intake and right-to-left pages.
- **Programs**: a mission marked ongoing, quarters, a renameable "Mission" word; Phase 0 schema is
  built (`docs/features/programs/README.md`).
- **CSV patient import** on the dashboard's **+** (`apps/docs/content/docs/clinicians/triage.mdx`),
  a starting point for moving Notion data in.

## Gaps, most important first

### 1. WhatsApp as a patient channel (the blocker)

Everything patient-facing in Firstline goes through Telegram
(`apps/docs/content/docs/leadership/how-patients-reach-you.mdx`); WhatsApp is "Being explored" on
the roadmap, and `packages/shared/src/messaging/channels.ts` was written so WhatsApp is one more
entry. Their patients, numbers and habits are all WhatsApp. Asking 6,000 patients to install Telegram
would likely lose many of them.

What the WhatsApp Business Platform (Cloud API) means in practice
([Meta pricing](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing)):

- Messages **from** patients are free. Staff can reply freely for 24 hours after each patient
  message (the "customer service window").
- Outside that window, the clinic can only start with an **approved template** ("Your doctor will
  contact you today", "Your prescription is ready"). Meta charges per delivered message by category
  and country.
- So: chat replies work like Telegram; first contact by the doctor, prescription links and
  reminders need templates.

Sketch: a WhatsApp channel in the notifications server beside the Telegram bot, the same thread in
the chart, sender signature, translation, media. Patient identity = their WhatsApp number, which
their form already collects. The [patient portal](../../patient-portal/README.md) could later sign in
with a WhatsApp code (an authentication template) instead of Telegram.

Side benefit for them: clinicians stop using personal WhatsApp numbers, and the conversation stays
with the case when a volunteer leaves.

### 2. Consultation queue (requests, not patients)

Already planned for exactly this ([consultation queue](../../consultation-queue/README.md)).
What their flow adds:

- **Returning patients** ("applied before, same or different number"): match on national ID and
  phone, and open a new request on the existing chart instead of a new patient.
- **Re-allocation** when a doctor doesn't reach out in time (the MSF pattern the plan cites).
- **Medicine vs MHPSS** as separate queues or specialties, with a family visible across both.
- A status for "doctor has contacted the patient", since that's the step that happens off-platform
  today.

### 3. Per-program intake questions

Their form needs fields Firstline doesn't have: national ID, WhatsApp number, area lists, internet
quality, structured symptom questions, weight/HbA1c/BP, affordability, pickup point, UNRWA
medicines, and a consent clause for sharing with partner NGOs. Options:

- **Smaller:** add a "telehealth" field set to the existing intake form, switched on per program.
- **Larger:** admin-defined extra questions per program, translated, stored as answers on the
  intake. More flexible, more work (translations, export, sync).

**Migration bridge:** they could keep the Google Form at first and post each response to Firstline
(Apps Script webhook → new patient + request), so patients see no change while staff move over.

### 4. Paying for and handing out medicines

Firstline's prescription assumes the patient takes a QR code to any pharmacy. Theirs: the
organisation pays a **partner pharmacy** (Altakaful) against receipts, at **fixed pickup points**.
The programs plan lists "partner pharmacies, stock, delivery, billing" as non-goals; this client
needs a thin slice of it:

- Partner pharmacies and pickup points as records; the prescription names the pickup point.
- **Who pays** on a prescription (organisation / patient), from the "can you afford it?" answer.
- Pharmacist records **cost and a receipt photo** when dispensing.
- A **reimbursement list** per pharmacy per quarter, exportable (pairs with programs' quarters).
- **Pharmacy status visible in the chart** (already on the roadmap).
- **Repeat prescriptions** for chronic patients (epilepsy, diabetes, arthritis in their stories),
  with a refill reminder before one runs out.

### 5. Families and mental health

- One form per family member today; Firstline links one Telegram account to one patient. A
  household (several patients, one WhatsApp number) is the norm here
  (`docs/features/multi-patient-one-telegram.md` covers the Telegram side).
- Therapy sessions repeat; notes may need tighter visibility than medical notes. Firstline has a
  `mental_health` specialty field (`apps/web/db/schema/specialties.ts`), nothing for restricted
  notes.

### 6. Volunteers around the world

Onboarding for three volunteer types, licence and specialty checks, languages, and time zones.
Organisation sign-in, invite links and the [availability plan](../../availability/README.md) cover
most of it; time zones per clinician matter more here than on a mission.

### 7. Numbers for donors

Their site shows counters for prescriptions, medicines bought, patients consulted and active
doctors, and campaigns report monthly medicine spend. That's [mission stats](../../mission-stats/README.md)
by quarter, plus spend once item 4 exists.

### 8. Getting off Notion

We don't know their Notion layout. Ask for a workspace export (CSV per database). Map it onto the
CSV import, keep old case history as a note or attachment per patient, and run both side by side
for a short period.

## Suggested order

1. Show them Firstline as it is with a program set up and their intake in Arabic, and ask the
   questions below. Cheap, and it decides everything else.
2. WhatsApp channel (replies + a few templates).
3. Consultation queue with returning-patient matching.
4. Telehealth intake fields, with the Google Form bridge during the move.
5. Partner pharmacy, pickup point, receipts and reimbursement export; repeat prescriptions.
6. Notion import, households, restricted MHPSS notes, donor stats.

## Questions for them

1. How is Notion set up: one database of cases? Which columns and statuses? Can they share an
   export?
2. How many triage volunteers, doctors and therapists are active in a week, and how many new
   requests come in per day?
3. Do doctors use their personal WhatsApp or a shared business number? Would they accept a
   WhatsApp Business number run by the organisation (and its per-message cost)?
4. Who would pay for and host the server (Firstline is self-hosted)?
5. Medicines: is it antibiotics only (as the form says) or chronic medicines too? Inside Gaza, how
   do medicines reach patients? Is Altakaful the only pharmacy partner?
6. What do they report to donors and how often (monthly, quarterly)?
7. Do therapists need their notes hidden from other clinicians?
8. Which other NGOs do they pass patients to (Gaza Online for eSIMs, others), and what do they send?
9. Any rules they follow on patient data (US HIPAA as a US nonprofit, Egyptian or Palestinian law)?
