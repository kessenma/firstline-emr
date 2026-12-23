# Demo bot: texts in eight languages

Companion to [the demo Telegram plan](./demo-telegram-plan.md) (D17). These become
`apps/web/lib/demo/telegram/texts.ts` in Phase 0.

- **English is the source.** The other seven are machine translations, **not checked by a
  speaker**. Kyle, 15 Dec 2026: "It can be rough as this is just a prototype, but showing the
  multi language ability here is important to me." Pashto is the least certain.
- The languages are the product's own list (`packages/shared/src/constants/languages.ts`).
  Arabic, Farsi, Pashto and Urdu read right to left.
- `{minutes}` is the time to choose (10). `{limit}` is the message length limit (1000). Numbers
  stay in Western digits. `/stop` and links go on their own line.
- The `ended`, `archived`, `deleted` and `reset` texts say what happens to data. They follow
  archive shape i of the plan (D14). If Q14 is answered differently, the Archive sentences change
  in all eight languages, together with the code.
- The thank-you after the form is not here: it is the product's own text
  (`apps/web/utils/telegram/postRegistrationConfirmation.ts`).

## English

| Key | Text |
| --- | --- |
| `start` | Firstline demo bot. A demo session wants to connect to this chat.<br>If you connect, the demo server keeps this chat's id number and the text you send here. No name, no username, no phone number, no photo. Text only.<br>Tap the number you see in the demo. No number on your own screen? Tap Cancel. |
| `connected` | Connected. Here you are a made-up patient of the demo clinic. Don't send real medical or personal details. Send /stop to end and delete.<br>Next step: fill in the short patient form. Made-up details are fine, and the form has a sample button. |
| `wrong` | Wrong number. Not connected, nothing was kept. Start again from the demo. |
| `cancel` | Not connected. Nothing was kept. |
| `stranger` | This is the Firstline demo bot. To try it, open the demo, go to the patient dashboard and choose Start from Telegram. Nothing you send here is kept. |
| `expired` | This link has expired or was already used. Get a new one in the demo. |
| `already` | This Telegram chat is already connected to a demo session. Send /stop to end it first. |
| `media` | Text only in the demo. This was not downloaded or kept. |
| `slow` | Too many messages. Wait a minute. |
| `long` | Too long for the demo ({limit} characters). Not kept. |
| `nothing` | Nothing to stop: the demo server holds nothing about this chat. |
| `ended` | This demo connection has ended. Your Telegram id was removed from the demo server just now, so this bot can't write to you again.<br>Choose within {minutes} minutes:<br>Archive: the patient and this conversation stay in the demo until its next reset. Any visitor can read them. Nothing points to your Telegram.<br>Delete: they are removed now.<br>No choice: deleted. |
| `archived` | Archived until the demo's next reset. Nothing there points to your Telegram. |
| `deleted` | Deleted from the demo server: the patient and this conversation. Your Telegram id is removed too. The messages still show in this chat until you delete the chat in Telegram. |
| `reset` | The demo was reset. Your Telegram id, the patient and this conversation were deleted from the demo server. The messages still show in this chat until you delete the chat in Telegram. |
| `late` | Too late: it was already deleted. |
| Buttons | Cancel · Archive · Delete |

## Arabic (العربية)

