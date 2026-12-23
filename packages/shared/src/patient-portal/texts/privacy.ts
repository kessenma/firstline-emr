// packages/shared/src/patient-portal/texts/privacy.ts
//
// The privacy statement where patients choose or are moved to the portal
// (docs/features/patient-portal/README.md → Privacy wording rules, D10): who carries a message,
// who can read it, where it is kept. Never what might go wrong. `{clinic}` is the organization's
// name (getOrgDisplayName).
//
//   chooserInvite   a "Patient chooses" mission's invite and the message after registration
//   portalIntro     a portal mission's invite and the message after registration
//   whoCanRead      the portal's "Who can read my messages" (Me page)
//   telegramReply   the bot's answer when a portal patient writes in Telegram
//
// English reviewed; the seven other languages were written without a native speaker and are
// unreviewed until one has read them (REVIEWED).

import type { PatientLanguage } from "../../org/types";
import type { PortalTextEntry } from "./text";

export const TEXTS = {
  chooserInvite: {
    English:
      "You can talk with {clinic} here in Telegram or in {clinic}'s portal. Telegram carries messages in this chat, and Telegram can read them. Messages in the portal stay on {clinic}'s own server; Telegram only tells you when something is new.",
    Arabic:
      "يمكنك التواصل مع {clinic} هنا في تيليجرام أو في بوابة {clinic}. تيليجرام ينقل الرسائل في هذه المحادثة، ويمكن لتيليجرام قراءتها. تبقى الرسائل في البوابة على خادم {clinic} الخاص؛ ولا يخبرك تيليجرام إلا عندما يكون هناك شيء جديد.",
    Farsi:
      "می‌توانید با {clinic} اینجا در تلگرام یا در پورتال {clinic} گفتگو کنید. تلگرام پیام‌های این گفتگو را منتقل می‌کند و تلگرام می‌تواند آن‌ها را بخواند. پیام‌های پورتال روی سرور خود {clinic} می‌مانند؛ تلگرام فقط وقتی چیز تازه‌ای هست به شما خبر می‌دهد.",
    Pashto:
      "تاسو کولای شئ له {clinic} سره دلته په ټلګرام کې یا د {clinic} په پورټال کې خبرې وکړئ. ټلګرام په دې چټ کې پیغامونه لېږدوي، او ټلګرام یې لوستلی شي. په پورټال کې پیغامونه د {clinic} په خپل سرور پاتې کېږي؛ ټلګرام یوازې هغه وخت تاسو ته خبر درکوي چې کوم نوی شی وي.",
    Turkish:
      "{clinic} ile burada Telegram'da veya {clinic} portalında yazışabilirsiniz. Bu sohbetteki mesajları Telegram iletir ve Telegram bunları okuyabilir. Portaldaki mesajlar {clinic} kuruluşunun kendi sunucusunda kalır; Telegram yalnızca yeni bir şey olduğunda size haber verir.",
    Urdu:
      "آپ {clinic} سے یہاں ٹیلیگرام میں یا {clinic} کے پورٹل میں بات کر سکتے ہیں۔ اس چیٹ کے پیغامات ٹیلیگرام پہنچاتا ہے، اور ٹیلیگرام انہیں پڑھ سکتا ہے۔ پورٹل کے پیغامات {clinic} کے اپنے سرور پر رہتے ہیں؛ ٹیلیگرام صرف اس وقت بتاتا ہے جب کچھ نیا ہو۔",
    Spanish:
      "Puede hablar con {clinic} aquí en Telegram o en el portal de {clinic}. Telegram transmite los mensajes de este chat y Telegram puede leerlos. Los mensajes del portal se quedan en el propio servidor de {clinic}; Telegram solo le avisa cuando hay algo nuevo.",
    French:
      "Vous pouvez échanger avec {clinic} ici sur Telegram ou sur le portail de {clinic}. Telegram transmet les messages de cette conversation et Telegram peut les lire. Les messages du portail restent sur le serveur de {clinic} ; Telegram vous prévient seulement quand il y a du nouveau.",
  },
  portalIntro: {
    English:
      "{clinic} uses a patient portal for messages. Telegram carries messages in this chat and can read them; the portal keeps them on {clinic}'s own server. Tap below to open it.",
    Arabic:
      "تستخدم {clinic} بوابة للمرضى لتبادل الرسائل. تيليجرام ينقل الرسائل في هذه المحادثة ويمكنه قراءتها؛ أما البوابة فتحفظها على خادم {clinic} الخاص. اضغط أدناه لفتحها.",
    Farsi:
      "{clinic} برای پیام‌ها از پورتال بیمار استفاده می‌کند. تلگرام پیام‌های این گفتگو را منتقل می‌کند و می‌تواند آن‌ها را بخواند؛ پورتال آن‌ها را روی سرور خود {clinic} نگه می‌دارد. برای باز کردن آن، دکمهٔ زیر را بزنید.",
    Pashto:
      "{clinic} د پیغامونو لپاره د ناروغانو پورټال کاروي. ټلګرام په دې چټ کې پیغامونه لېږدوي او لوستلی یې شي؛ پورټال یې د {clinic} په خپل سرور ساتي. د پرانیستلو لپاره لاندې کېکاږئ.",
    Turkish:
      "{clinic} mesajlar için bir hasta portalı kullanıyor. Bu sohbetteki mesajları Telegram iletir ve okuyabilir; portal ise mesajları {clinic} kuruluşunun kendi sunucusunda tutar. Açmak için aşağıya dokunun.",
    Urdu:
      "{clinic} پیغامات کے لیے مریضوں کا پورٹل استعمال کرتا ہے۔ اس چیٹ کے پیغامات ٹیلیگرام پہنچاتا ہے اور انہیں پڑھ سکتا ہے؛ پورٹل انہیں {clinic} کے اپنے سرور پر رکھتا ہے۔ اسے کھولنے کے لیے نیچے ٹیپ کریں۔",
    Spanish:
      "{clinic} usa un portal de pacientes para los mensajes. Telegram transmite los mensajes de este chat y puede leerlos; el portal los guarda en el propio servidor de {clinic}. Toque abajo para abrirlo.",
    French:
      "{clinic} utilise un portail patient pour les messages. Telegram transmet les messages de cette conversation et peut les lire ; le portail les garde sur le serveur de {clinic}. Touchez ci-dessous pour l'ouvrir.",
  },
  whoCanRead: {
    English:
      "Your care team at {clinic}. Messages here stay on {clinic}'s server. Telegram only tells you something is new; it doesn't see what you write here.",
    Arabic:
      "فريق الرعاية الخاص بك في {clinic}. تبقى الرسائل هنا على خادم {clinic}. لا يخبرك تيليجرام إلا بأن هناك شيئًا جديدًا؛ ولا يرى ما تكتبه هنا.",
    Farsi:
      "تیم مراقبت شما در {clinic}. پیام‌های اینجا روی سرور {clinic} می‌مانند. تلگرام فقط خبر می‌دهد که چیز تازه‌ای هست؛ آنچه اینجا می‌نویسید را نمی‌بیند.",
    Pashto:
      "په {clinic} کې ستاسو د پاملرنې ټیم. دلته پیغامونه د {clinic} په سرور پاتې کېږي. ټلګرام یوازې خبر درکوي چې کوم نوی شی شته؛ هغه څه نه ویني چې تاسو یې دلته لیکئ.",
    Turkish:
      "{clinic} bakım ekibiniz. Buradaki mesajlar {clinic} sunucusunda kalır. Telegram yalnızca yeni bir şey olduğunu söyler; burada yazdıklarınızı görmez.",
    Urdu:
      "{clinic} میں آپ کی نگہداشت کی ٹیم۔ یہاں کے پیغامات {clinic} کے سرور پر رہتے ہیں۔ ٹیلیگرام صرف یہ بتاتا ہے کہ کچھ نیا ہے؛ آپ یہاں جو لکھتے ہیں وہ اسے نظر نہیں آتا۔",
    Spanish:
      "Su equipo de atención de {clinic}. Los mensajes de aquí se quedan en el servidor de {clinic}. Telegram solo le avisa de que hay algo nuevo; no ve lo que usted escribe aquí.",
    French:
      "Votre équipe soignante de {clinic}. Les messages d'ici restent sur le serveur de {clinic}. Telegram vous signale seulement qu'il y a du nouveau ; il ne voit pas ce que vous écrivez ici.",
  },
  telegramReply: {
    English:
      "Thank you, we got your message. {clinic} now uses the portal for messages: Telegram carries messages here and can read them. Please write to us in the portal.",
    Arabic:
      "شكرًا لك، لقد وصلتنا رسالتك. تستخدم {clinic} الآن البوابة لتبادل الرسائل: تيليجرام ينقل الرسائل هنا ويمكنه قراءتها. يُرجى مراسلتنا عبر البوابة.",
    Farsi:
      "سپاس، پیام شما به ما رسید. {clinic} اکنون برای پیام‌ها از پورتال استفاده می‌کند: تلگرام پیام‌های اینجا را منتقل می‌کند و می‌تواند آن‌ها را بخواند. لطفاً در پورتال برای ما بنویسید.",
    Pashto:
      "مننه، ستاسو پیغام موږ ته ورسېد. {clinic} اوس د پیغامونو لپاره پورټال کاروي: ټلګرام دلته پیغامونه لېږدوي او لوستلی یې شي. مهرباني وکړئ موږ ته په پورټال کې ولیکئ.",
    Turkish:
      "Teşekkürler, mesajınızı aldık. {clinic} artık mesajlar için portalı kullanıyor: buradaki mesajları Telegram iletir ve okuyabilir. Lütfen bize portaldan yazın.",
    Urdu:
      "شکریہ، ہمیں آپ کا پیغام مل گیا۔ {clinic} اب پیغامات کے لیے پورٹل استعمال کرتا ہے: یہاں کے پیغامات ٹیلیگرام پہنچاتا ہے اور انہیں پڑھ سکتا ہے۔ براہ کرم ہمیں پورٹل میں لکھیں۔",
    Spanish:
      "Gracias, hemos recibido su mensaje. {clinic} ahora usa el portal para los mensajes: Telegram transmite los mensajes de aquí y puede leerlos. Escríbanos en el portal, por favor.",
    French:
      "Merci, nous avons bien reçu votre message. {clinic} utilise désormais le portail pour les messages : Telegram transmet les messages d'ici et peut les lire. Merci de nous écrire sur le portail.",
  },
} satisfies Record<string, PortalTextEntry>;

export type PrivacyKey = keyof typeof TEXTS;

export const UNTRANSLATED: readonly PrivacyKey[] = [];

export const REVIEWED: readonly PatientLanguage[] = ["English"];
