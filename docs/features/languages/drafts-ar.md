# Arabic first draft: notes for the reviewer

Written by the Arabic drafting worker on 2026-12-23. Branch `lang-drafts-ar`.

**Every Arabic text in the review file is an unread machine draft (status `machine`). No native
speaker has read any of it.** Please treat nothing here as checked. Where I was unsure I say so
below; there will be mistakes I did not see.

**Read first:** the file `firstline-ar-patient-safety.csv` (the patient and safety rows), then the
list "Rows I am least sure of" below.

## What was drafted

| Audience | Rows | Filled | Left untranslated |
|---|---|---|---|
| patient | 240 | 240 (180 hold a patient table's own Arabic, 60 a draft) | 0 |
| clinical | 2,612 | 2,611 | 1 (`r8302001ad5`, see "Needs a code change") |
| admin | 1,138 | 1,138 | 0 |
| it | 729 | 50 (the ones marked safety) | 679 (English on purpose, the plan's default) |
| all | 4,719 | 4,039 | 680 |

- Rows marked safety: 1,153, of which 1,152 are filled.
- Order of work: patient and safety rows, then the rest of clinical, then admin, one screen at a time.
- The tool refused no row. Each batch was first read by a small script that calls the tool's own
  row check, so problems were fixed before the import.

## Rows that come from a patient table

The app shows patients the Arabic of the patient tables, not the review file's. So these rows hold
the tables' own text, word for word, and a reviewer reads what patients read today.

| | Rows |
|---|---|
| Rows whose text comes from a patient table (`where` starts with "Patient texts") | 185 |
| ... that hold exactly an Arabic text of a table | 170 |
| ... of these, put back after I had changed them | 40 |
| ... with no Arabic in any table; they hold my draft | 15 |

- Checked by script with the tool's own table reader (`tables.cjs`), after the merge of
  `feat/languages` too: every one of the 170 equals a table text for its English.
- 10 of the tables' texts break a rule the tool has for new translations (Telegram or SMS in Arabic
  letters; the privacy notice without the word OpenEMR). The tool takes a text the tables use and
  reports it; it refused none. They are in the file as the tables have them.
- Two English texts have two Arabic texts in the tables and the review file holds the less used one,
  because the other is wrong or bare: Date of Birth ("تاريخ الميلاد", not "العمر") and Name ("الاسم").
- 14 more rows have a table text but belong first to a staff or web page. 10 equal the table. 4 hold
  my draft, because the review file serves those pages; they are marked in the lists below.

## Patient table texts I would change

46 texts that patients read today, and what I would write instead. Nothing here is applied: the
tables are not mine to change, and the review file holds the tables' text (except the 6 rows noted).
Most serious first.

**These change what the patient is told (3)**

**These three change the meaning.** They are live today.

| Id | English | Patients read today | Suggestion | Why |
|---|---|---|---|---|
| `rf33fd8e86e` | # Privacy notice for patients  This notice explains what {{org.name}} does with your info… | - معلوماتك الصحية: أعراضك وأدويتك وحساسيتك وملاحظات فريق الرعاية… // …كما هو موضح في شروط التسجيل. نحن لا نبيع معلوماتك. | - معلوماتك الصحية: أعراضك ومشكلاتك الصحية وعملياتك الجراحية السابقة والتاريخ الصحي لعائلتك وأدويتك وحساسيتك… // …كما هو موضح في شروط التسجيل. وقد ينسخ فريق {{org.name}} معلوماتك أيضًا إلى نظام سجلات طبية آخر يديره فريق {{org.name}}، مثل OpenEMR. نحن لا نبيع معلوماتك. | The Arabic privacy notice says less than the English. Missing from the list of what is collected: health problems, past operations, family health history. Missing whole: the sentence that the organization may copy the information into another records system it runs, such as OpenEMR. Patients agree to this text |
| `r1ac2e71284` | Date of Birth | العمر (intake form) / تاريخ الميلاد (prescription page) | تاريخ الميلاد in both | The intake form labels the date of birth field "العمر" (Age). A patient may type an age. The prescription page says "تاريخ الميلاد". The review file holds "تاريخ الميلاد", the tables' other text |
| `r304be58e62` | No Preference | كلا | بدون تفضيل | The third choice under "Clinician Gender Preference" reads "No" (كلا), after "Female" and "Male". The English is "No Preference" |

**These say a little less, or a little else, than the English (5)**

The patient is not misled, but the text and the English differ.

| Id | English | Patients read today | Suggestion | Why |
|---|---|---|---|---|
| `r73267728e5` | {name} would like to save photos from your camera during this call and add them to your m… | …يمكنك حذف أي صورة لاحقًا. | …يمكنك إزالة أي صورة لاحقًا. | "remove any photo" is written as "delete" (حذف). The glossary keeps Remove and Delete apart |
| `r1fd23f1ffd` | 📢 *Patient Data Deleted: {name}* ❌ Your data has been fully removed from our system. | …❌ تم حذف جميع بياناتك بالكامل من نظامنا. | …❌ تمت إزالة بياناتك بالكامل من نظامنا. | "fully removed" is written as "all your data was fully deleted"; "all" is not in the English |
| `rea616494cf` | Welcome! Please complete your registration. | يرجى إكمال التسجيل الخاص بك. | مرحبًا! يرجى إكمال التسجيل الخاص بك. | "Welcome!" is missing |
| `ra971ce27ad` | # Patient registration terms  By registering with {{org.name}}, you agree that:  - Your i… | - يمكن لموظفي {{org.name}} التواصل معك عبر الرسائل النصية القصيرة أو تطبيقات المراسلة مثل تيليجرام… | - يمكن لـ {{org.name}} وطاقمها التواصل معك عبر SMS (الرسائل النصية القصيرة) أو تطبيقات المراسلة مثل Telegram… | Registration terms. The English says the organization and its staff may contact the patient; the Arabic says only its staff. SMS and Telegram are written in Arabic letters. The suggestion keeps the Arabic words for SMS next to the name |
| `re0a29d5fbf` | Click the button below to chat with the {org} Telegram chatbot | اضغط على الزر أدناه للدردشة مع بوت تليجرام الخاص بنا ({org}) | اضغط على الزر أدناه للدردشة مع بوت Telegram الخاص بـ {org} | The Arabic says "our Telegram bot ({org})"; the English says the organization's bot. Telegram in Arabic letters |

**Wrong form; the meaning is still clear (4)**

| Id | English | Patients read today | Suggestion | Why |
|---|---|---|---|---|
| `rd35c7fe1e6` | Last Name | العائلة اسم | اسم العائلة | The two words are in the wrong order |
| `r3a6ee41c08` | Submit | يُقدِّم | إرسال | A button that reads "he submits" |
| `ra1a4337c00` | Submitting... | تقديم | جارٍ الإرسال... | Reads "submission"; it does not say that something is in progress. The review file holds the suggestion: the row also serves a web page |
| `r4d5075a70d` | Allow | أسمح | السماح | A button that reads "I allow" |

**"Doctor" where the English means any clinician (19)**

A choice of word, not a mistake. "طبيبك" is what patients expect; the person may be a nurse or a midwife, and the glossary asks for the wider word. One decision settles all 19.

| Id | English | Patients read today | Suggestion | Why |
|---|---|---|---|---|
| `r0badc43ae6` | Please contact your doctor to refill your prescription. | يرجى الاتصال بطبيبك لإعادة ملء الوصفة الطبية. | يرجى الاتصال بمقدّم الرعاية الصحية لتجديد وصفتك الطبية. | Also "refill" as "إعادة ملء" (to fill again); "تجديد" is the usual word |
| `r65edce1ccd` | Ask your doctor to send a new code. | اطلب من طبيبك إرسال رمز جديد. | اطلب من مقدّم الرعاية الصحية إرسال رمز جديد. |  |
| `r1c15d88c88` | If you still need this medication, please contact your doctor. | إذا كنت لا تزال بحاجة إلى هذا الدواء، يرجى الاتصال بطبيبك. | إذا كنت لا تزال بحاجة إلى هذا الدواء، يرجى الاتصال بمقدّم الرعاية الصحية. |  |
| `rd7b84b0242` | If you still need this medication, please contact your clinician. | إذا كنت لا تزال بحاجة إلى هذا الدواء، يرجى الاتصال بطبيبك. | إذا كنت لا تزال بحاجة إلى هذا الدواء، يرجى الاتصال بمقدّم الرعاية الصحية. |  |
| `r6518693427` | Your clinician has cancelled your prescription. Please do not take it to a pharmacy. | قام طبيبك بإلغاء وصفتك الطبية. يرجى عدم أخذها إلى الصيدلية. | قام مقدّم الرعاية الصحية بإلغاء وصفتك الطبية. يرجى عدم أخذها إلى الصيدلية. |  |
| `r82c19797eb` | Your doctor sent a 6-digit code in your chat, just after this link. | أرسل طبيبك رمزًا من 6 أرقام في محادثتك، بعد هذا الرابط مباشرة. | أرسل مقدّم الرعاية الصحية رمزًا من 6 أرقام في محادثتك، بعد هذا الرابط مباشرة. |  |
| `r5a1bd1f30c` | Invalid or expired code. Please ask your clinician for a new one. | رمز غير صالح أو منتهي الصلاحية. يرجى طلب رمز جديد من طبيبك. | رمز غير صالح أو منتهي الصلاحية. يرجى طلب رمز جديد من مقدّم الرعاية الصحية. |  |
| `r40a3757d29` | Your clinician is ready for a video call. Tap the link below to join: | طبيبك جاهز لمكالمة فيديو. اضغط على الرابط أدناه للانضمام: | مقدّم الرعاية الصحية جاهز لمكالمة فيديو. اضغط على الرابط أدناه للانضمام: |  |
| `r0cf42ae760` | Your doctor's phone can write down what is said, so it can be added to your medical recor… | يمكن لهاتف طبيبك تدوين ما يُقال… | يمكن لهاتف مقدّم الرعاية الصحية تدوين ما يُقال… |  |
| `r396d797934` | May your clinician save photos? | هل تسمح لطبيبك بحفظ الصور؟ | هل تسمح لمقدّم الرعاية الصحية بحفظ الصور؟ |  |
| `ra76f180d9f` | Notes are being written on the clinician's phone | تتم كتابة الملاحظات على هاتف الطبيب | تتم كتابة الملاحظات على هاتف مقدّم الرعاية الصحية |  |
| `ra65e661c6e` | Waiting for your clinician to join… | في انتظار انضمام طبيبك… | في انتظار انضمام مقدّم الرعاية الصحية… |  |
| `ra345824135` | Your clinician has ended the call | أنهى طبيبك المكالمة | أنهى مقدّم الرعاية الصحية المكالمة |  |
| `r9618b58315` | Your clinician has left the call. Waiting for them to return… | غادر طبيبك المكالمة. في انتظار عودته… | غادر مقدّم الرعاية الصحية المكالمة. في انتظار عودته… |  |
| `r30982d1402` | Your clinician saved a photo from this call. | حفظ طبيبك صورة من هذه المكالمة. | حفظ مقدّم الرعاية الصحية صورة من هذه المكالمة. |  |
| `r9a09991921` | Clinician Gender Preference | تفضيل جنس الطبيب | تفضيل جنس مقدّم الرعاية الصحية | The glossary has this label as a term of its own |
| `r1c9a5e183f` | Doctor Information | معلومات الطبيب | معلومات مقدّم الرعاية الصحية |  |
| `rf53499c337` | Patient and Doctor Information | معلومات المريض والطبيب | معلومات المريض ومقدّم الرعاية الصحية |  |
| `r59ac916342` | Doctor Specialty | تخصص الطبيب | تخصص مقدّم الرعاية الصحية | The review file holds the suggestion: the row also serves the pharmacy page |

**A product name in Arabic letters (7, and 2 more above)**

The glossary says Telegram is never translated. The tables spell it two ways (تيليجرام, تليجرام).

| Id | English | Patients read today | Suggestion | Why |
|---|---|---|---|---|
| `r19843a76a7` | Open Telegram | افتح تيليجرام | افتح Telegram |  |
| `rd4c9f77ba2` | To connect your Telegram to your medical record: 1. Open Telegram 2. Search for @{botUser… | لربط حساب تيليجرام بسجلك الطبي: 1. افتح تيليجرام 2. ابحث عن @{botUsername} 3. أرسل هذا الرمز: {code} | لربط حسابك في Telegram بسجلك الطبي: 1. افتح Telegram 2. ابحث عن @{botUsername} 3. أرسل هذا الرمز: {code} |  |
| `r6af7d117af` | To connect your Telegram to your medical record: 1. Open Telegram 2. Search for @{bot} 3.… | لربط حساب تيليجرام بسجلك الطبي: 1. افتح تيليجرام 2. ابحث عن @{bot} 3. أرسل هذا الرمز: {code} | لربط حسابك في Telegram بسجلك الطبي: 1. افتح Telegram 2. ابحث عن @{bot} 3. أرسل هذا الرمز: {code} |  |
| `rb11687bcbf` | Your Telegram is now linked to your medical record. Welcome, {name}! | تم ربط حساب تيليجرام الخاص بك بسجلك الطبي بنجاح. مرحباً، {name}! | تم ربط حسابك في Telegram بسجلك الطبي بنجاح. مرحباً، {name}! |  |
| `rdf23c37590` | Chat with Our Team on Telegram | تواصل مع فريقنا على تليجرام | تواصل مع فريقنا على Telegram |  |
| `r148d369913` | Connect with our team on Telegram. This ensures flexible, quick, and easy communication. | تواصل مع فريقنا على تليجرام لضمان تواصل مرن وسريع وسهل. | تواصل مع فريقنا على Telegram لضمان تواصل مرن وسريع وسهل. |  |
| `r97d7365df0` | Once you click the button, you'll be redirected to our Telegram chat. Send us a text to s… | عند الضغط على الزر، سيتم توجيهك إلى دردشة تليجرام. أرسل رسالة نصية للبدء وستتلقى رابطًا لنموذج تسجيل المرضى. | عند الضغط على الزر، سيتم توجيهك إلى دردشة Telegram. أرسل رسالة نصية للبدء وستتلقى رابطًا لنموذج تسجيل المرضى. |  |

**Spelling and style (8)**

| Id | English | Patients read today | Suggestion | Why |
|---|---|---|---|---|
| `r30680c4c2c` | Name | اسم / الاسم | الاسم in both | The tables hold two texts; the review file holds "الاسم" |
| `r60bf39db11` | Hello, this is Dr. {dr}. | مرحباً، أنا الدكتور {dr}. | مرحباً، أنا د. {dr}. | The glossary writes the title short |
| `rce34821f32` | Loading... | جاري التحميل... | جارٍ التحميل... | Spelling |
| `rbfc3a1a81d` | Loading patient data... | تحميل بيانات المريض... | جارٍ تحميل بيانات المريض... | "Loading" as a noun without "جارٍ". The review file holds the suggestion: the row also serves a web page |
| `r6740f6bdbf` | Patient ID | معرف المريض | معرّف المريض | A missing shadda. The review file holds the suggestion: the row also serves a web page |
| `r398129c21f` | Please agree to the terms and conditions. | الرجاء الموافقة على الشروط والأحكام | الرجاء الموافقة على الشروط والأحكام. | A missing full stop |
| `r45554efb88` | Keep | احتفظ بها | الاحتفاظ بها | Style only: a command on a button; the other drafts use a verbal noun |
| `r9d4b14a419` | Try again | حاول مرة أخرى | إعادة المحاولة | Style only, as above |

## How the drafts are written

- Modern Standard Arabic. Latin digits. Units, drug names, codes and product names stay in Latin letters.
- Staff screens: no command forms. Buttons and input hints are verbal nouns ("حفظ", "إدخال الاسم الأول").
  Instructions are "يُرجى" with a verbal noun, or a passive.
- Patient texts: masculine singular command ("افتح", "أرسل"), as the patient tables already do.
  Buttons in my own patient drafts are verbal nouns, as on staff screens; the tables use both forms.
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

Most important first. Safety and patient rows come before staff rows. Texts of the patient tables
are not in this list: they are in "Patient table texts I would change" above.

| Id | English | Draft | Why |
|---|---|---|---|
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

The tool's `check` lists 398 rows where a glossary term is in the English and its word is not in the
Arabic: 388 in drafted rows and 10 in patient table texts that were put back ("طبيب" for Clinician,
and the like). I read the 388 batch by batch while drafting. At the end a script set aside the rows whose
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
in four parts. **9 rows changed.** (The brief asks for ten examples; there are only nine.) The last one
in the table is a patient table text: it holds the table's text again, and the change is now a
suggestion in "Patient table texts I would change".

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

## Other notes on the patient tables' Arabic

- The tables write "يرجى" without the vowel mark and "مرحباً" with the older tanwin spelling; my
  drafts write "يُرجى" and "مرحبًا". Both are in the file now. A reviewer may want one spelling.
- The check reports five English texts that have two Arabic texts in the tables: City, Close,
  Country, Date of Birth, Name. The review file has one row for each.

## For the reviewer

- Start with `firstline-ar-patient-safety.csv` (1,275 rows), then the rows in "least sure" above.
- The review file's README says how to mark a row `reviewed` or `question`.
- A wrong glossary word is repeated in many rows: please fix it in the glossary first.

## Catch-up round (2027-01)

Written by the Arabic drafting worker on 2027-01-01. Branch `lang/drafts-ar-catch-up`.
The rows main's newer screens added (My cases, Theatre list, drips, two-factor resets, admin
sections). **Machine drafts, status `machine`; no native speaker has read them.**

### What was drafted

| Audience | Rows drafted |
|---|---|
| patient | 3 |
| clinical | 590 |
| admin | 628 |
| it | 8 (the ones marked safety, as in the first round) |
| all | 1229 (of them safety: 231) |

- Left untranslated on purpose: 663 rows of audience `it` (the plan's default).
- Order: the 231 patient and safety rows first, then clinical, then admin, one source file at a
  time, after reading the drafted rows of the same file. 7 batches, each checked by the tool's
  own row check before the import; the tool refused no row; `check` passed after each batch.
- No row drafted before this round was changed.
- New words this round, where the glossary has no row: Drip تسريب, Rate المعدل, Theatre list
  قائمة العمليات, Suggest a plan «اقتراح خطة», Order this day «ترتيب هذا اليوم» (Order as
  sequence, الترتيب), Publish نشر, Standby احتياط, Planner المخطّط, Local staff الطاقم المحلي,
  Backup codes الرموز الاحتياطية, Recovery code رمز الاسترداد, Temporary code رمز مؤقت,
  Two-factor sign-in تسجيل الدخول بالمصادقة الثنائية, Push الإشعارات الفورية.

### The second look (patient and safety rows of this round)

I read the Arabic of the 231 rows alone, wrote down what each says in English, and compared by
script (negation, before/after, more/less, stop/pause, delete/remove/discard). **3 rows
changed.** The brief asks for ten examples; there are only 3. No lost negation or swapped
before/after was found; the same reader wrote and re-read the texts.

| Id | Before | After | Why |
|---|---|---|---|
| `rdfbefd96b6` | إزالة قفل تسجيل الدخول | فك قفل تسجيل الدخول | Read back as "Remove the sign-in lock"; the glossary keeps Remove for taking a thing off a list. "Clear a lock" is to unlock |
| `r8b1cfd42db` | دوره كما يُقال عادةً (اختياري) | دوره بعباراتك (اختياري) | Read back as "his role as it is usually said"; the English asks for the role in the user's own words |
| `r65c54538fb` | سؤال من يمكنه إعطاء التخدير | الطلب ممّن يمكنه إعطاء التخدير | Read back as "Ask who can give anesthesia?" (a question to the user); the button sends a request to the people who can |

### Rows I am least sure of

| Id | English | Draft | Why |
|---|---|---|---|
| `rbe1b45a9bb` | Drip instead… | تسريب بدلًا من ذلك… | "Drip" is new this round: drafted as تسريب (infusion) everywhere; "Rate" as المعدل |
| `r2f006480bd` | A drip's total is the one a person entered. It is not added to the do… | إجمالي التسريب هو ما أدخله شخص. لا يُضاف إلى الجرعات، ولا يُحسب أي إج… | Same word; a reviewer may prefer التسريب الوريدي or التنقيط |
| `r1854e84d0b` | A drip's total is the one a person entered, in its own unit. It is no… | إجمالي التسريب هو ما أدخله شخص، بوحدته الخاصة. لا يُضاف إلى ما أُعطي. | "It is not added to given": "given" is a column; drafted as "what was given" |
| `r6af573921a` | What was given in all, as you read it. It can be left empty. | الكمية المعطاة إجمالًا، كما تُقرأ. يمكن تركها فارغة. | "as you read it" (from the bag) drafted as a passive, to avoid a gender |
| `r634edb70af` | Ages and clearing plans come from the server; without a connection th… | تأتي الأعمار وخطط الإجازة للجراحة من الخادم؛ وبدون اتصال لم تُطبَّق ق… | "clearing plans" drafted as plans for clearance for surgery (مُجاز للجراحة) |
| `r33a8d795fe` | Recovery code | رمز الاسترداد | Recovery code: رمز الاسترداد. The glossary's Recovery (الإفاقة) is the anesthesia room |
| `rde45f5b1c0` | Backup codes | الرموز الاحتياطية | Backup codes: الرموز الاحتياطية. The glossary's Backup (نسخة احتياطية) is a copy of the database |
| `r65c54538fb` | Ask who can give anesthesia | الطلب ممّن يمكنه إعطاء التخدير | Asks the people who can give anesthesia to take the case (the app sends a call) |
| `re608b00ff3` | Given by local staff | يعطيه الطاقم المحلي | Anesthesia given by the host hospital's own staff |
| `rdbb4f0508d` | Standby | احتياط | Standby: احتياط. The short column "SB" (`r696122d681`) has the same word; no Arabic abbreviation |
| `r087157cf04` | Packing | توزيع الحالات | Packing and Placing (scheduling assistant): named by what they do |
| `r3d0256c653` | Spread fills each room-day up to the target first. Fill uses the firs… | «Spread» يملأ كل يوم في كل غرفة حتى النسبة المستهدفة أولًا. «Fill» يس… | Quotes the option names in English (Spread, Fill first days; also Room teams, By load in `re070811c95`): the labels are built in code and not in the review file yet. Once they are drafted, these rows should quote the Arabic labels |
| `rb621d18cdd` | Doses, vital signs, lab values and dates are shown to you this way. W… | تُعرض لك الجرعات والعلامات الحيوية ونتائج المختبر والتواريخ بهذه الطر… | Keeps 2,500 / 2.5 / 2500 as written: the point of the sentence is the typed form |
| `r9104db75f6` | Amina | أمينة | Sample names in the appearance preview, written in Arabic letters (أمينة حداد) |
| `r5349cd998a` | No person has checked these translations yet. Their patient pages say… | لم يراجع أي شخص هذه الترجمات بعد. تذكر صفحات المرضى بها ذلك في سطر وا… | Patient-language switch: says no person checked these translations |
| `r8330bc7d23` | Read by a person: English and Arabic. German also follows the server … | راجعها شخص: الإنجليزية والعربية. وتتبع الألمانية أيضًا إعداد الخادم P… | "Read by a person: English and Arabic" means the patient tables' Arabic |
| `r5d9820be25` | To update, open Coolify → your project → firstline and press Redeploy… | للتحديث، يُفتح Coolify ← مشروعك ← firstline ويُضغط Redeploy، أو يُشغَ… | Menu path with arrows: ← between Arabic words, → between two Latin names (`rd6e8cc6642`) |
| `r0a9e036987` | AM | ص | AM/PM as ص / م |

### Needs a code change

| Id | English | Draft | Why |
|---|---|---|---|
| `r03acb9740a` | Request {done}. | الطلب: {done}. | {done} is the English status word (approved, denied) |
| `r4f06e56789` | Create New {one} | إنشاء {one} جديد | {one} is the organization's English word for a mission; Arabic "new" (جديد) also takes its gender |
| `r61abd101b9` | Save it as your default and every list shows times like this. You can… | عند حفظه كإعدادك الافتراضي تعرض كل القوائم الأوقات بهذه الطريقة. يمكن… | One sentence in two rows; the second row (`r5fcca3882f`) is the place in Settings |
| `r46c85b58bd` |  · drip:  | · تسريب: | A fragment glued between two values |
| `rb0d47bf8ba` | {UNIT_HINT} {DRAFT_LABEL}: the list of units. | {UNIT_HINT} {DRAFT_LABEL}: قائمة الوحدات. | {UNIT_HINT} and {DRAFT_LABEL} are English sentences from the shared package |
| `rd21297a1e8` |  · {waitingPatients} patient(s) waiting for a suggestion | · مرضى بانتظار اقتراح: {waitingPatients} | A fragment with a hand plural, "patient(s)" |
| `rbe8355439b` | Every {h} hours | كل {h} ساعة | "Every {h} hours": the Arabic noun after a number changes with the number |

Counts written as "label: {n}" or "(…)" to avoid a plural: `r639ea13e4d`, `re09e5f4aa0`, `r1eae261d68`, `r92e50ab950`, `r4fcefe805b`, `r04eb7efe30`, `rab1b806903`, `r42464c976c`, `r2fce22f844`, `r73bd9361cb`, `r1808a7137c`, `r21203a5bfc`, `rc01b664be6`, `r267aa4e21c`, `r31194f53ec`, `r4c46ce493a`, `r714cd829fc`.
"1 case" and "1 open case" are written as words (حالة واحدة); `check` reports the number.

### May not fit

| Id | English | Draft |
|---|---|---|
| `r747be1bbfc` | Reset two-factor sign-in | إعادة تعيين تسجيل الدخول بالمصادقة الثنائية |
| `r416224ed5c` | Ask to reset two-factor sign-in | طلب إعادة تعيين تسجيل الدخول بالمصادقة الثنائية |
| `rf71924b083` | Reset and make code | إعادة التعيين وإنشاء رمز |
| `r48a12b9b38` | Send iPhone push | إرسال الإشعارات الفورية إلى iPhone |
| `r18c9f81fc1` | Push devices | أجهزة الإشعارات الفورية |
| `rb51ae72bb5` | Who can reset two-factor sign-in | من يمكنه إعادة تعيين تسجيل الدخول بالمصادقة الثنائية |
| `rd684720d50` | Add a new clinician or triage user and email them login credentials | إضافة مستخدم جديد من مقدّمي الرعاية الصحية أو الفرز وإرسال بيانات تسج… |

### Drafts from before this round that look wrong (not changed)

| Id | English | Draft today | Why |
|---|---|---|---|
| `r21032360e0` | Pending Admin-Created Accounts | حسابات أنشأها مسؤول بانتظار التأكيد | Pending is قيد الانتظار in the glossary; "بانتظار التأكيد" (awaiting confirmation) is narrower. This round's `refecca38cc` follows the glossary |
| `r8f3a95973e` | Publish… | نشر | The ellipsis of the English is missing |
| `r1f69a52333` | Dr | الطبيب | Column of the medical orders table: whoever prescribed. The glossary has Prescriber = واصف الدواء, and asks for Clinician where the English says Doctor for any clinician |
| `rd35c7fe1e6` | Last Name | العائلة اسم | Words in the wrong order (a patient table text, listed above already); the other Last name rows say اسم العائلة |

### English texts that are unclear or inconsistent

- "Licence" (`rb147808602`, `rd4e4225953`) next to "License" elsewhere.
- `ra7824272a7` lists the 8 languages of the stock messages; German is not among them.
- `r03acb9740a` "Request {done}." builds a sentence from an English word.
- "Notifications sent" (`r15f2ff91f4`) and "Notifications Sent" are two rows with one meaning.

### Glossary

- No glossary word changed or doubted this round. Most `check` reports on these rows are the
  glossary word's other meaning: sign-in (Sign), backup codes (Backup), recovery code
  (Recovery), local staff (Local), order as sequence (Order), edit history (History).

## Anesthesia rows (2027-01)

Written by the drafting worker on 2027-01-01, branch `lang/drafts-anes-words`: the rows the
anesthesia thread's new screens left `new` (requests for anesthesia, paper pages, the phone's
assessment). **Machine drafts, status `machine`; no native speaker has read them.**

### What was drafted

| Audience | Rows drafted |
|---|---|
| patient | 0 |
| clinical | 127 |
| admin | 1 |
| all | 128 (of them safety: 126) |

- Arabic: one batch of 128 rows through the tool's import, then one second-look batch. The tool
  refused no row; `check` passed after each. No row drafted before this round changed (a script
  compares every row with main 5da2c8ae).
- Worded as the drafted anesthesia rows are. New words this round:
  Request طلب; take تولّي; give to إسناد … إلى; give back إرجاع; withdraw سحب (as the existing
  "Withdraw" row); close as done إغلاق كمُنجَز (as "Done ({count})" منجزة); notice إشعار; told
  أُبلغ (as "# person was told"); passed up رُفع; head of anesthesia رئيس/رئيسة التخدير (pair form,
  as طبيب/طبيبة التخدير); planners المخطّطون; paper pages الصفحات الورقية; Theatre list قائمة العمليات.

### The second look

I read the Arabic of all 128 rows alone (all are safety rows), wrote down what each says in
English, and compared by script. **1 row changed in meaning.** No lost negation, no
swapped before/after or now/later was found; the same reader wrote and re-read the texts.

| Id | Before | After | Why |
|---|---|---|---|
| `r8bd1597f64` | …ّطين في البعثة، إن وُجدوا. لا يُرسَل شيء آخر. | …في البعثة، إن وُجدوا. ولا يُرسَل شيء بعد ذلك. | Read back as "nothing other is sent"; the English says nothing more is sent after that |

### Rows I am least sure of

| Id | English | Draft | Why |
|---|---|---|---|
| `r4e4d664861` | A request asks for a person. It is not an order: it names no drug, no … | الطلب يطلب شخصًا، وليس طلبًا علاجيًا: لا يذكر أي دواء ولا جرعة ولا خطة… | Glossary: Order (medication) = الطلب, the same word as request. Kept الطلب as "طلبًا علاجيًا" (a treatment order) so the sentence does not deny itself |
| `r3dd8a381f4` | Give it back | إرجاع الطلب | Give it back: the person who holds the request lets it go; إرجاع could be read as sending it back to the one who asked. Same word in `re0b347a82d` and `r0d61cbd322` |
| `r987709e1dd` | Line placement | تركيب قثطار وعائي | Line placement drafted as placing a vascular catheter; a reviewer may prefer a shorter word |
| `r3abbc5f00c` | Epidural or pain procedure | تخدير فوق الجافية أو إجراء طبي لتسكين الألم | Epidural drafted as تخدير فوق الجافية; pain procedure with the glossary's الإجراء الطبي |
| `refcfbd7110` | Who can take one: a clinician who is this mission's head of anesthesia… | من يمكنه تولّي الطلب: مقدّم رعاية صحية يكون رئيس/رئيسة التخدير في هذه … | The clinician rule holds for all three ways (as the server's rule): the three are in the accusative after يكون |
| `r2f2f3f3122` | Photos of a paper record, kept with the chart's photos. Nothing is rea… | صور لسجل ورقي، محفوظة مع صور السجل الطبي. لا يُقرأ أي شيء من الصورة آل… | "Nothing is read out of a picture" drafted with آليًا (by the app), to say no text recognition runs |
| `r337bac786a` | {age} ago | منذ {age} | "{age} ago" as منذ {age}: with the "two" form يومان the line reads منذ يومان (see below) |