| Key | Text |
| --- | --- |
| `start` | بوت Firstline التجريبي. جلسة تجريبية تريد الاتصال بهذه المحادثة.<br>إذا اتصلت، يحتفظ الخادم التجريبي برقم تعريف هذه المحادثة وبالنص الذي ترسله هنا. لا اسم، لا اسم مستخدم، لا رقم هاتف، لا صورة. نص فقط.<br>اضغط على الرقم الذي تراه في النسخة التجريبية. لا ترى رقمًا على شاشتك؟ اضغط «إلغاء». |
| `connected` | تم الاتصال. أنت هنا مريض وهمي في العيادة التجريبية. لا ترسل معلومات طبية أو شخصية حقيقية. أرسل /stop للإنهاء والحذف.<br>الخطوة التالية: املأ نموذج المريض القصير. تكفي بيانات وهمية، وفي النموذج زر لبيانات نموذجية. |
| `wrong` | الرقم غير صحيح. لم يتم الاتصال ولم يُحفظ شيء. ابدأ من جديد من النسخة التجريبية. |
| `cancel` | لم يتم الاتصال. لم يُحفظ شيء. |
| `stranger` | هذا بوت Firstline التجريبي. لتجربته، افتح النسخة التجريبية، انتقل إلى لوحة المرضى واختر «البدء من تيليغرام». لا يُحفظ أي شيء ترسله هنا. |
| `expired` | انتهت صلاحية هذا الرابط أو سبق استخدامه. احصل على رابط جديد من النسخة التجريبية. |
| `already` | هذه المحادثة متصلة بالفعل بجلسة تجريبية. أرسل /stop لإنهائها أولًا. |
| `media` | نص فقط في النسخة التجريبية. لم يتم تنزيل هذا أو حفظه. |
| `slow` | رسائل كثيرة جدًا. انتظر دقيقة. |
| `long` | طويلة جدًا للنسخة التجريبية ({limit} حرف). لم تُحفظ. |
| `nothing` | لا شيء لإيقافه: الخادم التجريبي لا يحتفظ بأي شيء عن هذه المحادثة. |
| `ended` | انتهى هذا الاتصال التجريبي. حُذف معرّف تيليغرام الخاص بك من الخادم التجريبي الآن، ولن يستطيع هذا البوت مراسلتك بعد الآن.<br>اختر خلال {minutes} دقائق:<br>أرشفة: يبقى المريض وهذه المحادثة في النسخة التجريبية حتى إعادة الضبط التالية. يستطيع أي زائر قراءتهما. لا شيء يشير إلى حسابك في تيليغرام.<br>حذف: يُحذفان الآن.<br>بدون اختيار: يُحذفان. |
| `archived` | تمت الأرشفة حتى إعادة الضبط التالية للنسخة التجريبية. لا شيء هناك يشير إلى حسابك في تيليغرام. |
| `deleted` | حُذف من الخادم التجريبي: المريض وهذه المحادثة. وحُذف معرّف تيليغرام الخاص بك أيضًا. تبقى الرسائل ظاهرة في هذه المحادثة حتى تحذف المحادثة في تيليغرام. |
| `reset` | أُعيد ضبط النسخة التجريبية. حُذف معرّف تيليغرام الخاص بك والمريض وهذه المحادثة من الخادم التجريبي. تبقى الرسائل ظاهرة في هذه المحادثة حتى تحذف المحادثة في تيليغرام. |
| `late` | فات الأوان: سبق حذفه. |
| Buttons | إلغاء · أرشفة · حذف |

## Farsi (فارسی)

