// packages/shared/src/legal-content/templates/patient.ts
//
// Boilerplate for the patient documents in every intake language. English is
// the base; the other 7 are translations that no native speaker has checked
// yet, which the admin dashboard says before an admin publishes them (plan D8).
// German is a ninth, a machine draft behind PATIENT_DRAFT_LANGUAGES (see its entry).
//
// Wording keeps {{org.name}} standing alone (no suffixes or articles fused onto
// it), because Turkish, Arabic and others change those with the name's sound.

import type { ConsentCheckbox, PatientLanguage } from "../../org/types";

export interface PatientTemplate {
  agreement: string;
  checkboxes: ConsentCheckbox[];
  privacy: string;
}

const contact = (heading: string) => `## ${heading}

{{org.name}}
{{org.address}}
{{org.email}}
`;

const box = (key: string, text: string): ConsentCheckbox => ({ key, text, required: true });

export const PATIENT_TEMPLATES: Record<PatientLanguage, PatientTemplate> = {
  English: {
    agreement: `# Patient registration terms

By registering with {{org.name}}, you agree that:

- Your information will be shared with members of {{org.name}} and its licensed medical staff, so they can care for you.
- Your information may be passed to other associations or non-governmental organizations that can help with your request or provide medicine when needed.
- {{org.name}} and its staff may contact you by SMS or through messaging apps such as Telegram about your care, including test results, prescriptions and appointments.

## Questions

Contact {{org.name}} at {{org.email}}.
`,
    checkboxes: [
      box("declare_true", "I declare that the information I gave in this form is true."),
      box("request_services", "I am asking {{org.name}} for a remote health consultation."),
      box("agree_terms", "I have read the registration terms above and agree to them."),
      box(
        "contact_consent",
        "I agree that my doctor and other staff at {{org.name}} may contact me by SMS or through a messaging app such as Telegram about my care, including test results, prescriptions, appointments and billing.",
      ),
    ],
    privacy: `# Privacy notice for patients

This notice explains what {{org.name}} does with your information.

## What we collect

- Your name, date of birth, phone number, city and country.
- Your health information: your symptoms, health problems and past operations, family health history, medicines, allergies, notes from your care team, and photos or voice messages you send.
- Your messages with the care team.

## Why we use it

- To give you medical care and follow up with you.
- To contact you about your care.
- To keep a record of the care you received.

## Who can see it

Only the {{org.name}} staff who care for you can see your information. We may share it with other organizations that help with your care or provide medicine, as described in the registration terms. {{org.name}} may also copy your information into another medical records system that {{org.name}} runs, such as OpenEMR. We do not sell your information.

## How it is kept

Your information is stored on servers controlled by {{org.name}}. Access is protected and limited to staff who need it.

## Your rights

You can ask to see your information, to correct it, or to delete it. Some information may need to be kept as a medical record.

${contact("Contact")}`,
  },

  Arabic: {
    agreement: `# شروط تسجيل المريض

بتسجيلك لدى {{org.name}}، فإنك توافق على ما يلي:

- ستتم مشاركة معلوماتك مع أعضاء {{org.name}} وطاقمها الطبي المرخّص، حتى يتمكنوا من تقديم الرعاية لك.
- يمكن نقل معلوماتك إلى جمعيات أو منظمات غير حكومية أخرى يمكنها المساعدة في طلبك أو توفير الدواء عند الحاجة.
- يمكن لموظفي {{org.name}} التواصل معك عبر الرسائل النصية القصيرة أو تطبيقات المراسلة مثل تيليجرام بشأن رعايتك، بما في ذلك نتائج الفحوصات والوصفات الطبية والمواعيد.

## أسئلة

تواصل مع {{org.name}} على {{org.email}}.
`,
    checkboxes: [
      box("declare_true", "أقرّ بأن المعلومات التي قدمتها في هذا النموذج صحيحة."),
      box("request_services", "أطلب من {{org.name}} استشارة صحية عن بُعد."),
      box("agree_terms", "قرأت شروط التسجيل أعلاه وأوافق عليها."),
      box(
        "contact_consent",
        "أوافق على أن يتواصل معي طبيبي وغيره من موظفي {{org.name}} عبر الرسائل النصية القصيرة أو تطبيق مراسلة مثل تيليجرام بشأن رعايتي، بما في ذلك نتائج الفحوصات والوصفات الطبية والمواعيد والفواتير.",
      ),
    ],
    privacy: `# إشعار الخصوصية للمرضى

يوضح هذا الإشعار ما يفعله فريق {{org.name}} بمعلوماتك.

## المعلومات التي نجمعها

- اسمك وتاريخ ميلادك ورقم هاتفك ومدينتك وبلدك.
- معلوماتك الصحية: أعراضك وأدويتك وحساسيتك وملاحظات فريق الرعاية، والصور أو الرسائل الصوتية التي ترسلها.
- رسائلك مع فريق الرعاية.

## لماذا نستخدمها

- لتقديم الرعاية الطبية لك ومتابعتك.
- للتواصل معك بشأن رعايتك.
- للاحتفاظ بسجل للرعاية التي تلقيتها.

## من يمكنه رؤيتها

لا يرى معلوماتك إلا موظفو {{org.name}} الذين يقدمون لك الرعاية. قد نشاركها مع منظمات أخرى تساعد في رعايتك أو توفر الدواء، كما هو موضح في شروط التسجيل. نحن لا نبيع معلوماتك.

## كيف نحفظها

تُخزَّن معلوماتك على خوادم يديرها فريق {{org.name}}. الوصول إليها محمي ومقتصر على الموظفين الذين يحتاجون إليها.

## حقوقك

يمكنك أن تطلب الاطلاع على معلوماتك أو تصحيحها أو حذفها. قد يلزم الاحتفاظ ببعض المعلومات كسجل طبي.

${contact("للتواصل")}`,
  },

  Farsi: {
    agreement: `# شرایط ثبت‌نام بیمار

با ثبت‌نام در {{org.name}}، با موارد زیر موافقت می‌کنید:

- اطلاعات شما با اعضای {{org.name}} و کادر پزشکی دارای مجوز آن به اشتراک گذاشته می‌شود تا بتوانند از شما مراقبت کنند.
- ممکن است اطلاعات شما به انجمن‌ها یا سازمان‌های غیردولتی دیگری منتقل شود که می‌توانند به درخواست شما کمک کنند یا در صورت نیاز دارو تهیه کنند.
- کارکنان {{org.name}} ممکن است از طریق پیامک یا برنامه‌های پیام‌رسان مانند تلگرام درباره مراقبت شما، از جمله نتایج آزمایش، نسخه‌ها و نوبت‌ها، با شما تماس بگیرند.

## سؤالات

با {{org.name}} از طریق {{org.email}} تماس بگیرید.
`,
    checkboxes: [
      box("declare_true", "اعلام می‌کنم که اطلاعاتی که در این فرم داده‌ام درست است."),
      box("request_services", "از {{org.name}} یک مشاوره پزشکی از راه دور درخواست می‌کنم."),
      box("agree_terms", "شرایط ثبت‌نام بالا را خوانده‌ام و با آن موافقم."),
      box(
        "contact_consent",
        "موافقم که پزشک من و سایر کارکنان {{org.name}} از طریق پیامک یا یک برنامه پیام‌رسان مانند تلگرام درباره مراقبت من، از جمله نتایج آزمایش، نسخه‌ها، نوبت‌ها و صورتحساب، با من تماس بگیرند.",
      ),
    ],
    privacy: `# اطلاعیه حریم خصوصی برای بیماران

این اطلاعیه توضیح می‌دهد که {{org.name}} با اطلاعات شما چه می‌کند.

## چه اطلاعاتی جمع‌آوری می‌کنیم

- نام، تاریخ تولد، شماره تلفن، شهر و کشور شما.
- اطلاعات سلامت شما: علائم، داروها، حساسیت‌ها، یادداشت‌های تیم مراقبت، و عکس‌ها یا پیام‌های صوتی که ارسال می‌کنید.
- پیام‌های شما با تیم مراقبت.

## چرا از آن استفاده می‌کنیم

- برای ارائه مراقبت پزشکی و پیگیری وضعیت شما.
- برای تماس با شما درباره مراقبتتان.
- برای نگهداری سابقه مراقبتی که دریافت کرده‌اید.

## چه کسی می‌تواند آن را ببیند

فقط کارکنانی از {{org.name}} که از شما مراقبت می‌کنند اطلاعات شما را می‌بینند. ممکن است آن را، همان‌طور که در شرایط ثبت‌نام آمده است، با سازمان‌های دیگری که در مراقبت از شما کمک می‌کنند یا دارو تهیه می‌کنند به اشتراک بگذاریم. ما اطلاعات شما را نمی‌فروشیم.

## چگونه نگهداری می‌شود

اطلاعات شما روی سرورهایی که تحت کنترل {{org.name}} هستند ذخیره می‌شود. دسترسی به آن محافظت شده و فقط به کارکنانی که به آن نیاز دارند محدود است.

## حقوق شما

می‌توانید درخواست کنید اطلاعات خود را ببینید، اصلاح کنید یا حذف کنید. ممکن است لازم باشد برخی اطلاعات به عنوان سابقه پزشکی نگهداری شود.

${contact("تماس")}`,
  },

  Pashto: {
    agreement: `# د ناروغ د نوم لیکنې شرایط

د {{org.name}} سره د نوم لیکنې په کولو سره، تاسو له لاندې سره موافق یاست:

- ستاسو معلومات به د {{org.name}} له غړو او د هغې له جواز لرونکو طبي کارکوونکو سره شریک شي، ترڅو ستاسو پاملرنه وکړي.
- ستاسو معلومات ممکن نورو ټولنو یا غیر دولتي سازمانونو ته ولېږدول شي چې ستاسو په غوښتنه کې مرسته کولی شي یا د اړتیا په وخت کې درمل برابرولی شي.
- د {{org.name}} کارکوونکي ممکن تاسو سره د SMS یا د پیغام رسولو اپلیکیشنونو لکه ټلګرام له لارې ستاسو د پاملرنې په اړه اړیکه ونیسي، په شمول د ازموینو پایلې، نسخې او ملاقاتونه.

## پوښتنې

له {{org.name}} سره په {{org.email}} اړیکه ونیسئ.
`,
    checkboxes: [
      box("declare_true", "زه اعلان کوم چې ما په دې فورمه کې کوم معلومات ورکړي هغه ریښتیا دي."),
      box("request_services", "زه له {{org.name}} څخه د لیرې روغتیا مشورې غوښتنه کوم."),
      box("agree_terms", "ما پورته د نوم لیکنې شرایط لوستي او ورسره موافق یم."),
      box(
        "contact_consent",
        "زه موافق یم چې زما ډاکټر او د {{org.name}} نور کارکوونکي له ما سره د SMS یا د پیغام رسولو اپلیکیشن لکه ټلګرام له لارې زما د پاملرنې په اړه اړیکه ونیسي، په شمول د ازموینو پایلې، نسخې، ملاقاتونه او بلونه.",
      ),
    ],
    privacy: `# د ناروغانو لپاره د محرمیت خبرتیا

دا خبرتیا تشریح کوي چې {{org.name}} ستاسو له معلوماتو سره څه کوي.

## موږ کوم معلومات راټولوو

- ستاسو نوم، د زیږیدو نیټه، د تلیفون شمېره، ښار او هېواد.
- ستاسو روغتیايي معلومات: نښې نښانې، درمل، الرژي، د پاملرنې ټیم یادښتونه، او هغه انځورونه یا غږیز پیغامونه چې تاسو یې لېږئ.
- د پاملرنې له ټیم سره ستاسو پیغامونه.

## ولې یې کاروو

- تاسو ته د طبي پاملرنې او تعقیب لپاره.
- ستاسو د پاملرنې په اړه له تاسو سره د اړیکې لپاره.
- د هغې پاملرنې د ریکارډ ساتلو لپاره چې تاسو ترلاسه کړې.

## څوک یې لیدلی شي

یوازې د {{org.name}} هغه کارکوونکي چې ستاسو پاملرنه کوي ستاسو معلومات لیدلی شي. موږ ممکن دا له نورو سازمانونو سره شریک کړو چې ستاسو په پاملرنه کې مرسته کوي یا درمل برابروي، لکه څنګه چې د نوم لیکنې په شرایطو کې ویل شوي. موږ ستاسو معلومات نه پلورو.

## څنګه ساتل کېږي

ستاسو معلومات په هغو سرورونو کې ساتل کېږي چې د {{org.name}} تر کنټرول لاندې دي. لاسرسی ورته خوندي دی او یوازې هغو کارکوونکو ته محدود دی چې ورته اړتیا لري.

## ستاسو حقونه

تاسو کولی شئ وغواړئ چې خپل معلومات وګورئ، سم یې کړئ یا یې ړنګ کړئ. ځینې معلومات ممکن د طبي ریکارډ په توګه وساتل شي.

${contact("اړیکه")}`,
  },

  Turkish: {
    agreement: `# Hasta kayıt koşulları

{{org.name}} kuruluşuna kaydolarak aşağıdakileri kabul etmiş olursunuz:

- Bilgileriniz, size bakım verebilmeleri için {{org.name}} kuruluşunun üyeleri ve lisanslı sağlık personeliyle paylaşılır.
- Bilgileriniz, talebinize yardımcı olabilecek veya gerektiğinde ilaç sağlayabilecek diğer derneklere veya sivil toplum kuruluşlarına aktarılabilir.
- {{org.name}} kuruluşu ve personeli, bakımınızla ilgili olarak (test sonuçları, reçeteler ve randevular dahil) sizinle SMS veya Telegram gibi mesajlaşma uygulamaları aracılığıyla iletişime geçebilir.

## Sorular

{{org.name}} kuruluşuna {{org.email}} adresinden ulaşabilirsiniz.
`,
    checkboxes: [
      box("declare_true", "Bu formda verdiğim bilgilerin doğru olduğunu beyan ederim."),
      box("request_services", "{{org.name}} kuruluşundan uzaktan sağlık danışmanlığı talep ediyorum."),
      box("agree_terms", "Yukarıdaki kayıt koşullarını okudum ve kabul ediyorum."),
      box(
        "contact_consent",
        "Doktorumun ve {{org.name}} kuruluşundaki diğer personelin, bakımımla ilgili olarak (test sonuçları, reçeteler, randevular ve faturalandırma dahil) benimle SMS veya Telegram gibi bir mesajlaşma uygulaması aracılığıyla iletişime geçmesini kabul ediyorum.",
      ),
    ],
    privacy: `# Hastalar için gizlilik bildirimi

Bu bildirim, {{org.name}} kuruluşunun bilgilerinizle ne yaptığını açıklar.

## Topladığımız bilgiler

- Adınız, doğum tarihiniz, telefon numaranız, şehriniz ve ülkeniz.
- Sağlık bilgileriniz: belirtileriniz, ilaçlarınız, alerjileriniz, bakım ekibinin notları ve gönderdiğiniz fotoğraflar veya sesli mesajlar.
- Bakım ekibiyle yazışmalarınız.

## Neden kullanıyoruz

- Size tıbbi bakım vermek ve durumunuzu takip etmek için.
- Bakımınızla ilgili olarak sizinle iletişime geçmek için.
- Aldığınız bakımın kaydını tutmak için.

## Kimler görebilir

Bilgilerinizi yalnızca size bakım veren {{org.name}} personeli görebilir. Kayıt koşullarında belirtildiği gibi, bakımınıza yardımcı olan veya ilaç sağlayan diğer kuruluşlarla paylaşabiliriz. Bilgilerinizi satmayız.

## Nasıl saklanır

Bilgileriniz {{org.name}} kuruluşunun kontrolündeki sunucularda saklanır. Erişim korunur ve yalnızca ihtiyaç duyan personelle sınırlıdır.

## Haklarınız

Bilgilerinizi görmeyi, düzeltilmesini veya silinmesini isteyebilirsiniz. Bazı bilgilerin tıbbi kayıt olarak saklanması gerekebilir.

${contact("İletişim")}`,
  },

  Urdu: {
    agreement: `# مریض کی رجسٹریشن کی شرائط

{{org.name}} کے ساتھ رجسٹر ہو کر آپ درج ذیل سے اتفاق کرتے ہیں:

- آپ کی معلومات {{org.name}} کے اراکین اور اس کے لائسنس یافتہ طبی عملے کے ساتھ شیئر کی جائیں گی تاکہ وہ آپ کی دیکھ بھال کر سکیں۔
- آپ کی معلومات دیگر انجمنوں یا غیر سرکاری تنظیموں کو منتقل کی جا سکتی ہیں جو آپ کی درخواست میں مدد کر سکیں یا ضرورت پڑنے پر دوا فراہم کر سکیں۔
- {{org.name}} کا عملہ آپ کی دیکھ بھال کے بارے میں، بشمول ٹیسٹ کے نتائج، نسخے اور اپائنٹمنٹس، SMS یا ٹیلیگرام جیسی میسجنگ ایپس کے ذریعے آپ سے رابطہ کر سکتا ہے۔

## سوالات

{{org.name}} سے {{org.email}} پر رابطہ کریں۔
`,
    checkboxes: [
      box("declare_true", "میں تصدیق کرتا/کرتی ہوں کہ اس فارم میں دی گئی معلومات درست ہیں۔"),
      box("request_services", "میں {{org.name}} سے دور سے طبی مشاورت کی درخواست کر رہا/رہی ہوں۔"),
      box("agree_terms", "میں نے اوپر دی گئی رجسٹریشن کی شرائط پڑھ لی ہیں اور ان سے اتفاق کرتا/کرتی ہوں۔"),
      box(
        "contact_consent",
        "میں اتفاق کرتا/کرتی ہوں کہ میرا ڈاکٹر اور {{org.name}} کا دیگر عملہ میری دیکھ بھال کے بارے میں، بشمول ٹیسٹ کے نتائج، نسخے، اپائنٹمنٹس اور بلنگ، SMS یا ٹیلیگرام جیسی میسجنگ ایپ کے ذریعے مجھ سے رابطہ کر سکتا ہے۔",
      ),
    ],
    privacy: `# مریضوں کے لیے رازداری کا نوٹس

یہ نوٹس بتاتا ہے کہ {{org.name}} آپ کی معلومات کے ساتھ کیا کرتا ہے۔

## ہم کون سی معلومات جمع کرتے ہیں

- آپ کا نام، تاریخ پیدائش، فون نمبر، شہر اور ملک۔
- آپ کی صحت کی معلومات: علامات، ادویات، الرجی، نگہداشت ٹیم کے نوٹس، اور آپ کی بھیجی گئی تصاویر یا صوتی پیغامات۔
- نگہداشت ٹیم کے ساتھ آپ کے پیغامات۔

## ہم اسے کیوں استعمال کرتے ہیں

- آپ کو طبی دیکھ بھال فراہم کرنے اور آپ کا فالو اپ کرنے کے لیے۔
- آپ کی دیکھ بھال کے بارے میں آپ سے رابطہ کرنے کے لیے۔
- آپ کو ملنے والی دیکھ بھال کا ریکارڈ رکھنے کے لیے۔

## اسے کون دیکھ سکتا ہے

آپ کی معلومات صرف {{org.name}} کا وہ عملہ دیکھ سکتا ہے جو آپ کی دیکھ بھال کرتا ہے۔ ہم اسے دیگر تنظیموں کے ساتھ شیئر کر سکتے ہیں جو آپ کی دیکھ بھال میں مدد کرتی ہیں یا دوا فراہم کرتی ہیں، جیسا کہ رجسٹریشن کی شرائط میں بیان کیا گیا ہے۔ ہم آپ کی معلومات فروخت نہیں کرتے۔

## اسے کیسے محفوظ رکھا جاتا ہے

آپ کی معلومات ان سرورز پر محفوظ کی جاتی ہیں جو {{org.name}} کے کنٹرول میں ہیں۔ رسائی محفوظ ہے اور صرف اس عملے تک محدود ہے جسے اس کی ضرورت ہے۔

## آپ کے حقوق

آپ اپنی معلومات دیکھنے، درست کرنے یا حذف کرنے کی درخواست کر سکتے ہیں۔ کچھ معلومات کو طبی ریکارڈ کے طور پر رکھنا ضروری ہو سکتا ہے۔

${contact("رابطہ")}`,
  },

  Spanish: {
    agreement: `# Condiciones de registro del paciente

Al registrarse con {{org.name}}, usted acepta lo siguiente:

- Su información se compartirá con los miembros de {{org.name}} y su personal médico con licencia, para que puedan atenderle.
- Su información puede transferirse a otras asociaciones u organizaciones no gubernamentales que puedan ayudar con su solicitud o proporcionar medicamentos cuando sea necesario.
- El personal de {{org.name}} puede contactarle por SMS o mediante aplicaciones de mensajería como Telegram sobre su atención, incluidos resultados de pruebas, recetas y citas.

## Preguntas

Contacte con {{org.name}} en {{org.email}}.
`,
    checkboxes: [
      box("declare_true", "Declaro que la información que he proporcionado en este formulario es verdadera."),
      box("request_services", "Solicito a {{org.name}} una consulta de salud a distancia."),
      box("agree_terms", "He leído las condiciones de registro anteriores y las acepto."),
      box(
        "contact_consent",
        "Acepto que mi médico y otros miembros del personal de {{org.name}} se comuniquen conmigo por SMS o mediante una aplicación de mensajería como Telegram sobre mi atención, incluidos resultados de pruebas, recetas, citas y facturación.",
      ),
    ],
    privacy: `# Aviso de privacidad para pacientes

Este aviso explica qué hace {{org.name}} con su información.

## Qué información recopilamos

- Su nombre, fecha de nacimiento, número de teléfono, ciudad y país.
- Su información de salud: síntomas, medicamentos, alergias, notas de su equipo de atención, y las fotos o mensajes de voz que envíe.
- Sus mensajes con el equipo de atención.

## Para qué la usamos

- Para darle atención médica y hacer seguimiento.
- Para contactarle sobre su atención.
- Para mantener un registro de la atención que ha recibido.

## Quién puede verla

Solo el personal de {{org.name}} que le atiende puede ver su información. Podemos compartirla con otras organizaciones que ayuden con su atención o proporcionen medicamentos, como se describe en las condiciones de registro. No vendemos su información.

## Cómo se guarda

Su información se guarda en servidores controlados por {{org.name}}. El acceso está protegido y limitado al personal que lo necesita.

## Sus derechos

Puede pedir ver su información, corregirla o eliminarla. Es posible que parte de la información deba conservarse como historial médico.

${contact("Contacto")}`,
  },

  French: {
    agreement: `# Conditions d'inscription du patient

En vous inscrivant auprès de {{org.name}}, vous acceptez ce qui suit :

- Vos informations seront partagées avec les membres de {{org.name}} et son personnel médical agréé, afin qu'ils puissent vous soigner.
- Vos informations peuvent être transmises à d'autres associations ou organisations non gouvernementales pouvant aider à répondre à votre demande ou fournir des médicaments si nécessaire.
- Le personnel de {{org.name}} peut vous contacter par SMS ou via des applications de messagerie comme Telegram au sujet de vos soins, y compris les résultats d'examens, les ordonnances et les rendez-vous.

## Questions

Contactez {{org.name}} à l'adresse {{org.email}}.
`,
    checkboxes: [
      box("declare_true", "Je déclare que les informations fournies dans ce formulaire sont exactes."),
      box("request_services", "Je demande à {{org.name}} une consultation de santé à distance."),
      box("agree_terms", "J'ai lu les conditions d'inscription ci-dessus et je les accepte."),
      box(
        "contact_consent",
        "J'accepte que mon médecin et d'autres membres du personnel de {{org.name}} me contactent par SMS ou via une application de messagerie comme Telegram au sujet de mes soins, y compris les résultats d'examens, les ordonnances, les rendez-vous et la facturation.",
      ),
    ],
    privacy: `# Avis de confidentialité pour les patients

Cet avis explique ce que {{org.name}} fait de vos informations.

## Informations collectées

- Vos nom, date de naissance, numéro de téléphone, ville et pays.
- Vos informations de santé : symptômes, médicaments, allergies, notes de votre équipe soignante, et les photos ou messages vocaux que vous envoyez.
- Vos messages avec l'équipe soignante.

## Pourquoi nous les utilisons

- Pour vous soigner et assurer votre suivi.
- Pour vous contacter au sujet de vos soins.
- Pour conserver une trace des soins reçus.

## Qui peut les voir

Seul le personnel de {{org.name}} qui vous soigne peut voir vos informations. Nous pouvons les partager avec d'autres organisations qui aident à vos soins ou fournissent des médicaments, comme décrit dans les conditions d'inscription. Nous ne vendons pas vos informations.

## Comment elles sont conservées

Vos informations sont stockées sur des serveurs contrôlés par {{org.name}}. L'accès est protégé et limité au personnel qui en a besoin.

## Vos droits

Vous pouvez demander à voir vos informations, à les corriger ou à les supprimer. Certaines informations peuvent devoir être conservées dans votre dossier médical.

${contact("Contact")}`,
  },

  // A machine draft (docs/features/languages, plan D15): no native speaker and no lawyer has
  // read it. Like the other translations it starts with "translation checked" off, and it is
  // offered only while PATIENT_DRAFT_LANGUAGES lists German.
  German: {
    agreement: `# Anmeldebedingungen für Patientinnen und Patienten

Mit Ihrer Anmeldung bei {{org.name}} erklären Sie sich mit Folgendem einverstanden:

- Ihre Daten werden an Mitglieder und zugelassenes medizinisches Personal von {{org.name}} weitergegeben, damit sie Sie behandeln können.
- Ihre Daten können an andere Vereine oder Nichtregierungsorganisationen weitergegeben werden, die bei Ihrem Anliegen helfen oder bei Bedarf Medikamente bereitstellen können.
- {{org.name}} und das Personal dürfen Sie per SMS oder über Messaging-Apps wie Telegram zu Ihrer Behandlung kontaktieren, einschließlich Untersuchungsergebnissen, Rezepten und Terminen.

## Fragen

Sie erreichen {{org.name}} unter {{org.email}}.
`,
    checkboxes: [
      box("declare_true", "Ich erkläre, dass meine Angaben in diesem Formular wahr sind."),
      box("request_services", "Ich bitte {{org.name}} um eine medizinische Beratung aus der Ferne."),
      box("agree_terms", "Ich habe die Anmeldebedingungen oben gelesen und stimme ihnen zu."),
      box(
        "contact_consent",
        "Ich willige ein, dass meine Ärztin oder mein Arzt und andere Mitarbeitende von {{org.name}} mich per SMS oder über eine Messaging-App wie Telegram zu meiner Behandlung kontaktieren dürfen, einschließlich Untersuchungsergebnissen, Rezepten, Terminen und Abrechnung.",
      ),
    ],
    privacy: `# Datenschutzhinweis für Patientinnen und Patienten

Dieser Hinweis erklärt, was {{org.name}} mit Ihren Daten macht.

## Welche Daten wir erheben

- Ihren Namen, Ihr Geburtsdatum, Ihre Telefonnummer, Ihre Stadt und Ihr Land.
- Ihre Gesundheitsdaten: Ihre Beschwerden, Erkrankungen und früheren Operationen, Erkrankungen in der Familie, Medikamente, Allergien, Notizen Ihres Behandlungsteams sowie Fotos oder Sprachnachrichten, die Sie senden.
- Ihre Nachrichten mit dem Behandlungsteam.

## Wofür wir sie verwenden

- Um Sie medizinisch zu behandeln und nachzubetreuen.
- Um Sie zu Ihrer Behandlung zu kontaktieren.
- Um die Behandlung zu dokumentieren, die Sie erhalten haben.

## Wer sie sehen kann

Nur das Personal von {{org.name}}, das Sie behandelt, kann Ihre Daten sehen. Wir können sie an andere Organisationen weitergeben, die bei Ihrer Behandlung helfen oder Medikamente bereitstellen, wie in den Anmeldebedingungen beschrieben. {{org.name}} kann Ihre Daten auch in ein anderes System für Patientenakten kopieren, das {{org.name}} betreibt, zum Beispiel OpenEMR. Wir verkaufen Ihre Daten nicht.

## Wie sie aufbewahrt werden

Ihre Daten werden auf Servern gespeichert, die {{org.name}} kontrolliert. Der Zugriff ist geschützt und auf das Personal beschränkt, das ihn braucht.

## Ihre Rechte

Sie können Auskunft über Ihre Daten verlangen. Sie können auch verlangen, dass Ihre Daten berichtigt oder gelöscht werden. Manche Daten müssen möglicherweise als Teil der Patientenakte aufbewahrt werden.

${contact("Kontakt")}`,
  },
};
