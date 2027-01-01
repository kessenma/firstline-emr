# Translations to confirm: texts patients read in other languages

The rule (D34): a text in another language changes only when a named person has confirmed the
new wording, and this file records who. Someone who reads the language is preferred; the owner
may confirm. Until then the app keeps today's text.

Two kinds of lines are here:

- **"Clinician"**: the English texts a patient reads say "your clinician" where they said "your
  doctor" (phase W4 of the
  [work order](./README.md#the-remaining-words-w4-and-other-languages)). The seven other
  languages keep today's text. Every proposal there was written by a machine, and none is in
  the app.
- **Corrections** (at the end): the intake form's labels, where the English was right and
  another language was wrong (Q13). The Arabic lines are confirmed by Kyle Essenmacher (owner)
  and are in the app; the Farsi and Pashto lines wait.

A test (`apps/web/lib/patientWords.test.ts`) holds this: for a line marked `not confirmed` the
app must still have today's text, word for word; a line `confirmed by <name>` must be in the
app; and no other text in another language may change.

## What the person who confirms does

A reader of the language is preferred; the owner may confirm.

1. Read the language's lines below, together with the word table.
2. For each line, say one of: the proposal is right; today's text should stay; or give a better
   sentence.
3. A small commit then moves the confirmed text into the code and changes the line's status
   here to `confirmed by <name>` (or `stays, confirmed by <name>` when today's text is kept, with
   the proposal column emptied). The test follows the status.

## Mixed for a while

- A patient who reads English sees "your clinician"; a patient who reads another language sees
  that language's word of today until its lines are confirmed.
- In English too: the prescription page a patient opens still says "doctor" ("Prescribing
  Doctor", "Ask your doctor to send a new code."). Phase K4 changes it to "Prescriber" and
  "your clinician" and adds its own lines to this file.
- Two sentences are **not changed in English yet**, because a patient agrees to them and each
  is recorded with a version of its wording: the question about notes from a video call
  (`videoCall.transcriptionBody`) and the consent sentence at the end of this file
  (`consent.contact_consent`). Their wording waits for Kyle to read it. Until then the video
  call page asks about "your doctor's phone" and then shows "the clinician's phone" in its
  banner.

## The word, by language

| Language | Word today | Proposed word | Note |
| --- | --- | --- | --- |
| Arabic | طبيب | مقدّم الرعاية الصحية | "Health care provider". The word today names a physician; a reader says whether it is also what people call whoever treats them. |
| Farsi | پزشک | درمانگر | "The one who treats". It can also read as "therapist"; a reader says whether it fits or the word today should stay. |
| Pashto | ډاکټر | روغتیاپال | "Health worker". The word today is the everyday word for whoever treats you and may be right as it is. |
| Turkish | doktor | sağlık çalışanı | "Health worker". The word today is the everyday word and may be right as it is. |
| Urdu | ڈاکٹر | معالج | "The one treating you". The word today is the everyday word for whoever treats you and may be right as it is. |
| Spanish | médico | profesional de salud | "Health professional". The word today names a physician. |
| French | médecin | soignant | "Caregiver", the everyday word for anyone who gives care. The word today names a physician. |

Only that word changes in each proposal; the rest of the sentence is today's text.

## The sentences

### `invite.body`

The video call invitation in the patient's chat. File: `packages/shared/src/video-call/invite-message.ts`.

- English before: Your doctor is ready for a video call. Tap the link below to join:
- English now: Your clinician is ready for a video call. Tap the link below to join:

| Language | Today's text | Proposed text | Status | Note |
| --- | --- | --- | --- | --- |
| Arabic | طبيبك جاهز لمكالمة فيديو. اضغط على الرابط أدناه للانضمام: | مقدّم رعايتك الصحية جاهز لمكالمة فيديو. اضغط على الرابط أدناه للانضمام: | not confirmed |  |
| Farsi | پزشک شما برای تماس تصویری آماده است. برای پیوستن روی پیوند زیر بزنید: | درمانگر شما برای تماس تصویری آماده است. برای پیوستن روی پیوند زیر بزنید: | not confirmed |  |
| Pashto | ستاسو ډاکټر د ویډیو زنګ لپاره چمتو دی. د یوځای کیدو لپاره لاندې لینک کېکاږئ: | ستاسو روغتیاپال د ویډیو زنګ لپاره چمتو دی. د یوځای کیدو لپاره لاندې لینک کېکاږئ: | not confirmed | Today's word may be right as it is. |
| Turkish | Doktorunuz görüntülü görüşme için hazır. Katılmak için aşağıdaki bağlantıya dokunun: | Sağlık çalışanınız görüntülü görüşme için hazır. Katılmak için aşağıdaki bağlantıya dokunun: | not confirmed | Today's word may be right as it is. |
| Urdu | آپ کے ڈاکٹر ویڈیو کال کے لیے تیار ہیں۔ شامل ہونے کے لیے نیچے دیے گئے لنک پر ٹیپ کریں: | آپ کے معالج ویڈیو کال کے لیے تیار ہیں۔ شامل ہونے کے لیے نیچے دیے گئے لنک پر ٹیپ کریں: | not confirmed | Today's word may be right as it is. |
| Spanish | Su médico está listo para una videollamada. Toque el enlace de abajo para unirse: | Su profesional de salud está listo para una videollamada. Toque el enlace de abajo para unirse: | not confirmed |  |
| French | Votre médecin est prêt pour un appel vidéo. Appuyez sur le lien ci-dessous pour rejoindre : | Votre soignant est prêt pour un appel vidéo. Appuyez sur le lien ci-dessous pour rejoindre : | not confirmed |  |

### `cancellation.doctor`

The chat message when the prescriber cancels a prescription: first sentence. File: `packages/shared/src/medications/prescription-message.ts`.

- English before: Your doctor has cancelled your prescription. Please do not take it to a pharmacy.
- English now: Your clinician has cancelled your prescription. Please do not take it to a pharmacy.

| Language | Today's text | Proposed text | Status | Note |
| --- | --- | --- | --- | --- |
| Arabic | قام طبيبك بإلغاء وصفتك الطبية. يرجى عدم أخذها إلى الصيدلية. | قام مقدّم رعايتك الصحية بإلغاء وصفتك الطبية. يرجى عدم أخذها إلى الصيدلية. | not confirmed |  |
| Farsi | پزشک شما نسخه‌تان را لغو کرده است. لطفاً آن را به داروخانه نبرید. | درمانگر شما نسخه‌تان را لغو کرده است. لطفاً آن را به داروخانه نبرید. | not confirmed |  |
| Pashto | ستاسو ډاکټر ستاسو نسخه لغوه کړې ده. مهرباني وکړئ دا درملتون ته مه وړئ. | ستاسو روغتیاپال ستاسو نسخه لغوه کړې ده. مهرباني وکړئ دا درملتون ته مه وړئ. | not confirmed | Today's word may be right as it is. |
| Turkish | Doktorunuz reçetenizi iptal etti. Lütfen eczaneye götürmeyin. | Sağlık çalışanınız reçetenizi iptal etti. Lütfen eczaneye götürmeyin. | not confirmed | Today's word may be right as it is. |
| Urdu | آپ کے ڈاکٹر نے آپ کا نسخہ منسوخ کر دیا ہے۔ براہ کرم اسے فارمیسی نہ لے جائیں۔ | آپ کے معالج نے آپ کا نسخہ منسوخ کر دیا ہے۔ براہ کرم اسے فارمیسی نہ لے جائیں۔ | not confirmed | Today's word may be right as it is. |
| Spanish | Su médico ha cancelado su receta. Por favor, no la lleve a una farmacia. | Su profesional de salud ha cancelado su receta. Por favor, no la lleve a una farmacia. | not confirmed |  |
| French | Votre médecin a annulé votre ordonnance. Merci de ne pas la présenter en pharmacie. | Votre soignant a annulé votre ordonnance. Merci de ne pas la présenter en pharmacie. | not confirmed |  |

### `cancellation.closing`

The same message, and the one when the pharmacy cancels: last sentence. File: `packages/shared/src/medications/prescription-message.ts`.

- English before: If you still need this medication, please contact your doctor.
- English now: If you still need this medication, please contact your clinician.

| Language | Today's text | Proposed text | Status | Note |
| --- | --- | --- | --- | --- |
| Arabic | إذا كنت لا تزال بحاجة إلى هذا الدواء، يرجى الاتصال بطبيبك. | إذا كنت لا تزال بحاجة إلى هذا الدواء، يرجى الاتصال بمقدّم رعايتك الصحية. | not confirmed |  |
| Farsi | اگر هنوز به این دارو نیاز دارید، لطفاً با پزشک خود تماس بگیرید. | اگر هنوز به این دارو نیاز دارید، لطفاً با درمانگر خود تماس بگیرید. | not confirmed |  |
| Pashto | که تاسو لاهم دې درملو ته اړتیا لرئ، مهرباني وکړئ له خپل ډاکټر سره اړیکه ونیسئ. | که تاسو لاهم دې درملو ته اړتیا لرئ، مهرباني وکړئ له خپل روغتیاپال سره اړیکه ونیسئ. | not confirmed | Today's word may be right as it is. |
| Turkish | Bu ilaca hâlâ ihtiyacınız varsa lütfen doktorunuzla iletişime geçin. | Bu ilaca hâlâ ihtiyacınız varsa lütfen sağlık çalışanınızla iletişime geçin. | not confirmed | Today's word may be right as it is. |
| Urdu | اگر آپ کو اب بھی اس دوا کی ضرورت ہے تو براہ کرم اپنے ڈاکٹر سے رابطہ کریں۔ | اگر آپ کو اب بھی اس دوا کی ضرورت ہے تو براہ کرم اپنے معالج سے رابطہ کریں۔ | not confirmed | Today's word may be right as it is. |
| Spanish | Si todavía necesita este medicamento, comuníquese con su médico. | Si todavía necesita este medicamento, comuníquese con su profesional de salud. | not confirmed |  |
| French | Si vous avez toujours besoin de ce médicament, veuillez contacter votre médecin. | Si vous avez toujours besoin de ce médicament, veuillez contacter votre soignant. | not confirmed |  |

### `linkCode.linkInvalid`

The bot's answer to a wrong or expired link code. File: `apps/web/utils/telegram/linkCodeMessages.ts`.

- English before: Invalid or expired code. Please ask your doctor for a new one.
- English now: Invalid or expired code. Please ask your clinician for a new one.

| Language | Today's text | Proposed text | Status | Note |
| --- | --- | --- | --- | --- |
| Arabic | رمز غير صالح أو منتهي الصلاحية. يرجى طلب رمز جديد من طبيبك. | رمز غير صالح أو منتهي الصلاحية. يرجى طلب رمز جديد من مقدّم رعايتك الصحية. | not confirmed |  |
| Farsi | کد نامعتبر یا منقضی شده است. لطفاً از پزشک خود کد جدید بخواهید. | کد نامعتبر یا منقضی شده است. لطفاً از درمانگر خود کد جدید بخواهید. | not confirmed |  |
| Pashto | ناباوره یا ختم شوی کوډ. مهرباني وکړئ له خپل ډاکټر نه نوی کوډ وغواړئ. | ناباوره یا ختم شوی کوډ. مهرباني وکړئ له خپل روغتیاپال نه نوی کوډ وغواړئ. | not confirmed | Today's word may be right as it is. |
| Turkish | Geçersiz veya süresi dolmuş kod. Lütfen doktorunuzdan yeni bir kod isteyin. | Geçersiz veya süresi dolmuş kod. Lütfen sağlık çalışanınızdan yeni bir kod isteyin. | not confirmed | Today's word may be right as it is. |
| Urdu | غلط یا میعاد ختم شدہ کوڈ۔ براہ کرم اپنے ڈاکٹر سے نیا کوڈ حاصل کریں۔ | غلط یا میعاد ختم شدہ کوڈ۔ براہ کرم اپنے معالج سے نیا کوڈ حاصل کریں۔ | not confirmed | Today's word may be right as it is. |
| Spanish | Código inválido o expirado. Por favor, pida un nuevo código a su médico. | Código inválido o expirado. Por favor, pida un nuevo código a su profesional de salud. | not confirmed |  |
| French | Code invalide ou expiré. Veuillez demander un nouveau code à votre médecin. | Code invalide ou expiré. Veuillez demander un nouveau code à votre soignant. | not confirmed |  |

### `videoCall.callEndedByDoctor`

The video call page: the call was ended. File: `apps/web/components/patient-chart/videocall/video-call-patient-translations.ts`.

- English before: Your doctor has ended the call
- English now: Your clinician has ended the call

| Language | Today's text | Proposed text | Status | Note |
| --- | --- | --- | --- | --- |
| Arabic | أنهى طبيبك المكالمة | أنهى مقدّم رعايتك الصحية المكالمة | not confirmed |  |
| Farsi | پزشک شما تماس را پایان داد | درمانگر شما تماس را پایان داد | not confirmed |  |
| Pashto | ستاسو ډاکټر زنګ پای ته ورساوه | ستاسو روغتیاپال زنګ پای ته ورساوه | not confirmed | Today's word may be right as it is. |
| Turkish | Doktorunuz görüşmeyi sonlandırdı | Sağlık çalışanınız görüşmeyi sonlandırdı | not confirmed | Today's word may be right as it is. |
| Urdu | آپ کے ڈاکٹر نے کال ختم کر دی ہے | آپ کے معالج نے کال ختم کر دی ہے | not confirmed | Today's word may be right as it is. |
| Spanish | Su médico ha finalizado la llamada | Su profesional de salud ha finalizado la llamada | not confirmed |  |
| French | Votre médecin a mis fin à l'appel | Votre soignant a mis fin à l'appel | not confirmed |  |

### `videoCall.doctorLeftWaiting`

The video call page: the other side dropped out. File: `apps/web/components/patient-chart/videocall/video-call-patient-translations.ts`.

- English before: Your doctor has left the call. Waiting for them to return…
- English now: Your clinician has left the call. Waiting for them to return…

| Language | Today's text | Proposed text | Status | Note |
| --- | --- | --- | --- | --- |
| Arabic | غادر طبيبك المكالمة. في انتظار عودته… | غادر مقدّم رعايتك الصحية المكالمة. في انتظار عودته… | not confirmed |  |
| Farsi | پزشک شما تماس را ترک کرد. در انتظار بازگشت او… | درمانگر شما تماس را ترک کرد. در انتظار بازگشت او… | not confirmed |  |
| Pashto | ستاسو ډاکټر زنګ پریښود. د هغه د بیرته راتګ په تمه… | ستاسو روغتیاپال زنګ پریښود. د هغه د بیرته راتګ په تمه… | not confirmed | Today's word may be right as it is. |
| Turkish | Doktorunuz görüşmeden ayrıldı. Geri dönmesi bekleniyor… | Sağlık çalışanınız görüşmeden ayrıldı. Geri dönmesi bekleniyor… | not confirmed | Today's word may be right as it is. |
| Urdu | آپ کے ڈاکٹر نے کال چھوڑ دی ہے۔ ان کی واپسی کا انتظار… | آپ کے معالج نے کال چھوڑ دی ہے۔ ان کی واپسی کا انتظار… | not confirmed | Today's word may be right as it is. |
| Spanish | Su médico ha salido de la llamada. Esperando su regreso… | Su profesional de salud ha salido de la llamada. Esperando su regreso… | not confirmed |  |
| French | Votre médecin a quitté l'appel. En attente de son retour… | Votre soignant a quitté l'appel. En attente de son retour… | not confirmed |  |

### `videoCall.transcriptionBody`

The video call page: the question about notes from the call. File: `apps/web/components/patient-chart/videocall/video-call-patient-translations.ts`.

- English today: Your doctor's phone can write down what is said, so it can be added to your medical record. A temporary recording stays on their phone until the notes are written, then it is deleted. It is not shared with anyone else. You can join without this, and you can stop it at any time during the call.
- English proposed: Your clinician's phone can write down what is said, so it can be added to your medical record. A temporary recording stays on their phone until the notes are written, then it is deleted. It is not shared with anyone else. You can join without this, and you can stop it at any time during the call.

| Language | Today's text | Proposed text | Status | Note |
| --- | --- | --- | --- | --- |
| Arabic | يمكن لهاتف طبيبك تدوين ما يُقال لإضافته إلى سجلك الطبي. يبقى تسجيل مؤقت على هاتفه حتى تُكتب الملاحظات، ثم يُحذف. ولا تتم مشاركته مع أي شخص آخر. يمكنك الانضمام بدون ذلك، ويمكنك إيقافه في أي وقت أثناء المكالمة. | يمكن لهاتف مقدّم رعايتك الصحية تدوين ما يُقال لإضافته إلى سجلك الطبي. يبقى تسجيل مؤقت على هاتفه حتى تُكتب الملاحظات، ثم يُحذف. ولا تتم مشاركته مع أي شخص آخر. يمكنك الانضمام بدون ذلك، ويمكنك إيقافه في أي وقت أثناء المكالمة. | not confirmed |  |
| Farsi | تلفن پزشک شما می‌تواند آنچه گفته می‌شود را بنویسد تا به پرونده پزشکی شما اضافه شود. یک ضبط موقت تا نوشتن یادداشت‌ها روی تلفن او می‌ماند و سپس حذف می‌شود. با کسی دیگر به اشتراک گذاشته نمی‌شود. می‌توانید بدون آن بپیوندید و هر زمان در طول تماس آن را متوقف کنید. | تلفن درمانگر شما می‌تواند آنچه گفته می‌شود را بنویسد تا به پرونده پزشکی شما اضافه شود. یک ضبط موقت تا نوشتن یادداشت‌ها روی تلفن او می‌ماند و سپس حذف می‌شود. با کسی دیگر به اشتراک گذاشته نمی‌شود. می‌توانید بدون آن بپیوندید و هر زمان در طول تماس آن را متوقف کنید. | not confirmed |  |
| Pashto | ستاسو د ډاکټر تلیفون کولی شي هغه څه ولیکي چې ویل کیږي، ترڅو ستاسو طبي ریکارډ ته اضافه شي. یو لنډمهاله ثبت د هغه په تلیفون کې پاتې کیږي تر څو یادښتونه ولیکل شي، بیا ړنګیږي. له بل چا سره نه شریکیږي. تاسو کولی شئ پرته له دې یوځای شئ، او د زنګ په جریان کې یې هر وخت ودروئ. | ستاسو د روغتیاپال تلیفون کولی شي هغه څه ولیکي چې ویل کیږي، ترڅو ستاسو طبي ریکارډ ته اضافه شي. یو لنډمهاله ثبت د هغه په تلیفون کې پاتې کیږي تر څو یادښتونه ولیکل شي، بیا ړنګیږي. له بل چا سره نه شریکیږي. تاسو کولی شئ پرته له دې یوځای شئ، او د زنګ په جریان کې یې هر وخت ودروئ. | not confirmed | Today's word may be right as it is. |
| Turkish | Doktorunuzun telefonu, tıbbi kaydınıza eklenmek üzere söylenenleri yazabilir. Notlar yazılana kadar telefonunda geçici bir kayıt kalır, sonra silinir. Başka kimseyle paylaşılmaz. Bu olmadan da katılabilir, görüşme sırasında istediğiniz zaman durdurabilirsiniz. | Sağlık çalışanınızın telefonu, tıbbi kaydınıza eklenmek üzere söylenenleri yazabilir. Notlar yazılana kadar telefonunda geçici bir kayıt kalır, sonra silinir. Başka kimseyle paylaşılmaz. Bu olmadan da katılabilir, görüşme sırasında istediğiniz zaman durdurabilirsiniz. | not confirmed | Today's word may be right as it is. |
| Urdu | آپ کے ڈاکٹر کا فون جو کہا جاتا ہے اسے لکھ سکتا ہے تاکہ آپ کے طبی ریکارڈ میں شامل کیا جا سکے۔ نوٹس لکھے جانے تک ان کے فون پر ایک عارضی ریکارڈنگ رہتی ہے، پھر حذف ہو جاتی ہے۔ یہ کسی اور کے ساتھ شیئر نہیں کی جاتی۔ آپ اس کے بغیر شامل ہو سکتے ہیں، اور کال کے دوران کسی بھی وقت روک سکتے ہیں۔ | آپ کے معالج کا فون جو کہا جاتا ہے اسے لکھ سکتا ہے تاکہ آپ کے طبی ریکارڈ میں شامل کیا جا سکے۔ نوٹس لکھے جانے تک ان کے فون پر ایک عارضی ریکارڈنگ رہتی ہے، پھر حذف ہو جاتی ہے۔ یہ کسی اور کے ساتھ شیئر نہیں کی جاتی۔ آپ اس کے بغیر شامل ہو سکتے ہیں، اور کال کے دوران کسی بھی وقت روک سکتے ہیں۔ | not confirmed | Today's word may be right as it is. |
| Spanish | El teléfono de su médico puede escribir lo que se dice para añadirlo a su historial médico. Se guarda una grabación temporal en su teléfono hasta que se escriban las notas y luego se elimina. No se comparte con nadie más. Puede unirse sin esto y puede detenerlo en cualquier momento durante la llamada. | El teléfono de su profesional de salud puede escribir lo que se dice para añadirlo a su historial médico. Se guarda una grabación temporal en su teléfono hasta que se escriban las notas y luego se elimina. No se comparte con nadie más. Puede unirse sin esto y puede detenerlo en cualquier momento durante la llamada. | not confirmed |  |
| French | Le téléphone de votre médecin peut noter ce qui est dit afin de l'ajouter à votre dossier médical. Un enregistrement temporaire reste sur son téléphone jusqu'à la rédaction des notes, puis il est supprimé. Il n'est partagé avec personne d'autre. Vous pouvez rejoindre sans cela et l'arrêter à tout moment pendant l'appel. | Le téléphone de votre soignant peut noter ce qui est dit afin de l'ajouter à votre dossier médical. Un enregistrement temporaire reste sur son téléphone jusqu'à la rédaction des notes, puis il est supprimé. Il n'est partagé avec personne d'autre. Vous pouvez rejoindre sans cela et l'arrêter à tout moment pendant l'appel. | not confirmed |  |

### `videoCall.transcriptionActiveBanner`

The video call page: the banner while notes are written. File: `apps/web/components/patient-chart/videocall/video-call-patient-translations.ts`.

- English before: Notes are being written on the doctor's phone
- English now: Notes are being written on the clinician's phone

| Language | Today's text | Proposed text | Status | Note |
| --- | --- | --- | --- | --- |
| Arabic | تتم كتابة الملاحظات على هاتف الطبيب | تتم كتابة الملاحظات على هاتف مقدّم الرعاية الصحية | not confirmed |  |
| Farsi | یادداشت‌ها روی تلفن پزشک نوشته می‌شود | یادداشت‌ها روی تلفن درمانگر نوشته می‌شود | not confirmed |  |
| Pashto | یادښتونه د ډاکټر په تلیفون کې لیکل کیږي | یادښتونه د روغتیاپال په تلیفون کې لیکل کیږي | not confirmed | Today's word may be right as it is. |
| Turkish | Notlar doktorun telefonunda yazılıyor | Notlar sağlık çalışanının telefonunda yazılıyor | not confirmed | Today's word may be right as it is. |
| Urdu | نوٹس ڈاکٹر کے فون پر لکھے جا رہے ہیں | نوٹس معالج کے فون پر لکھے جا رہے ہیں | not confirmed | Today's word may be right as it is. |
| Spanish | Se están escribiendo notas en el teléfono del médico | Se están escribiendo notas en el teléfono del profesional de salud | not confirmed |  |
| French | Des notes sont prises sur le téléphone du médecin | Des notes sont prises sur le téléphone du soignant | not confirmed |  |

### `videoCall.consentTitle`

The video call page: the question about saving photos. File: `apps/web/components/patient-chart/videocall/video-call-patient-translations.ts`.

- English before: May your doctor save photos?
- English now: May your clinician save photos?

| Language | Today's text | Proposed text | Status | Note |
| --- | --- | --- | --- | --- |
| Arabic | هل تسمح لطبيبك بحفظ الصور؟ | هل تسمح لمقدّم رعايتك الصحية بحفظ الصور؟ | not confirmed |  |
| Farsi | آیا پزشک شما می‌تواند عکس ذخیره کند؟ | آیا درمانگر شما می‌تواند عکس ذخیره کند؟ | not confirmed |  |
| Pashto | ایا ستاسو ډاکټر کولی شي عکسونه خوندي کړي؟ | ایا ستاسو روغتیاپال کولی شي عکسونه خوندي کړي؟ | not confirmed | Today's word may be right as it is. |
| Turkish | Doktorunuz fotoğraf kaydedebilir mi? | Sağlık çalışanınız fotoğraf kaydedebilir mi? | not confirmed | Today's word may be right as it is. |
| Urdu | کیا آپ کا ڈاکٹر تصاویر محفوظ کر سکتا ہے؟ | کیا آپ کا معالج تصاویر محفوظ کر سکتا ہے؟ | not confirmed | Today's word may be right as it is. |
| Spanish | ¿Permite que su médico guarde fotos? | ¿Permite que su profesional de salud guarde fotos? | not confirmed |  |
| French | Autorisez-vous votre médecin à enregistrer des photos ? | Autorisez-vous votre soignant à enregistrer des photos ? | not confirmed |  |

### `videoCall.photoSavedBanner`

The video call page: the banner after a photo was saved. File: `apps/web/components/patient-chart/videocall/video-call-patient-translations.ts`.

- English before: Your doctor saved a photo from this call.
- English now: Your clinician saved a photo from this call.

| Language | Today's text | Proposed text | Status | Note |
| --- | --- | --- | --- | --- |
| Arabic | حفظ طبيبك صورة من هذه المكالمة. | حفظ مقدّم رعايتك الصحية صورة من هذه المكالمة. | not confirmed |  |
| Farsi | پزشک شما عکسی از این تماس ذخیره کرد. | درمانگر شما عکسی از این تماس ذخیره کرد. | not confirmed |  |
| Pashto | ستاسو ډاکټر د دې زنګ څخه یو عکس خوندي کړ. | ستاسو روغتیاپال د دې زنګ څخه یو عکس خوندي کړ. | not confirmed | Today's word may be right as it is. |
| Turkish | Doktorunuz bu görüşmeden bir fotoğraf kaydetti. | Sağlık çalışanınız bu görüşmeden bir fotoğraf kaydetti. | not confirmed | Today's word may be right as it is. |
| Urdu | آپ کے ڈاکٹر نے اس کال سے ایک تصویر محفوظ کی۔ | آپ کے معالج نے اس کال سے ایک تصویر محفوظ کی۔ | not confirmed | Today's word may be right as it is. |
| Spanish | Su médico guardó una foto de esta llamada. | Su profesional de salud guardó una foto de esta llamada. | not confirmed |  |
| French | Votre médecin a enregistré une photo de cet appel. | Votre soignant a enregistré une photo de cet appel. | not confirmed |  |

### `videoCall.waitingForDoctor`

The video call page: before the call starts. File: `apps/web/components/patient-chart/videocall/video-call-patient-translations.ts`.

- English before: Waiting for your doctor to join…
- English now: Waiting for your clinician to join…

| Language | Today's text | Proposed text | Status | Note |
| --- | --- | --- | --- | --- |
| Arabic | في انتظار انضمام طبيبك… | في انتظار انضمام مقدّم رعايتك الصحية… | not confirmed |  |
| Farsi | در انتظار پیوستن پزشک شما… | در انتظار پیوستن درمانگر شما… | not confirmed |  |
| Pashto | ستاسو د ډاکټر د راتګ په تمه… | ستاسو د روغتیاپال د راتګ په تمه… | not confirmed | Today's word may be right as it is. |
| Turkish | Doktorunuzun katılması bekleniyor… | Sağlık çalışanınızın katılması bekleniyor… | not confirmed | Today's word may be right as it is. |
| Urdu | آپ کے ڈاکٹر کے شامل ہونے کا انتظار… | آپ کے معالج کے شامل ہونے کا انتظار… | not confirmed | Today's word may be right as it is. |
| Spanish | Esperando a que su médico se una… | Esperando a que su profesional de salud se una… | not confirmed |  |
| French | En attente de votre médecin… | En attente de votre soignant… | not confirmed |  |

### `intakeForm.genderPreference.label`

The intake form: the label of a question. File: `apps/web/components/telegram-patient/container/intake-form/patient-form-translations.ts`.

- English before: Doctor Gender Preference
- English now: Clinician Gender Preference

| Language | Today's text | Proposed text | Status | Note |
| --- | --- | --- | --- | --- |
| Arabic | تفضيل جنس الطبيب | تفضيل جنس مقدّم الرعاية الصحية | not confirmed |  |
| Farsi | ترجیح جنسیت پزشک | ترجیح جنسیت درمانگر | not confirmed |  |
| Pashto | د ډاکټر جنسیت غوره توب | د روغتیاپال جنسیت غوره توب | not confirmed | Today's word may be right as it is. |
| Turkish | Doktor Cinsiyeti Tercihi | Sağlık Çalışanı Cinsiyeti Tercihi | not confirmed | Today's word may be right as it is. |
| Urdu | ڈاکٹر کے جنس کی ترجیح | معالج کے جنس کی ترجیح | not confirmed | Today's word may be right as it is. |
| Spanish | Preferencia de género del médico | Preferencia de género del profesional de salud | not confirmed |  |
| French | Préférence de genre du médecin | Préférence de genre du soignant | not confirmed |  |

### `consent.contact_consent`

The patient agreement: the fourth box a patient ticks (the built-in text). File: `packages/shared/src/legal-content/templates/patient.ts`.

- English today: I agree that my doctor and other staff at {{org.name}} may contact me by SMS or through a messaging app such as Telegram about my care, including test results, prescriptions, appointments and billing.
- English proposed: I agree that my clinician and other staff at {{org.name}} may contact me by SMS or through a messaging app such as Telegram about my care, including test results, prescriptions, appointments and billing.

| Language | Today's text | Proposed text | Status | Note |
| --- | --- | --- | --- | --- |
| Arabic | أوافق على أن يتواصل معي طبيبي وغيره من موظفي {{org.name}} عبر الرسائل النصية القصيرة أو تطبيق مراسلة مثل تيليجرام بشأن رعايتي، بما في ذلك نتائج الفحوصات والوصفات الطبية والمواعيد والفواتير. | أوافق على أن يتواصل معي مقدّم رعايتي الصحية وغيره من موظفي {{org.name}} عبر الرسائل النصية القصيرة أو تطبيق مراسلة مثل تيليجرام بشأن رعايتي، بما في ذلك نتائج الفحوصات والوصفات الطبية والمواعيد والفواتير. | not confirmed |  |
| Farsi | موافقم که پزشک من و سایر کارکنان {{org.name}} از طریق پیامک یا یک برنامه پیام‌رسان مانند تلگرام درباره مراقبت من، از جمله نتایج آزمایش، نسخه‌ها، نوبت‌ها و صورتحساب، با من تماس بگیرند. | موافقم که درمانگر من و سایر کارکنان {{org.name}} از طریق پیامک یا یک برنامه پیام‌رسان مانند تلگرام درباره مراقبت من، از جمله نتایج آزمایش، نسخه‌ها، نوبت‌ها و صورتحساب، با من تماس بگیرند. | not confirmed |  |
| Pashto | زه موافق یم چې زما ډاکټر او د {{org.name}} نور کارکوونکي له ما سره د SMS یا د پیغام رسولو اپلیکیشن لکه ټلګرام له لارې زما د پاملرنې په اړه اړیکه ونیسي، په شمول د ازموینو پایلې، نسخې، ملاقاتونه او بلونه. | زه موافق یم چې زما روغتیاپال او د {{org.name}} نور کارکوونکي له ما سره د SMS یا د پیغام رسولو اپلیکیشن لکه ټلګرام له لارې زما د پاملرنې په اړه اړیکه ونیسي، په شمول د ازموینو پایلې، نسخې، ملاقاتونه او بلونه. | not confirmed | Today's word may be right as it is. |
| Turkish | Doktorumun ve {{org.name}} kuruluşundaki diğer personelin, bakımımla ilgili olarak (test sonuçları, reçeteler, randevular ve faturalandırma dahil) benimle SMS veya Telegram gibi bir mesajlaşma uygulaması aracılığıyla iletişime geçmesini kabul ediyorum. | Sağlık çalışanımın ve {{org.name}} kuruluşundaki diğer personelin, bakımımla ilgili olarak (test sonuçları, reçeteler, randevular ve faturalandırma dahil) benimle SMS veya Telegram gibi bir mesajlaşma uygulaması aracılığıyla iletişime geçmesini kabul ediyorum. | not confirmed | Today's word may be right as it is. |
| Urdu | میں اتفاق کرتا/کرتی ہوں کہ میرا ڈاکٹر اور {{org.name}} کا دیگر عملہ میری دیکھ بھال کے بارے میں، بشمول ٹیسٹ کے نتائج، نسخے، اپائنٹمنٹس اور بلنگ، SMS یا ٹیلیگرام جیسی میسجنگ ایپ کے ذریعے مجھ سے رابطہ کر سکتا ہے۔ | میں اتفاق کرتا/کرتی ہوں کہ میرا معالج اور {{org.name}} کا دیگر عملہ میری دیکھ بھال کے بارے میں، بشمول ٹیسٹ کے نتائج، نسخے، اپائنٹمنٹس اور بلنگ، SMS یا ٹیلیگرام جیسی میسجنگ ایپ کے ذریعے مجھ سے رابطہ کر سکتا ہے۔ | not confirmed | Today's word may be right as it is. |
| Spanish | Acepto que mi médico y otros miembros del personal de {{org.name}} se comuniquen conmigo por SMS o mediante una aplicación de mensajería como Telegram sobre mi atención, incluidos resultados de pruebas, recetas, citas y facturación. | Acepto que mi profesional de salud y otros miembros del personal de {{org.name}} se comuniquen conmigo por SMS o mediante una aplicación de mensajería como Telegram sobre mi atención, incluidos resultados de pruebas, recetas, citas y facturación. | not confirmed |  |
| French | J'accepte que mon médecin et d'autres membres du personnel de {{org.name}} me contactent par SMS ou via une application de messagerie comme Telegram au sujet de mes soins, y compris les résultats d'examens, les ordonnances, les rendez-vous et la facturation. | J'accepte que mon soignant et d'autres membres du personnel de {{org.name}} me contactent par SMS ou via une application de messagerie comme Telegram au sujet de mes soins, y compris les résultats d'examens, les ordonnances, les rendez-vous et la facturation. | not confirmed |  |

## Corrections to the intake form's labels (Q13)

The English was right; these languages said something else. What the form saves did not change:
the third gender-preference choice is still saved as the old word (`savedAs` in the file), only
the word on screen changed. Sources of the proposals: the prescription page's own table
(`packages/shared/src/medications/patient-rx-translations.ts`) for "date of birth" and the
family name; for "no preference", a clinic booking form (Arabic) and NHS England's new patient
questionnaire (Farsi); the Pashto choice is a plain phrase picked by the machine.

### `intakeForm.dob`

The label above the date of birth. It said "age". File:
`apps/web/components/telegram-patient/container/intake-form/patient-form-translations.ts`.

- English unchanged: Date of Birth

| Language | Today's text | Proposed text | Status | Note |
| --- | --- | --- | --- | --- |
| Arabic | العمر | تاريخ الميلاد | confirmed by Kyle Essenmacher (owner) | As on the prescription page. |
| Farsi | سن: | تاریخ تولد: | not confirmed | As on the prescription page. |
| Pashto | عمر: | د زیږیدنې نیټه: | not confirmed | As on the prescription page. |

### `intakeForm.lastName`

The family-name label: its two Arabic words were in the wrong order. Same file.

- English unchanged: Last Name

| Language | Today's text | Proposed text | Status | Note |
| --- | --- | --- | --- | --- |
| Arabic | العائلة اسم | اسم العائلة | confirmed by Kyle Essenmacher (owner) | As on the prescription page. |

### `intakeForm.genderPreference.noPreference`

The third answer to "Clinician Gender Preference". It read "no" (Arabic) or "none" (Farsi,
Pashto). Same file; the saved word stays the old one.

- English unchanged: No Preference

| Language | Today's text | Proposed text | Status | Note |
| --- | --- | --- | --- | --- |
| Arabic | كلا | بدون تفضيل | confirmed by Kyle Essenmacher (owner) | Saved as كلا, as before. |
| Farsi | هیچ | فرقی نمی‌کند | not confirmed | "It makes no difference". |
| Pashto | هیڅ | توپیر نه کوي | not confirmed | "It makes no difference"; the NHS Pashto form says "زه بد نه ګڼم". |

## New texts, English until confirmed

A text that is new in English is shown in English in every language until a reader of the
language confirms a translation (D34). Its lines below have English as today's text and a
machine proposal, marked `not confirmed` like the lines above, and the same test holds them.

### `patientRx.expiredTitle`

The title on the patient's prescription page once the prescription is past its valid-till date.
File: `packages/shared/src/medications/patient-rx-translations.ts` (`expiredTitle`, listed in
`PATIENT_RX_KEYS_TO_TRANSLATE`).

- English before: (none: the page had no such title)
- English now: This prescription has expired

| Language | Today's text | Proposed text | Status | Note |
| --- | --- | --- | --- | --- |
| Arabic | This prescription has expired | انتهت صلاحية هذه الوصفة الطبية | not confirmed | New text, shown in English until confirmed. |
| Farsi | This prescription has expired | اعتبار این نسخه به پایان رسیده است | not confirmed | New text, shown in English until confirmed. |
| Pashto | This prescription has expired | د دې نسخې د اعتبار موده پای ته رسېدلې ده | not confirmed | New text, shown in English until confirmed. |
| Turkish | This prescription has expired | Bu reçetenin süresi doldu | not confirmed | New text, shown in English until confirmed. |
| Urdu | This prescription has expired | اس نسخے کی میعاد ختم ہو چکی ہے | not confirmed | New text, shown in English until confirmed. |
| Spanish | This prescription has expired | Esta receta ha caducado | not confirmed | New text, shown in English until confirmed. |
| French | This prescription has expired | Cette ordonnance a expiré | not confirmed | New text, shown in English until confirmed. |