| Key | Text |
| --- | --- |
| `start` | ربات آزمایشی Firstline. یک نشست آزمایشی می‌خواهد به این گفتگو وصل شود.<br>اگر وصل شوید، سرور آزمایشی شمارهٔ شناسهٔ این گفتگو و متنی را که اینجا می‌فرستید نگه می‌دارد. بدون نام، بدون نام کاربری، بدون شماره تلفن، بدون عکس. فقط متن.<br>روی عددی که در نسخهٔ آزمایشی می‌بینید بزنید. عددی روی صفحهٔ خودتان نمی‌بینید؟ «لغو» را بزنید. |
| `connected` | وصل شد. اینجا شما یک بیمار ساختگی در درمانگاه آزمایشی هستید. اطلاعات پزشکی یا شخصی واقعی نفرستید. برای پایان و حذف، /stop را بفرستید.<br>گام بعد: فرم کوتاه بیمار را پر کنید. اطلاعات ساختگی کافی است و فرم یک دکمهٔ نمونه دارد. |
| `wrong` | عدد اشتباه است. وصل نشد و چیزی نگه داشته نشد. از نسخهٔ آزمایشی دوباره شروع کنید. |
| `cancel` | وصل نشد. چیزی نگه داشته نشد. |
| `stranger` | این ربات آزمایشی Firstline است. برای امتحان، نسخهٔ آزمایشی را باز کنید، به داشبورد بیماران بروید و «شروع از تلگرام» را انتخاب کنید. هیچ چیزی که اینجا بفرستید نگه داشته نمی‌شود. |
| `expired` | این پیوند منقضی شده یا قبلاً استفاده شده است. از نسخهٔ آزمایشی پیوند تازه بگیرید. |
| `already` | این گفتگو هم‌اکنون به یک نشست آزمایشی وصل است. اول با /stop آن را پایان دهید. |
| `media` | در نسخهٔ آزمایشی فقط متن. این مورد دانلود یا نگه‌داری نشد. |
| `slow` | پیام‌ها خیلی زیاد است. یک دقیقه صبر کنید. |
| `long` | برای نسخهٔ آزمایشی خیلی طولانی است ({limit} نویسه). نگه داشته نشد. |
| `nothing` | چیزی برای توقف نیست: سرور آزمایشی چیزی دربارهٔ این گفتگو نگه نمی‌دارد. |
| `ended` | این اتصال آزمایشی پایان یافت. شناسهٔ تلگرام شما همین حالا از سرور آزمایشی حذف شد و این ربات دیگر نمی‌تواند به شما پیام بدهد.<br>ظرف {minutes} دقیقه انتخاب کنید:<br>بایگانی: بیمار و این گفتگو تا بازنشانی بعدی در نسخهٔ آزمایشی می‌مانند. هر بازدیدکننده‌ای می‌تواند آن‌ها را بخواند. چیزی به تلگرام شما اشاره نمی‌کند.<br>حذف: همین حالا حذف می‌شوند.<br>بدون انتخاب: حذف می‌شوند. |
| `archived` | تا بازنشانی بعدی نسخهٔ آزمایشی بایگانی شد. چیزی در آنجا به تلگرام شما اشاره نمی‌کند. |
| `deleted` | از سرور آزمایشی حذف شد: بیمار و این گفتگو. شناسهٔ تلگرام شما هم حذف شده است. پیام‌ها تا وقتی گفتگو را در تلگرام حذف نکنید در همین گفتگو دیده می‌شوند. |
| `reset` | نسخهٔ آزمایشی بازنشانی شد. شناسهٔ تلگرام شما، بیمار و این گفتگو از سرور آزمایشی حذف شدند. پیام‌ها تا وقتی گفتگو را در تلگرام حذف نکنید در همین گفتگو دیده می‌شوند. |
| `late` | دیر شد: قبلاً حذف شده است. |
| Buttons | لغو · بایگانی · حذف |

## Pashto (پښتو)