### Needs a code change

| Id | English | Draft | Why |
|---|---|---|---|
| `r337bac786a` | {age} ago | منذ {age} | "{age} ago" wraps "# days", which is also shown alone. After منذ modern Arabic wants يومين; the two form can only be يومان. A separate plural for the "ago" line would fix it |

### May not fit

None found: the buttons are one or two words (تولّي الطلب، إرجاع الطلب، إسناد، إغلاق كمُنجَز).

### Glossary

- Order (noun: medication) = الطلب clashes with request (طلب) on the anesthesia request screens:
  `r4e4d664861` keeps الطلب with a qualifier. A reviewer may prefer أمر علاجي for Order here.
- Done (button) = تم: "Close as done" and its three lines use مُنجَز (a state, not a button).

### Drafts from before this round that look wrong (not changed)

None seen among the anesthesia rows read for this round.

### English texts that are unclear

- "passed up" (escalated) is an idiom a reader may not know; drafted as "raised once".
- "Give it", "Give it to" and "Give this request to" are three rows for one dialog.

## Anesthesia settings rows (2027-01)

Written by the drafting worker on 2027-01-01, branch `lang/drafts-anes-settings`: the rows the
phone's new Anesthesia settings page (`apps/mobile/src/utils/anesthesia/settingsWords.ts`) left
`new`. **Machine drafts, status `machine`; no native speaker has read them.**

