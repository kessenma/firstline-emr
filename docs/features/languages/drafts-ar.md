# Arabic first draft: notes for the reviewer

Written by the Arabic drafting worker on 2026-12-23. Branch `lang-drafts-ar`.

**Every Arabic text in the review file is an unread machine draft (status `machine`). No native
speaker has read any of it.** Please treat nothing here as checked. Where I was unsure I say so
below; there will be mistakes I did not see.

## What was drafted

| Audience | Rows | Drafted | Left untranslated |
|---|---|---|---|
| patient | 240 | 240 | 0 |
| clinical | 2,610 | 2,609 | 1 (`r8302001ad5`, see "Needs a code change") |
| admin | 1,138 | 1,138 | 0 |
| it | 729 | 50 (the ones marked safety) | 679 (English on purpose, the plan's default) |
| all | 4,717 | 4,037 | 680 |

- Rows marked safety: 1,153, of which 1,152 are drafted.
- 184 Arabic texts that the patient tables already held were taken over first
  (`extract --take-table-texts`). 138 are kept as they were; 46 were changed (list at the end).
- Order of work: patient and safety rows, then the rest of clinical, then admin, one screen at a time.
- The tool refused no row. Each batch was first read by a small script that calls the tool's own
  row check, so problems were fixed before the import.

## How the drafts are written

- Modern Standard Arabic. Latin digits. Units, drug names, codes and product names stay in Latin letters.
- Staff screens: no command forms. Buttons and input hints are verbal nouns ("حفظ", "إدخال الاسم الأول").
  Instructions are "يُرجى" with a verbal noun, or a passive.
- Patient texts: masculine singular command ("افتح", "أرسل"), as the patient tables already do.
  Buttons in patient texts are verbal nouns too ("السماح", "إعادة المحاولة").
- Fixed patterns: "Are you sure you want to X?" is "هل تريد بالتأكيد X؟"; "Failed to X" and "Couldn't X"
  are "تعذّر X"; "X successfully" is "تم X بنجاح"; "Loading X..." is "جارٍ تحميل X...".
- A number before a noun ("{n} patients", "member(s)") is written as "label: {n}" or "(العدد: {n})",
  so the sentence is right for every number. It reads a little stiff.
- Words I chose where the glossary has no row:

| English | Draft |
|---|---|
| Discard | التخلّص من… (not "حذف", which is Delete) |
| Revoke / Revoked | إبطال / مُبطَل |
| Strike (an anesthesia entry) / Struck | شطب / مشطوب |
| Late entry | إدخال متأخر |
| Round (recovery) | جولة |
| Read back (a dose) | إعادة قراءتها للتأكيد |
| Limit (local anesthetic) | الحد الأقصى |
| Template | القالب |
| Controlled drug | دواء خاضع للرقابة |
| Route (of a drug) | طريقة الإعطاء |
| Token | الرمز المميز |
| Passkey / Authenticator app | مفتاح المرور / تطبيق المصادقة |
| Transcript | التفريغ النصي |
| Voice note | رسالة صوتية |
| Approval (of an account) / Pending approval | الاعتماد / بانتظار الاعتماد |
| Medical license | ترخيص مزاولة المهنة |
| Signups (list of people asking for an account) | طلبات إنشاء الحساب |
| Intake (patient registration through the bot) | تسجيل المرضى |
| Reinstate (a denied user) | إعادة الوصول |
| 24-hour look (at a chart) | اطّلاع لمدة 24 ساعة |
| Push notifications | الإشعارات الفورية (some early rows say only "الإشعارات") |
| Boilerplate (legal text) | النص النموذجي |
| Placeholder (in legal text) | العنصر النائب |
| Feedback | الملاحظات |
| Quiet hours | ساعات الهدوء |

## Rows I am least sure of

Most important first. Safety and patient rows come before staff rows.

| Id | English | Draft | Why |
|---|---|---|---|
| `rf33fd8e86e` | # Privacy notice for patients  This notice explains what {{org.name}}… | # إشعار الخصوصية للمرضى  يوضح هذا الإشعار ما يفعله فريق {{org.name}}… | Privacy notice. The table text lacked parts of the English (health problems, past operations, family history, the OpenEMR sentence); I added them. Patients agree to this text |
| `ra971ce27ad` | # Patient registration terms  By registering with {{org.name}}, you a… | # شروط تسجيل المريض  بتسجيلك لدى {{org.name}}، فإنك توافق على ما يلي:… | Registration terms: long legal text, patients agree to it |
| `r65edce1ccd` | Ask your doctor to send a new code. | اطلب من مقدّم الرعاية الصحية إرسال رمز جديد. | "your doctor" is now "مقدّم الرعاية الصحية" in 19 patient rows, as the glossary note asks. It is long and formal next to "طبيبك" |
| `r0badc43ae6` | Please contact your doctor to refill your prescription. | يرجى الاتصال بمقدّم الرعاية الصحية لتجديد وصفتك الطبية. | "refill" as "تجديد"; the table text said "إعادة ملء" |
| `r9e8a0624f4` | What is running | ما هو جارٍ الآن | Infusions and gases that are running. "جارٍ" may be too general |
| `r255b1e3258` | The surgeon calls the dose; type it, then read it back.{draft} | تُحدَّد الجرعة شفهيًا من الجرّاح/الجرّاحة؛ تُكتب ثم تُعاد قراءتها للت… | "The surgeon calls the dose": drafted as a passive with the pair form |
| `r76bf27791b` | Next: read it back | التالي: إعادة قراءتها للتأكيد | "Read it back": long for a button |
| `rfc9ffd742d` | Phones that have not been updated keep working. With a choice other t… | الهواتف التي لم تُحدَّث تواصل العمل. عند اختيار غير الخيار الأول، تبق… | A long rule about what old phones send as cleared; please read against the English |
| `r310c4f10e4` | How is the case staffed? | كيف يتوزّع الطاقم في هذه الحالة؟ | Asks who does what in the case |
| `r22faabad62` | Round | جولة | A recovery check done every few minutes |
| `rc27c9b2cd5` | Strike | شطب | To strike an entry in the anesthesia record (kept visible, marked wrong) |
| `r5d1690eaa3` | Marks | العلامات | Side label of the vitals grid |
| `r177c2b338b` | Offered | معروض | Column header: a drug that is offered in the list |
| `r56cb0b729f` | Reaction | رد الفعل | Allergy reaction: "رد الفعل" or "التفاعل"? |
| `rf0ddb2b62e` | Drug Use | تعاطي المخدرات | Social history. Not the glossary's Drug ("الدواء") |
| `rf9467605f7` | Ordering Physician | واصف الدواء | The glossary note maps this to Prescriber |
| `rac32ab5ac8` | Discard | التخلّص منها | Button that throws unsent photos away |
| `r304be58e62` | No Preference | بدون تفضيل | The table text said "كلا" (No) |
| `r12218f0edf` | Pre-Op / Not Cleared | قبل العملية / غير مُجاز للجراحة | A patient status in the dashboard |
| `r96f3900287` | Could not start the 24-hour look | تعذّر بدء اطّلاع لمدة 24 ساعة | A named feature: a time-limited look at a chart outside one's care team |
| `r386ac43b43` | Baseline Ambulatory Status | حالة المشي الأساسية | "Baseline Ambulatory Status" and "Baseline Ambulation" are drafted in two ways (`r53c36a3a92`) |
| `r413e870322` | Failed to yield lead | تعذّر التنازل عن القيادة | To give the lead role to someone else |
| `r5169146200` | Subjective: | المعطيات الذاتية: | SOAP note parts: "المعطيات الذاتية / الموضوعية" |
| `r6c0c8b6f01` | Apr | أبريل | Month names are the ones used in Egypt and the Gulf (يناير … ديسمبر). The Levant and Iraq say كانون الثاني, شباط …. One set must be chosen |
| `rdd60cab257` | Switch to polling mode | التحويل إلى وضع الاستعلام الدوري | Technical: how the chat asks for new messages |
| `r8aeeffef5c` | Reinstate | إعادة الوصول | No short Arabic verb found for "reinstate" |
| `r70c52983b1` | Set Intake | تعيين للتسجيل | Button: make this mission the one new patients are tagged to |
| `r13451665a1` | Coolify runs this server. Change a setting under Environment Variable… | Coolify يشغّل هذا الخادم. يُغيَّر الإعداد ضمن Environment Variables ث… | "Environment Variables" and "Redeploy" are left in English: they are the labels in Coolify's own screen |

## Glossary terms I would change (kept as the glossary has them)

| Term | Glossary word | Why |
|---|---|---|
| Clinician | مقدّم الرعاية الصحية | Three words. Long on labels and buttons, and stiff for "your doctor" in patient texts |
| Handover | التسليم والاستلام | Long inside phrases ("Handover to recovery"). "تسليم المريض" reads better there |
| Surgeon | جرّاح/جرّاحة | The pair form is hard to use inside a sentence |
| QR Code | رمز الاستجابة السريعة | Three words on small buttons. Many apps write "رمز QR" |
| Open (visit status) | جارية | Fine as a status. The English word is mostly the verb "open", so the check flags 70 rows that are right |

The tool's `check` lists 388 rows where a glossary term is in the English and its word is not in the
Arabic. I read them batch by batch while drafting. At the end a script set aside the rows whose
Arabic holds the expected root ("فتح" for Open, "رسل" for Sent, and so on) and I read the 132 left.
I found no row that needs the glossary word and lacks it; a reviewer may see it differently. Most
are one English word with a second meaning, or the glossary word in another form:

| Term | Rows | What it is |
|---|---|---|
| Open | 70 | the verb "open" (فتح), not the visit status |
| Patient | 36 | plural or possessive form (المرضى, مريضك) |
| Sent / Send | 48 | verb forms (يُرسَل, أُرسل, سنرسل) |
| Back | 22 | "log back in", "bring back", not the Back button |
| History | 19 | edit history and call history (سجل), not medical history |
| Sign / Signed | 23 | sign-in, not a signature |
| Medication / Drug / Medicine | 20 | plural form (الأدوية) or "Drug Use" |
| Approved / Pending / Denied | 23 | verb forms, or account approval (اعتماد) |
| Local | 11 | "local anesthetic" is "مخدر موضعي", as the glossary's own longer term has it |
| Doctor | 10 | translated as Clinician, as the glossary note asks |
| Ready / Leave / Done / Call / Lead / Cleared and others | 106 | the everyday meaning of the word |

## Needs a code change

These cannot be made right in the review file alone.

| Id | English | Draft | What is needed |
|---|---|---|---|
| `r8302001ad5` | s | (empty) | The plural "s", glued after "{n} prescription". Left empty on purpose. It needs one text with a plural |
| `r6a7a5bd24f` | medication | دواء | First half of the same text (`r9a4e8be350` is the other noun) |
| `ra789ce1eb2` | Separate several items with ; (each becomes one row). Write "No aller… | يُرجى الفصل بين العناصر المتعددة بعلامة ; (كل عنصر يصبح صفًا واحدًا).… | Tells staff to write "No allergies". The upload only knows the English words, so the Arabic keeps them in English. An Arabic phrase typed there would be saved as an allergy |
| `r1eae11c4bb` | DELETE ALL DATA | DELETE ALL DATA | The code compares what is typed with this English phrase, so it stays English |
| `r46093b4784` | Add {noun} | إضافة {noun} | {noun} is an English word from the shared chart lists (problem, surgery, allergy…), shown inside Arabic |
| `r3065f1b807` | Remove this {noun}? | إزالة {noun}؟ | The same {noun}; Arabic "this" changes with the noun's gender, so the draft drops it |
| `r7aa1c59752` | "{text}" will be marked as entered in error and leave the chart. Use… | سيُوسَم "{text}" بأنه أُدخل بالخطأ ويُزال من السجل الطبي. يُستخدم هذا… | {markInactive} is the English button text |
| `rea09cfbd54` | View Clinician & Triage | عرض (لمقدّمي الرعاية الصحية والفرز) | One phrase split over two rows ("View Clinician & Triage" + "Terms of Service"); the Arabic word order is the other way round |
| `rb74d1bf980` | your reason is sent word for word | يُرسَل سببك كما كتبته حرفيًا | The bold end of a sentence whose start is another text |
| `r255b1e3258` | The surgeon calls the dose; type it, then read it back.{draft} | تُحدَّد الجرعة شفهيًا من الجرّاح/الجرّاحة؛ تُكتب ثم تُعاد قراءتها للت… | {draft} is glued to the end of the sentence |
| `rfc055277cd` | A round every {RECOVERY_ROUND_INTERVAL_MIN} minutes. {DRAFT_LABEL}. | جولة كل {RECOVERY_ROUND_INTERVAL_MIN} دقيقة. {DRAFT_LABEL}. | {DRAFT_LABEL}, {CHECK_NOT_ADVICE} and {NO_SEPARATE_WATCHER} (`rb1b89305f2`, `r8bd95b8387`, `r40345e2c3c`) are English sentences from the shared package |
| `r14e1959a6f` | Their details, {SEND_CONTENTS} go to {serverName}. Firstline never de… | تُرسَل بياناتهم، و{SEND_CONTENTS}، إلى {serverName}. لا يحذف Firstlin… | {SEND_CONTENTS} is an English part of a sentence |
| `r0806b0c9cb` | admin | مسؤول | "{n} admin" / "{n} admins" built from two rows (`r87fae0060d`). Arabic needs six forms |
| `r94ec04cc7f` | item | عنصر | "{n} item" / "{n} items" built from two rows (`r8f38d8fb21`) |
| `raef929b79e` | No {filterStatus} requests at this time. | لا توجد طلبات بالحالة {filterStatus} في الوقت الحالي. | {filterStatus} is the English status word (pending, approved, denied) |
| `r504bc4890e` | Failed to {action} request. | تعذّر تنفيذ الإجراء ({action}) على الطلب. | {action} is the English verb (approve, deny) |
| `r41ff442182` | Approving | اعتماد | The bold first word of a sentence whose rest is not in the file (`r1a23859187` is the same) |
| `rebfc14ea42` | {neither} by neither | {neither} بلا أي منهما | The end of a sentence built from five pieces; the other pieces are not in the file |
| `r3fb6a5f324` | Duration: ~{timeElapsed}s | المدة: نحو {timeElapsed} ث | "s" for seconds is glued to the number; drafted with "ث" |

Counts written as "label: {n}" to avoid a plural (a plural with six forms would read better):
`r2fc9a6b7bc`, `rfa91e17d5e`, `rab43b0c039`, `r2c3fe768e1`, `r3221e2ae34`, `r5c86001b09`, `rd414e44178`, `r4ad2bce8d4`, `r934b12b091`, `r53085ea3ed`, `rcc43eb17bb`, `r11536600c7`, `r09c93d99d4`, `r60572a5cf3`, `raa437ef0dd`, `rd6ebd46d23`, `ra8973d4d42`, `r7027609f4a`, `rbd3b950444`, `r61b3144a90`, `rb4a2113f40`, `rfe4748f96c`.

## May not fit

Short English on a button, tab, header or label where the Arabic is much longer.

| Id | English | Draft |
|---|---|---|
| `rbb456b8798` | Team | فريق الرعاية |
| `ra180718f33` | Yield Lead | التنازل عن القيادة |
| `ra1ed53d345` | Join Team | الانضمام إلى فريق الرعاية |
| `r10d9eda813` | Clinician | مقدّم الرعاية الصحية |
| `r366645318a` | Doctor | مقدّم الرعاية الصحية |
| `rdd3ceda0fc` | Doctor Info | معلومات مقدّم الرعاية الصحية |
| `r5de77679c3` | No Clinicians | لا يوجد مقدّمو رعاية صحية |
| `r5bfff192cf` | Clinicians | مقدّمو الرعاية الصحية |
| `r16a89b102b` | Pharmacy QR Code | رمز الاستجابة السريعة للصيدلية |
| `r8872e0b801` | Prescription QR Code | رمز الاستجابة السريعة للوصفة الطبية |
| `r941b7a05fb` | QR Code | رمز الاستجابة السريعة |
| `r6a4cba83ef` | Expand QR Code | توسيع رمز الاستجابة السريعة |
| `r9578c77ef3` | Hide QR code | إخفاء رمز الاستجابة السريعة |
| `ra12f2d3ef1` | Show QR code | إظهار رمز الاستجابة السريعة |
| `r10c26277b2` | Download QR code | تنزيل رمز الاستجابة السريعة |
| `r46d22d6ee5` | TOTP QR Code | رمز الاستجابة السريعة لـ TOTP |
| `rb27d99b5f1` | Read it back | إعادة قراءتها للتأكيد |
| `r76bf27791b` | Next: read it back | التالي: إعادة قراءتها للتأكيد |
| `r372ef2b638` | Route | طريقة الإعطاء |
| `rb9c2f6410d` | Usual route | طريقة الإعطاء المعتادة |
| `re9c01f90d3` | Med Request | طلب أدوية غير متوفرة |
| `r87182ba2b3` | Cancel Rx | إلغاء الوصفة الطبية |
| `r42133c7ece` | Export Rx | تصدير الوصفة الطبية |
| `r71cf440361` | Pharmacist RX View | عرض الوصفة الطبية للصيدلي/الصيدلانية |
| `rb0eb396ac0` | RX Status | حالة الوصفة الطبية |
| `r7ef03d32de` | Use Passkey Instead | استخدام مفتاح المرور بدلًا من ذلك |
| `rf1129be325` | Enable Passkey Login | تفعيل تسجيل الدخول بمفتاح المرور |
| `ra36f792004` | Go to Login | الانتقال إلى تسجيل الدخول |
| `r45760bb374` | Return Home | العودة إلى الصفحة الرئيسية |
| `r12f0fe3ade` | Send Email | إرسال البريد الإلكتروني |
| `r05ffef6a91` | CC: {chiefComplaint} | الشكوى الرئيسية: {chiefComplaint} |
| `r35bca94dd0` | DOB | تاريخ الميلاد |
| `r4b58db57a1` | DoB: | تاريخ الميلاد: |
| `r82c62e3358` | Vitals | العلامات الحيوية |
| `r34250be7fd` | Objective | المعطيات الموضوعية |
| `rcfeac175ea` | Objective: | المعطيات الموضوعية: |
| `r3ac131c4ac` | Queued | في قائمة الانتظار |
| `rd2d1d8f6fa` | Flip | قلب الكاميرا |
| `r3073f91706` | Point | النقطة العشرية |
| `r6122215049` | Toggle menu | إظهار القائمة أو إخفاؤها |
| `r33992dc451` | Toggle Options | إظهار الخيارات أو إخفاؤها |
| `rf247e32c38` | Pending Signups | طلبات إنشاء الحساب قيد الانتظار |
| `r13b7f84c7e` | Offline Queue | قائمة انتظار العمل بدون اتصال |
| `rfea0671f1f` | No pending signups | لا توجد طلبات إنشاء حساب قيد الانتظار |
| `rebd3e6ade6` | Password Resets | عمليات إعادة تعيين كلمة المرور |
| `r4d692403d8` | Mark triage cleared | تسجيل علامة الفرز: مُجاز للجراحة |
| `rf6620efb3f` | Hands-Free | بدون استخدام اليدين |

## English texts that are unclear, misspelt or inconsistent

- Two things have many names: "RX Prescription", "Rx", "Prescription", "RX order", "Medication
  Prescription Referral" for one; "Med Request", "medication order", "Medical Order" for the other.
- "Log Out", "Logout", "Sign out"; "Login", "Log in", "Sign In".
- "Doctor" is still used for any clinician in about 30 texts ("Doctor Info", "Enter as a doctor").
- "Baseline Ambulatory", "Baseline Ambulatory Status", "Baseline Ambulation" for one field.
- "Failed to create thread" and "Failed to create chat thread"; "Thank you for your feedback!" and
  the same with a full stop.
- `r619ec718e7`: "You can preview each languages message" (missing apostrophe).
- `rebe4a076bf`: "Countries of Operation (BETA-- this data is not saved yet…)": a note to developers shown to admins.
- `r14e324e42e`: "{title} component will be implemented here.": a developer note.
- `r5b3aca687f`: the phone's admin overview lists "Clear Test Data - On the web admin".
- `r284fe488d8` says the system supports 8 languages and names them; German is not among them.
- The folder name `staistics` (web admin) is misspelt; it shows in the `where` column only.
- Request and Order are both "طلب" in Arabic: a profile update request, a medication request and a
  medication order cannot be told apart by the word alone.

## Rows kept in English on purpose

| Rows | Why |
|---|---|
| `r987daf9eeb`, `r81fd17f48f`, `r1d4814d76b`, `r30391d724f`, `r0f0445bbc5`, `r89e65241fa`, `r7b36ecd1a7`, `r40baf32180` | Voice commands: the phone listens for these English words |
| `r06604e081b`, `r98a15d76da`, `r205d1e37a0`, `rd077b68e7b`, `r75726b0cbc` | Column names of the upload file |
| `r1eae11c4bb`, `re4d87a5449`, `r2ba2aeb6bc`, `r0ac8ade358`, `r79f0b37415` | Typed phrase the code compares; a bot command; an example code; an example address |
| `rc0569b8cdf`, `r69676d0ce5`, `rb8fdd7deb0`, `r91af8c503d`, `r03889226f7`, `r1dae1ba01b`, `re5c455d0ae`, `rbe287a6fb8`, `r08f5553657`, `rd0488b5474`, `rf98a779343`, `r470ac47e7d`, `r85037633c7`, `r3c30f33e12` | Abbreviations and technical marks (TG, WiFi, AR, EN, SOAP, UUID, ICD10, version and time examples) |
| `r3b6e2dbdaa` | "in": I could not tell from the code what it joins; please check |

Four rows write a number as an Arabic dual or word instead of the digit ("حرفين", "ساعتين", "فردية"
for 1:1): `ra4995ab0b1`, `r9907fb8c21`, `r7fac3afc80`, `rd8c5016bd0`. The check reports them; they are meant.

## The second look at the patient and safety rows

After the 1,275 patient and safety rows were drafted, I read the Arabic alone (English hidden), wrote
down in English what each text says, and compared that with the real English: 1,220 different texts
in four parts. **9 rows changed.** (The brief asks for ten examples; there are only nine.)

| Id | Before | After | Why |
|---|---|---|---|
| `rc42ca2d034` | ما هي؟ | ماذا كانت؟ | The English is past tense ("What was it?", about a complication) |
| `rd53921e884` | يُفضَّل إبلاغ من يدوّن حاليًا أولًا إن أمكن… | يُرجى إبلاغ من يدوّن حاليًا أولًا إن أمكن… | "it is better to" was softer than "Tell them first if you can" |
| `r9e8a0624f4` | ما يجري إعطاؤه الآن | ما هو جارٍ الآن | "what is being given" is narrower than "What is running" |
| `r310c4f10e4` | ما طاقم هذه الحالة؟ | كيف يتوزّع الطاقم في هذه الحالة؟ | It asked "what is the staff"; the English asks how the case is staffed |
| `rac32ab5ac8` | تجاهل | التخلّص منها | It read back as "Ignore"; the button throws the unsent photos away |
| `raf230fbc96` | …الدواء الموقوف لا يُعرض… | …الدواء الذي يُعطَّل في القائمة لا يُعرض… | "the stopped medicine" reads as a medicine the patient stopped; the English means a drug switched off in the list |
| `r888436bc93` | …القالب الموقوف لا يُعرض… | …القالب الذي يُعطَّل لا يُعرض… | The same word, the same fix |
| `r0604c80feb` | …يحتاج الصف إلى الدواء مع mg لكل kg، أو حد أقصى بوحدة mg، أو كليهما | …يحتاج الصف إلى اسم الدواء، ومعه mg لكل kg أو حد أقصى بوحدة mg أو كلاهما | It could be read as "the drug with mg per kg" or "a maximum"; the drug is always needed |
| `re0a29d5fbf` | …بوت Telegram الخاص بنا ({org}) | …بوت Telegram الخاص بـ {org} | The table text said "our bot (org)"; the English says the organization's bot |

Looked at and left as they were: Off / On as "مُعطَّل / مُفعَّل"; "Powered by" as "مدعوم من" (table text);
the cancel-prescription dialogs, whose buttons are "Keep it" and "Cancel prescription", so "إلغاء"
does not clash with a dialog's own Cancel button.

The second look found no lost negation and no swapped "before" and "after". That does not prove
there is none: the same reader wrote and re-read the texts.

## The Arabic texts taken from the patient tables

46 of the 184 were changed. Why, by kind:

| Kind | Rows | Example (before, after) |
|---|---|---|
| "طبيب" where the English means any clinician (glossary note on Clinician and Doctor) | 19 | "أنهى طبيبك المكالمة", "أنهى مقدّم الرعاية الصحية المكالمة" |
| A product name was written in Arabic letters (Telegram, SMS) | 9 | "افتح تيليجرام", "افتح Telegram" |
| The text did not say what the English says | 4 | Date of Birth "العمر", "تاريخ الميلاد"; No Preference "كلا", "بدون تفضيل"; Last Name "العائلة اسم", "اسم العائلة"; Submitting... "تقديم", "جارٍ الإرسال..." |
| A verb form on a button, now a verbal noun | 4 | Submit "يُقدِّم", "إرسال"; Allow "أسمح", "السماح" |
| "remove" was written as "delete" (the glossary keeps the two apart) | 2 | "يمكنك حذف أي صورة", "يمكنك إزالة أي صورة" |
| Parts of the English were missing | 2 | the privacy notice; "Welcome!" in the registration message |
| Spelling and small forms | 6 | "جاري التحميل", "جارٍ التحميل"; Name "اسم", "الاسم"; "الدكتور", "د." |

SMS: the glossary says never translate it and notes that the table spells it out. The draft writes
"SMS (الرسائل النصية القصيرة)" in the registration terms so a patient can still read it.

The 138 kept texts were read in the second look like the others. Some of them use "يرجى" without
the vowel mark and "مرحباً" with the older tanwin spelling, while my drafts write "يُرجى" and "مرحبًا".
I left them: they are what patients see today.

The check still reports five English texts that have two Arabic texts in the tables (City, Close,
Country, Date of Birth, Name). The review file now has one draft for each.

## For the reviewer

- Start with `firstline-ar-patient-safety.csv` (1,275 rows), then the rows in "least sure" above.
- The review file's README says how to mark a row `reviewed` or `question`.
- A wrong glossary word is repeated in many rows: please fix it in the glossary first.