| Key | Text |
| --- | --- |
| `start` | د Firstline ازمایښتي بوټ. یوه ازمایښتي ناسته غواړي له دې خبرو اترو سره وصل شي.<br>که وصل شئ، ازمایښتي سرور د دې خبرو اترو د پېژند شمېره او هغه متن ساتي چې تاسو یې دلته لېږئ. نه نوم، نه کارن‌نوم، نه د تلیفون شمېره، نه عکس. یوازې متن.<br>پر هغه شمېره ټک وکړئ چې په ازمایښتي نسخه کې یې وینئ. پر خپله پرده شمېره نه وینئ؟ پر «لغوه» ټک وکړئ. |
| `connected` | وصل شو. دلته تاسو د ازمایښتي کلینیک یو جوړ شوی ناروغ یاست. رښتیني طبي یا شخصي معلومات مه لېږئ. د پای او ړنګولو لپاره /stop ولېږئ.<br>بل ګام: د ناروغ لنډه فورمه ډکه کړئ. جوړ شوي معلومات بسنه کوي او فورمه د نمونې تڼۍ لري. |
| `wrong` | شمېره ناسمه ده. وصل نه شو او هېڅ شی ونه ساتل شو. له ازمایښتي نسخې بیا پیل وکړئ. |
| `cancel` | وصل نه شو. هېڅ شی ونه ساتل شو. |
| `stranger` | دا د Firstline ازمایښتي بوټ دی. د ازمایلو لپاره ازمایښتي نسخه پرانیزئ، د ناروغانو ډشبورډ ته لاړ شئ او «له ټیلیګرام پیل» وټاکئ. هېڅ هغه څه چې دلته یې لېږئ نه ساتل کېږي. |
| `expired` | د دې لینک موده پای ته رسېدلې یا مخکې کارول شوی. له ازمایښتي نسخې نوی لینک واخلئ. |
| `already` | دا خبرې اترې لا دمخه له یوې ازمایښتي ناستې سره وصل دي. لومړی یې په /stop پای ته ورسوئ. |
| `media` | په ازمایښتي نسخه کې یوازې متن. دا نه ډاونلوډ شو او نه وساتل شو. |
| `slow` | پیغامونه ډېر زیات دي. یوه دقیقه صبر وکړئ. |
| `long` | د ازمایښتي نسخې لپاره ډېر اوږد دی ({limit} توري). ونه ساتل شو. |
| `nothing` | د درولو لپاره هېڅ نشته: ازمایښتي سرور د دې خبرو اترو په اړه هېڅ نه ساتي. |
| `ended` | دا ازمایښتي اړیکه پای ته ورسېده. ستاسو د ټیلیګرام پېژند همدا اوس له ازمایښتي سرور څخه لرې شو او دا بوټ نور تاسو ته پیغام نه شي لېږلی.<br>په {minutes} دقیقو کې وټاکئ:<br>ارشیف: ناروغ او دا خبرې اترې تر راتلونکي بیا تنظیم پورې په ازمایښتي نسخه کې پاتې کېږي. هر لیدونکی یې لوستلی شي. هېڅ شی ستاسو ټیلیګرام ته اشاره نه کوي.<br>ړنګول: همدا اوس ړنګېږي.<br>بې ټاکنې: ړنګېږي. |
| `archived` | د ازمایښتي نسخې تر راتلونکي بیا تنظیم پورې ارشیف شو. هلته هېڅ شی ستاسو ټیلیګرام ته اشاره نه کوي. |
| `deleted` | له ازمایښتي سرور څخه ړنګ شول: ناروغ او دا خبرې اترې. ستاسو د ټیلیګرام پېژند هم لرې شوی. پیغامونه په دې خبرو اترو کې تر هغه ښکاري چې تاسو خبرې اترې په ټیلیګرام کې ړنګې کړئ. |
| `reset` | ازمایښتي نسخه بیا تنظیم شوه. ستاسو د ټیلیګرام پېژند، ناروغ او دا خبرې اترې له ازمایښتي سرور څخه ړنګ شول. پیغامونه په دې خبرو اترو کې تر هغه ښکاري چې تاسو خبرې اترې په ټیلیګرام کې ړنګې کړئ. |
| `late` | ناوخته شو: لا دمخه ړنګ شوی. |
| Buttons | لغوه · ارشیف · ړنګول |

## Turkish (Türkçe)