- 27 rows, all audience clinical and safety yes, in one batch through the tool's import, then one second-look batch.
- The tool refused no row; `check` passed after each import. No row drafted before this round
  changed (a script compares every row with main 516d91660).
- Worded as the drafted anesthesia rows are:
  Theatre list قائمة العمليات, drip تسريب, round جولة, recovery الإفاقة, worked out محسوب,
  total الإجمالي, places الأماكن, limit table جدول الحدود القصوى, admin dashboard لوحة معلومات
  المسؤول, drug list قائمة الأدوية, case templates قوالب الحالات (as the drafted rows say).
  New this round: level المستوى, history (of changes) سجل التغييرات, drugs sheet صفحة الأدوية.

### The second look

I read the Arabic of all 27 rows alone, wrote down what each says in English, and compared by
script. **1 row changed in meaning.** No lost negation, no swapped before/after or on/off
was found; the same reader wrote and re-read the texts.

| Id | Before | After | Why |
|---|---|---|---|
| `re9ebe0cc77` | …أو إضافة مكان خاص. | …أو إضافة مكان من اختيارك. | مكان خاص reads as "a private place"; the English means a place of your own |

### Rows I am least sure of

| Id | English | Draft | Why |
|---|---|---|---|
| `r04328fe90b` | A level is what is stated on the account. It is a label: nobody is ask… | المستوى هو ما هو مذكور في الحساب. إنه مجرد تسمية: لا يُسأل عنه أحد هنا… | Level ("Nurse anesthetist, in training") drafted as المستوى; the line "Level: …" is not marked yet and should take the same word |
| `r9534e65deb` | Case templates are edited on the web, where there is room for them. Th… | تُعدَّل قوالب الحالات على الويب، حيث تتوفر مساحة لها. وسجل تغييراتها ع… | History here is the list's change history, not a medical history: سجل التغييرات, not the glossary's التاريخ المرضي (same in the drug list row) |
| `rb0b6d27a14` | Drip totals: show a worked-out figure | إجماليات التسريب: عرض رقم محسوب | Card title; "worked-out figure" as رقم محسوب, as the drip panel's المحسوب |
| `r069cc84592` | The drugs sheet of a mission is not built yet. It will be reached from… | صفحة أدوية البعثة لم تُبنَ بعد. سيمكن الوصول إليها من هنا. | "Drugs sheet" (a page not built yet) drafted as صفحة الأدوية |

