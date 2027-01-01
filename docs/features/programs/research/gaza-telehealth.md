# A telehealth NGO working in Gaza: what they do, and what Firstline would need

Status: research only, nothing built. Written 30 Dec 2026 from `main` at d9610b28. Read with the
[programs plan](../README.md) and the [consultation queue plan](../../consultation-queue/README.md),
which were written with this kind of client in mind. The organisation isn't named here: this page
keeps what a resource-constrained telehealth service working in Gaza needs from Firstline.

## Who they are

- Free telehealth (medical and mental health) and medicines for people in Gaza and Gazans in Egypt.
  A small nonprofit that runs on donations.
- Scale: thousands of medical and mental-health consultations and patients so far, and medicine
  bought for thousands of them.
- Medicine is their biggest cost and it keeps rising: tens of thousands of dollars a month.
- Volunteers are worldwide and Arabic-speaking, in three tracks: clinician/therapist, healthcare
  operations, other skills.
- Two departments work together on one family: **Medicine** and **MHPSS** (a child to a
  psychotherapist, a parent to a rheumatologist).
- They already budget for software that matches more patients to more of their volunteer
  clinicians. That is the opening.

## How a patient moves through today

1. **An online form** (Arabic), one form per family member.
2. **A volunteer triages** and assigns a doctor or specialist (the triage team is reached on
   WhatsApp).
3. **The specialist is notified and contacts the patient on WhatsApp**; follow-up is on WhatsApp.
   Video calls happen for some cases.
4. **A pharmacist contacts the patient** for guidance and pickup. The organisation pays for
   medicines by **reimbursing a partner pharmacy against receipts**. The pickup points are in Egypt.

Beyond medicines, they also try to cover labs, imaging, procedures, dental care, hearing aids,
glasses, cancer therapy, palliative care and hospital debt.

Cases are tracked in Notion, not in a medical record.

## Their intake form, field by field

Sections branch on where the patient lives.

| Section | Fields | Firstline intake today |
| --- | --- | --- |
| General | Full name; **applied before?** (no / same number / different number); sex; date of birth; **national ID number**; **WhatsApp country code** (+970, +972, +20) and number; country (Palestine / Egypt) | Name, sex, DOB yes. No returning-patient question, no national ID, no phone/WhatsApp |
| Inside Gaza | Area, from a list of ~20; **good internet?** | No location list, no connectivity flag |
| eSIM request | Which mobile networks work where the patient is; a partner supplies eSIMs to keep patients reachable | No partner referrals |
| Egypt | Governorate | — |
| Medical | Complaint in detail; onset date; duration; happened before (how often); severity; constant or comes and goes; what eases it; what worsens it; chronic diseases; current medicines; **weight (kg)**; **last HbA1c**; **last blood pressure** | Complaint, medicines, allergies yes. No structured symptom questions, no weight/HbA1c/BP |
| Hidden section | Which chronic medicines the patient gets from government or UN clinics; **can you afford your medicine?**; **nearest pickup point** | None of these |
| Consent | Data is shared with the organisation and licensed clinicians, **and may be passed to other NGOs** that can help or supply medicine | Registration terms exist; no NGO-sharing clause |

Two things to ask about: the form suggests only antibiotics are dispensed, while their appeals talk
about chronic medicines; and the pickup points suggest the pharmacy flow is mainly for Gazans in
Egypt.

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
entry. Their patients, numbers and habits are all WhatsApp. Asking thousands of patients to install
Telegram would likely lose many of them.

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
quality, structured symptom questions, weight/HbA1c/BP, affordability, pickup point, medicines from
other clinics, and a consent clause for sharing with partner NGOs. Options:

- **Smaller:** add a "telehealth" field set to the existing intake form, switched on per program.
- **Larger:** admin-defined extra questions per program, translated, stored as answers on the
  intake. More flexible, more work (translations, export, sync).

**Migration bridge:** they could keep their online form at first and post each response to
Firstline (a webhook → new patient + request), so patients see no change while staff move over.

### 4. Paying for and handing out medicines

Firstline's prescription assumes the patient takes a QR code to any pharmacy. Theirs: the
organisation pays a **partner pharmacy** against receipts, at **fixed pickup points**. The programs
plan lists "partner pharmacies, stock, delivery, billing" as non-goals; this client needs a thin
slice of it:

- Partner pharmacies and pickup points as records; the prescription names the pickup point.
- **Who pays** on a prescription (organisation / patient), from the "can you afford it?" answer.
- Pharmacist records **cost and a receipt photo** when dispensing.
- A **reimbursement list** per pharmacy per quarter, exportable (pairs with programs' quarters).
- **Pharmacy status visible in the chart** (already on the roadmap).
- **Repeat prescriptions** for chronic patients (epilepsy, diabetes, arthritis), with a refill
  reminder before one runs out.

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

Donors see counts of prescriptions, medicines bought, patients consulted and active doctors, and
monthly medicine spend. That's [mission stats](../../mission-stats/README.md) by quarter, plus
spend once item 4 exists.

### 8. Getting off Notion

We don't know their Notion layout. Ask for a workspace export (CSV per database). Map it onto the
CSV import, keep old case history as a note or attachment per patient, and run both side by side
for a short period.

## Suggested order

1. Show them Firstline as it is with a program set up and their intake in Arabic, and ask the
   questions below. Cheap, and it decides everything else.
2. WhatsApp channel (replies + a few templates).
3. Consultation queue with returning-patient matching.
4. Telehealth intake fields, with the online-form bridge during the move.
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
5. Medicines: is it antibiotics only or chronic medicines too? Inside Gaza, how do medicines reach
   patients? Is there more than one pharmacy partner?
6. What do they report to donors and how often (monthly, quarterly)?
7. Do therapists need their notes hidden from other clinicians?
8. Which other NGOs do they pass patients to (eSIMs, medicines, others), and what do they send?
9. Any rules they follow on patient data (US HIPAA for a US nonprofit, Egyptian or Palestinian law)?