| Key | Text |
| --- | --- |
| `start` | Firstline demo botu. Bir demo oturumu bu sohbete bağlanmak istiyor.<br>Bağlanırsanız demo sunucusu bu sohbetin kimlik numarasını ve buraya gönderdiğiniz metni saklar. Ad yok, kullanıcı adı yok, telefon numarası yok, fotoğraf yok. Yalnızca metin.<br>Demoda gördüğünüz sayıya dokunun. Kendi ekranınızda bir sayı görmüyor musunuz? İptal'e dokunun. |
| `connected` | Bağlandı. Burada demo kliniğinin uydurma bir hastasısınız. Gerçek tıbbi veya kişisel bilgi göndermeyin. Bitirmek ve silmek için /stop gönderin.<br>Sonraki adım: kısa hasta formunu doldurun. Uydurma bilgiler yeterlidir ve formda bir örnek düğmesi vardır. |
| `wrong` | Yanlış sayı. Bağlanılmadı, hiçbir şey saklanmadı. Demodan yeniden başlayın. |
| `cancel` | Bağlanılmadı. Hiçbir şey saklanmadı. |
| `stranger` | Bu, Firstline demo botudur. Denemek için demoyu açın, hasta panosuna gidin ve "Telegram'dan başla"yı seçin. Buraya gönderdiğiniz hiçbir şey saklanmaz. |
| `expired` | Bu bağlantının süresi doldu veya daha önce kullanıldı. Demodan yeni bir bağlantı alın. |
| `already` | Bu sohbet zaten bir demo oturumuna bağlı. Önce /stop göndererek bitirin. |
| `media` | Demoda yalnızca metin. Bu indirilmedi ve saklanmadı. |
| `slow` | Çok fazla mesaj. Bir dakika bekleyin. |
| `long` | Demo için çok uzun ({limit} karakter). Saklanmadı. |
| `nothing` | Durdurulacak bir şey yok: demo sunucusu bu sohbet hakkında hiçbir şey tutmuyor. |
| `ended` | Bu demo bağlantısı sona erdi. Telegram kimliğiniz az önce demo sunucusundan kaldırıldı; bu bot size artık yazamaz.<br>{minutes} dakika içinde seçin:<br>Arşivle: hasta ve bu konuşma, bir sonraki sıfırlamaya kadar demoda kalır. Her ziyaretçi okuyabilir. Hiçbir şey Telegram'ınıza işaret etmez.<br>Sil: şimdi kaldırılır.<br>Seçim yok: silinir. |
| `archived` | Demonun bir sonraki sıfırlamasına kadar arşivlendi. Orada hiçbir şey Telegram'ınıza işaret etmez. |
| `deleted` | Demo sunucusundan silindi: hasta ve bu konuşma. Telegram kimliğiniz de kaldırıldı. Sohbeti Telegram'da silene kadar mesajlar bu sohbette görünmeye devam eder. |
| `reset` | Demo sıfırlandı. Telegram kimliğiniz, hasta ve bu konuşma demo sunucusundan silindi. Sohbeti Telegram'da silene kadar mesajlar bu sohbette görünmeye devam eder. |
| `late` | Çok geç: zaten silinmişti. |
| Buttons | İptal · Arşivle · Sil |

## Urdu (اردو)

| Key | Text |
| --- | --- |
| `start` | Firstline ڈیمو بوٹ۔ ایک ڈیمو سیشن اس چیٹ سے جڑنا چاہتا ہے۔<br>اگر آپ جڑتے ہیں تو ڈیمو سرور اس چیٹ کا شناختی نمبر اور وہ متن محفوظ رکھتا ہے جو آپ یہاں بھیجتے ہیں۔ نہ نام، نہ یوزر نیم، نہ فون نمبر، نہ تصویر۔ صرف متن۔<br>جو نمبر آپ ڈیمو میں دیکھ رہے ہیں اس پر ٹیپ کریں۔ اپنی اسکرین پر کوئی نمبر نظر نہیں آ رہا؟ «منسوخ» پر ٹیپ کریں۔ |
| `connected` | جڑ گیا۔ یہاں آپ ڈیمو کلینک کے ایک فرضی مریض ہیں۔ اصلی طبی یا ذاتی معلومات نہ بھیجیں۔ ختم کرنے اور حذف کرنے کے لیے /stop بھیجیں۔<br>اگلا قدم: مریض کا مختصر فارم پُر کریں۔ فرضی معلومات کافی ہیں، اور فارم میں نمونے کا بٹن موجود ہے۔ |
| `wrong` | غلط نمبر۔ رابطہ نہیں ہوا اور کچھ محفوظ نہیں کیا گیا۔ ڈیمو سے دوبارہ شروع کریں۔ |
| `cancel` | رابطہ نہیں ہوا۔ کچھ محفوظ نہیں کیا گیا۔ |
| `stranger` | یہ Firstline ڈیمو بوٹ ہے۔ آزمانے کے لیے ڈیمو کھولیں، مریضوں کے ڈیش بورڈ پر جائیں اور «ٹیلیگرام سے شروع کریں» منتخب کریں۔ یہاں بھیجی گئی کوئی چیز محفوظ نہیں کی جاتی۔ |
| `expired` | اس لنک کی میعاد ختم ہو چکی ہے یا یہ پہلے استعمال ہو چکا ہے۔ ڈیمو سے نیا لنک حاصل کریں۔ |
| `already` | یہ چیٹ پہلے ہی ایک ڈیمو سیشن سے جڑی ہوئی ہے۔ پہلے /stop بھیج کر اسے ختم کریں۔ |
| `media` | ڈیمو میں صرف متن۔ یہ نہ ڈاؤن لوڈ کیا گیا اور نہ محفوظ کیا گیا۔ |
| `slow` | بہت زیادہ پیغامات۔ ایک منٹ انتظار کریں۔ |
| `long` | ڈیمو کے لیے بہت طویل ({limit} حروف)۔ محفوظ نہیں کیا گیا۔ |
| `nothing` | روکنے کے لیے کچھ نہیں: ڈیمو سرور اس چیٹ کے بارے میں کچھ نہیں رکھتا۔ |
| `ended` | یہ ڈیمو رابطہ ختم ہو گیا ہے۔ آپ کی ٹیلیگرام شناخت ابھی ڈیمو سرور سے ہٹا دی گئی ہے، اس لیے یہ بوٹ اب آپ کو پیغام نہیں بھیج سکتا۔<br>{minutes} منٹ کے اندر انتخاب کریں:<br>آرکائیو: مریض اور یہ گفتگو اگلے ری سیٹ تک ڈیمو میں رہتے ہیں۔ کوئی بھی وزیٹر انہیں پڑھ سکتا ہے۔ کوئی چیز آپ کے ٹیلیگرام کی طرف اشارہ نہیں کرتی۔<br>حذف: ابھی ہٹا دیے جاتے ہیں۔<br>کوئی انتخاب نہیں: حذف۔ |
| `archived` | ڈیمو کے اگلے ری سیٹ تک آرکائیو کر دیا گیا۔ وہاں کوئی چیز آپ کے ٹیلیگرام کی طرف اشارہ نہیں کرتی۔ |
| `deleted` | ڈیمو سرور سے حذف کر دیا گیا: مریض اور یہ گفتگو۔ آپ کی ٹیلیگرام شناخت بھی ہٹا دی گئی ہے۔ جب تک آپ ٹیلیگرام میں چیٹ حذف نہیں کرتے، پیغامات اس چیٹ میں نظر آتے رہیں گے۔ |
| `reset` | ڈیمو ری سیٹ ہو گیا۔ آپ کی ٹیلیگرام شناخت، مریض اور یہ گفتگو ڈیمو سرور سے حذف کر دی گئی ہیں۔ جب تک آپ ٹیلیگرام میں چیٹ حذف نہیں کرتے، پیغامات اس چیٹ میں نظر آتے رہیں گے۔ |
| `late` | بہت دیر ہو گئی: یہ پہلے ہی حذف ہو چکا تھا۔ |
| Buttons | منسوخ · آرکائیو · حذف |