### Glossary

- History (label) is a medical history in the glossary. The two "Its history is on the web too"
  rows mean the change history of a list; they use another word. A glossary row "History (noun:
  changes)" would settle it.

### Needs a code change, may not fit

- None found. Titles on this page are full-width sentences that wrap.
- Not marked yet, so still English on the page: "Level: …", the built-in minutes' draft note,
  "Last changed by …" and the member's read-only sentence (see the comment in settingsWords.ts).
  When they are marked, they should reuse the words above.

## Anesthesia rows, second build (2027-01)

Written by the drafting worker on 2027-01-02, branch `lang/drafts-anes-tonight`: the rows tonight's
anesthesia work left `new` outside audience `it`. **Machine drafts, status `machine`; no native
speaker has read them.**

- 56 rows, all audience clinical, 54 of them safety rows, in one batch through the tool's
  import, then one second-look batch of 4 rows. Files:
  `apps/mobile/src/components/patient-chart/anesthesia/SummaryView.tsx` 4,
  `apps/mobile/src/components/start-here/startHereContent.ts` 6,
  `apps/mobile/src/utils/anesthesia/assessment.ts` 3,
  `apps/mobile/src/utils/anesthesia/settingsWords.ts` 1,
  `apps/mobile/src/utils/anesthesia/shortCase.ts` 18,
  `apps/web/components/anesthesia-drugs/MissionDrugsButton.tsx` 2,
  `apps/web/components/anesthesia-drugs/MissionDrugsView.tsx` 17,
  `packages/shared/src/anesthesia/caseMission.ts` 5.