## Spanish (Español)

| Key | Text |
| --- | --- |
| `start` | Bot de demostración de Firstline. Una sesión de la demo quiere conectarse a este chat.<br>Si se conecta, el servidor de la demo guarda el número de identificación de este chat y el texto que envíe aquí. Sin nombre, sin nombre de usuario, sin número de teléfono, sin foto. Solo texto.<br>Toque el número que ve en la demo. ¿No ve ningún número en su propia pantalla? Toque Cancelar. |
| `connected` | Conectado. Aquí usted es un paciente ficticio de la clínica de demostración. No envíe datos médicos ni personales reales. Envíe /stop para terminar y borrar.<br>Siguiente paso: rellene el formulario breve del paciente. Sirven datos inventados, y el formulario tiene un botón de ejemplo. |
| `wrong` | Número incorrecto. No se conectó y no se guardó nada. Empiece de nuevo desde la demo. |
| `cancel` | No se conectó. No se guardó nada. |
| `stranger` | Este es el bot de demostración de Firstline. Para probarlo, abra la demo, vaya al panel de pacientes y elija «Empezar desde Telegram». No se guarda nada de lo que envíe aquí. |
| `expired` | Este enlace ha caducado o ya se usó. Obtenga uno nuevo en la demo. |
| `already` | Este chat ya está conectado a una sesión de la demo. Envíe /stop para terminarla primero. |
| `media` | Solo texto en la demo. Esto no se descargó ni se guardó. |
| `slow` | Demasiados mensajes. Espere un minuto. |
| `long` | Demasiado largo para la demo ({limit} caracteres). No se guardó. |
| `nothing` | Nada que detener: el servidor de la demo no guarda nada sobre este chat. |
| `ended` | Esta conexión de la demo ha terminado. Su identificador de Telegram acaba de eliminarse del servidor de la demo, así que este bot ya no puede escribirle.<br>Elija en {minutes} minutos:<br>Archivar: el paciente y esta conversación se quedan en la demo hasta su próximo reinicio. Cualquier visitante puede leerlos. Nada apunta a su Telegram.<br>Borrar: se eliminan ahora.<br>Sin elección: se borran. |
| `archived` | Archivado hasta el próximo reinicio de la demo. Nada allí apunta a su Telegram. |
| `deleted` | Borrado del servidor de la demo: el paciente y esta conversación. Su identificador de Telegram también se eliminó. Los mensajes siguen viéndose en este chat hasta que usted borre el chat en Telegram. |
| `reset` | La demo se reinició. Su identificador de Telegram, el paciente y esta conversación se borraron del servidor de la demo. Los mensajes siguen viéndose en este chat hasta que usted borre el chat en Telegram. |
| `late` | Demasiado tarde: ya se había borrado. |
| Buttons | Cancelar · Archivar · Borrar |