- The tool refused no row; `check` passed after each import. No row drafted before this round
  changed (a script compares every row with main a0752c3e5).
- Worded as the drafted anesthesia rows are:
  Theatre list قائمة العمليات, drip تسريب, drip totals إجماليات التسريب, recovery الإفاقة, round
  جولة, mission البعثة, record السجل, chart (verb) تدوين, limit check فحص الحد الأقصى, struck
  مشطوب, Short case حالة قصيرة, the After tab تبويب «بعد», Done «تم» (as the drafted rows say).
  New this round: date and time wheels العجلات, store room المخزن, spelling التهجئة.
- The four short case kinds that already had a draft elsewhere (Airway help, Line placement,
  Epidural or pain procedure, Sedation outside the operating room) and Other reuse that draft
  letter for letter.

### The second look

I read the Arabic of all 56 rows alone, wrote down what each says in English, and compared by
script. **4 rows changed.** No lost negation, no swapped before/after, no changed limit was
found; the same reader wrote and re-read the texts.

| Id | Before | After | Why |
|---|---|---|---|
| `rb559c8437c` | كما يُقال عادةً: … | بكلماتك المعتادة: الجناح، قسم الطوارئ. يمكن تركه فارغًا. | read as "as it is commonly said"; the English means in your own words |
| `r694f696379` | المطلوب | ما طُلب | also reads "what is required"; the page says on purpose that no line says what is needed |
| `r016332ead8` | …، مجموعة حسب الدواء والوحدة… | الجرعات في سجلات التخدير لهذه البعثة، تُجمع لكل دواء ووحدة ك… | مجموعة also reads "grouped"; the doses are added up |
| `r4b1a8f3e82` | المستخدَم | ما استُخدم | without its vowel mark it reads "the user" |