## French (Français)

| Key | Text |
| --- | --- |
| `start` | Bot de démonstration Firstline. Une session de la démo veut se connecter à cette discussion.<br>Si vous vous connectez, le serveur de démo conserve le numéro d'identification de cette discussion et le texte que vous envoyez ici. Pas de nom, pas de nom d'utilisateur, pas de numéro de téléphone, pas de photo. Texte uniquement.<br>Touchez le nombre que vous voyez dans la démo. Aucun nombre sur votre propre écran ? Touchez Annuler. |
| `connected` | Connecté. Ici, vous êtes un patient fictif de la clinique de démonstration. N'envoyez pas de vraies informations médicales ou personnelles. Envoyez /stop pour terminer et supprimer.<br>Étape suivante : remplissez le court formulaire patient. Des informations inventées suffisent, et le formulaire a un bouton d'exemple. |
| `wrong` | Mauvais nombre. Pas de connexion, rien n'a été conservé. Recommencez depuis la démo. |
| `cancel` | Pas de connexion. Rien n'a été conservé. |
| `stranger` | Ceci est le bot de démonstration Firstline. Pour l'essayer, ouvrez la démo, allez au tableau de bord des patients et choisissez « Commencer depuis Telegram ». Rien de ce que vous envoyez ici n'est conservé. |
| `expired` | Ce lien a expiré ou a déjà été utilisé. Obtenez-en un nouveau dans la démo. |
| `already` | Cette discussion est déjà connectée à une session de la démo. Envoyez d'abord /stop pour y mettre fin. |
| `media` | Texte uniquement dans la démo. Ceci n'a été ni téléchargé ni conservé. |
| `slow` | Trop de messages. Attendez une minute. |
| `long` | Trop long pour la démo ({limit} caractères). Non conservé. |
| `nothing` | Rien à arrêter : le serveur de démo ne détient rien sur cette discussion. |
| `ended` | Cette connexion de démo est terminée. Votre identifiant Telegram vient d'être retiré du serveur de démo : ce bot ne peut plus vous écrire.<br>Choisissez dans les {minutes} minutes :<br>Archiver : le patient et cette conversation restent dans la démo jusqu'à sa prochaine réinitialisation. Tout visiteur peut les lire. Rien n'indique votre Telegram.<br>Supprimer : ils sont retirés maintenant.<br>Aucun choix : supprimés. |
| `archived` | Archivé jusqu'à la prochaine réinitialisation de la démo. Rien là-bas n'indique votre Telegram. |
| `deleted` | Supprimé du serveur de démo : le patient et cette conversation. Votre identifiant Telegram a aussi été retiré. Les messages restent visibles dans cette discussion jusqu'à ce que vous la supprimiez dans Telegram. |
| `reset` | La démo a été réinitialisée. Votre identifiant Telegram, le patient et cette conversation ont été supprimés du serveur de démo. Les messages restent visibles dans cette discussion jusqu'à ce que vous la supprimiez dans Telegram. |
| `late` | Trop tard : c'était déjà supprimé. |
| Buttons | Annuler · Archiver · Supprimer |