### Rows I am least sure of

| Id | English | Draft | Why |
|---|---|---|---|
| `r694f696379` | Asked for | ما طُلب | Title of the medicine requests part: ما طُلب (what was asked for), not the مطلوب of "Asked for, no case yet", to keep "what is needed" out |
| `rfab37aa6de` | # requests | # طلب | Plural of requests (six forms, like "# case"): # طلب, طلب واحد, طلبان, # طلبات, # طلبًا, # طلب |
| `r8d5fd0797f` | Nothing is kept until you turn the wheels and tap Done. | لا يُحفظ شيء حتى تُدار العجلات ويُضغط على «تم». | The phone's date and time wheels: العجلات; a reader may prefer عجلات الاختيار |
| `rc2d1714a21` | In an open case: Drip instead is at the top of the dose form. After th… | داخل حالة مفتوحة: يوجد «تسريب بدلًا من ذلك…» في أعلى نموذج الجرعة. وما… | "In an open case" as حالة مفتوحة (a case opened on screen), not the glossary's جارية (status: visit) |
| `rb559c8437c` | As you would say it: the ward, the emergency room. It can be left empt… | بكلماتك المعتادة: الجناح، قسم الطوارئ. يمكن تركه فارغًا. | The ward as الجناح; القسم or العنبر are the other choices |
| `r9061a04a31` | This case goes on {mission}, the mission this patient is planned on. | تتبع هذه الحالة البعثة {mission}، وهي البعثة التي خُطِّط لهذا المريض ف… | "This case goes on {mission}": تتبع هذه الحالة البعثة {mission} |

### Glossary, code, older drafts

- Glossary words met in another meaning, kept out on purpose: Open (status: visit) in "an open
  case"; Emergency (priority) in "the emergency room"; Chart (noun) in "Chart a short case"
  (the verb); Signed (status) in "until it is signed" (the verb).
- Needs a code change: none found. May not fit: none (the buttons are two or three words).
- The English note of "Drugs for {name}" gives a person's name as the example; the code passes
  the mission's name.
- An older draft I would change:
  `Started` (short case, shortCase.ts) is drafted تاريخ البدء (start date); the field holds a date and a
  time. This round's `Started: {time}` says وقت البدء. Not changed (an older draft).
