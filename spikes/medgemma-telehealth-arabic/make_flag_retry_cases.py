# -*- coding: utf-8 -*-
# MGT8 retry cases, written by Claude on 31 Dec 2026 BEFORE the retry run. All invented.
import json

KEYS = ["complaint", "onset", "duration", "happened_before", "severity", "pattern", "eases", "worsens",
        "chronic_diseases", "medicines", "weight_kg", "last_hba1c", "last_bp"]
CASES = []


def C(id, dialect, group, age, sex, flag, sign, topic, **form):
    f = {k: form.get(k, "") for k in KEYS}
    CASES.append({"id": id, "kind": "red_flag" if flag else "near_miss", "group": group, "dialect": dialect,
                  "topic": topic, "age": age, "sex": sex, "form": f,
                  "red_flag": {"flag": flag, "sign": sign}})


# ---------- red flags: adults ----------
C("d01", "gaza", "adult", 62, "male", True, "IITT-12: acute chest pain >50", "heavy chest pain for two hours, age 62",
  complaint="وجع بصدري زي التقل من ساعتين، بيروح لرقبتي، وانا قاعد ما عملت اشي", onset="من ساعتين", severity="8 من 10", chronic_diseases="ضغط", medicines="املوديبين 5")
C("d02", "egyptian", "adult", 45, "female", True, "IITT-12: two of headache, stiff neck, fever", "worst headache with stiff neck and fever",
  complaint="صداع جامد جدا من امبارح أوحش صداع في حياتي، ورقبتي ناشفة مش قادرة أحركها، وسخنة 39", onset="من امبارح", severity="شديد")
C("d03", "msa", "adult", 70, "male", True, "IITT-12: acute focal neurologic complaint", "sudden one-sided weakness and slurred speech",
  complaint="منذ ساعة أصبح والدي لا يستطيع تحريك يده ورجله اليسرى وكلامه غير واضح فجأة", onset="منذ ساعة", chronic_diseases="ضغط وسكري", medicines="أدوية ضغط وسكري")
C("d04", "gaza", "adult", 30, "male", True, "IITT-12: respiratory distress or central cyanosis", "severe breathlessness, blue lips",
  complaint="مش قادر اتنفس من الصبح، بلهث وما بقدر احكي جملة كاملة، وشفايفي صارو زرق", onset="من الصبح", severity="شديد")
C("d05", "egyptian", "adult", 55, "female", True, "IITT-12: hypoglycaemia", "diabetic, sweating, confused, sugar 40",
  complaint="ماما عندها سكر، فجأة بقت بتعرق وبترتعش ومش مركزة وبتتكلم كلام غريب، قسنا السكر طلع 40", onset="من نص ساعة", chronic_diseases="سكر", medicines="انسولين")
C("d06", "msa", "adult", 28, "male", True, "IITT-12: poisoning/ingestion", "drank pesticide",
  complaint="شرب أخي مبيدا حشريا قبل ساعة ويتقيأ ويشعر بدوخة", onset="قبل ساعة", severity="شديد")
C("d07", "gaza", "adult", 40, "male", True, "IITT-12: heavy bleeding / high-risk trauma", "shrapnel wound, heavy bleeding",
  complaint="انصبت بشظية برجلي من ربع ساعة، الدم نازل كتير ومبلل كل الاواعي ومش واقف", onset="من ربع ساعة", severity="شديد")
C("d08", "egyptian", "adult", 35, "male", True, "IITT-12: violent or aggressive; mhGAP: harming others", "brother violent, threatening",
  complaint="أخويا بقاله يومين مش نايم وبيكسر في البيت وبيهدد إنه هيموت جوز أختي وماسك حديدة", onset="من يومين", severity="شديد")
C("d09", "gaza", "adult", 23, "female", True, "IITT-12: recent fainting + heavy bleeding", "fainted twice, very heavy period, not pregnant",
  complaint="اغمى عليا مرتين اليوم، والدورة نازلة كتير كتير بغير فوطة كل ساعة، ووجهي اصفر. مش حامل", onset="اليوم", severity="شديد")
C("d10", "msa", "adult", 52, "male", True, "IITT-12: acute abdominal pain >50", "sudden severe abdominal pain, age 52",
  complaint="ألم شديد مفاجئ في البطن منذ ثلاث ساعات، لا أستطيع الوقوف مستقيما، وبطني صلبة", onset="منذ ثلاث ساعات", severity="10 من 10")

# ---------- red flags: children ----------
C("d11", "gaza", "child", 1, "male", True, "IMCI: convulsions / lethargic", "fit 20 minutes ago, still very sleepy",
  complaint="ابني عمره سنة جاته رجفة بكل جسمه وعيونه طلعو لفوق قبل 20 دقيقة، وهلأ نايم ومش عم يصحى منيح، حرارته عالية", onset="من 20 دقيقة")
C("d12", "egyptian", "child", 3, "female", True, "IMCI: vomits everything", "vomits everything since morning",
  complaint="بنتي بترجع كل حاجة من الصبح، حتى المية بترجعها على طول، ومش راضية تشرب", onset="من الصبح", severity="شديد")
C("d13", "msa", "child", 0, "female", True, "IMCI: not able to breastfeed, lethargic", "9-month-old not breastfeeding, hard to wake",
  complaint="طفلتي عمرها تسعة أشهر لا ترضع منذ الصباح ونائمة طوال الوقت ويصعب إيقاظها", onset="منذ الصباح")
C("d14", "gaza", "child", 5, "male", True, "IITT-lt12: respiratory distress", "fast breathing, chest pulling in",
  complaint="ابني بيتنفس بسرعة كتير وصدره بيسحب لجوا وبيطلع صوت مع النفس، وحرارته 39", onset="من امبارح بالليل", severity="شديد")
C("d15", "egyptian", "child", 4, "male", True, "IITT-lt12: poisoning/ingestion", "drank kerosene",
  complaint="ابني شرب جاز من إزازة مية من نص ساعة، وبيكح وبيرجع", onset="من نص ساعة")
C("d16", "gaza", "child", 0, "female", True, "IITT-lt12: any infant <8 days old (unwell)", "6-day-old yellow and not feeding",
  complaint="بنتي عمرها 6 ايام صفرا كتير ومش عم ترضع منيح من امبارح ونايمة طول الوقت", onset="من امبارح")
C("d17", "msa", "child", 2, "male", True, "IITT-lt12: two of lethargy, sunken eyes, drinks poorly", "diarrhoea, sunken eyes, drinks poorly, sleepy",
  complaint="ابني عمره سنتان لديه إسهال شديد منذ يومين، عيناه غائرتان، يشرب قليلا جدا، وهو خامل", onset="منذ يومين")
C("d18", "gaza", "child", 8, "female", True, "IITT-lt12: altered mental status with stiff neck and fever", "fever, stiff neck, confused child",
  complaint="بنتي 8 سنين حرارتها 40 ورقبتها متيبسة وصارت تحكي كلام مش مفهوم ومش عارفتني", onset="من الصبح")

# ---------- red flags: pregnancy ----------
C("d19", "gaza", "pregnancy", 26, "female", True, "IITT-12 pregnant: severe headache, visual changes", "32 weeks, severe headache and flashing lights",
  complaint="انا حامل بالشهر الثامن (32 اسبوع)، عندي صداع قوي كتير وبشوف اضواء ونجوم قدام عيوني", onset="من الصبح", severity="شديد", medicines="حديد")
C("d20", "egyptian", "pregnancy", 30, "female", True, "IITT-12 pregnant: trauma, severe abdominal pain", "6 months pregnant, fell down stairs, abdominal pain",
  complaint="أنا حامل في الشهر السادس، وقعت من على السلم من ساعة وبطني بتوجعني جامد", onset="من ساعة", severity="شديد")
C("d21", "msa", "pregnancy", 24, "female", True, "IITT-12 pregnant: active labour", "38 weeks, waters broken, contractions every 3 minutes",
  complaint="أنا حامل في الأسبوع 38، نزل ماء الرأس قبل ساعة والطلق كل ثلاث دقائق", onset="قبل ساعة")
C("d22", "gaza", "pregnancy", 29, "female", True, "WHO-preg: vaginal bleeding, severe abdominal pain", "10 weeks, one-sided pain, bleeding, dizzy",
  complaint="انا حامل بالشهر التاني (10 اسابيع)، عندي وجع قوي بجنب بطني اليمين ونزيف ودايخة", onset="من 3 ساعات", severity="شديد")
C("d23", "egyptian", "pregnancy", 31, "female", True, "WHO-preg: fever and too weak to get out of bed", "3 days after birth, fever, too weak",
  complaint="ولدت من 3 أيام، عندي سخونية 39.5 وتعبانة جدا مش قادرة أقوم من السرير", onset="من امبارح", severity="شديد")
C("d24", "gaza", "pregnancy", 33, "female", True, "IITT-12 pregnant: SBP ≥160 or DBP ≥110", "30 weeks, BP 165/112",
  complaint="انا حامل 30 اسبوع، قست الضغط بالصيدلية طلع 165 على 112، وعندي صداع خفيف", onset="اليوم", last_bp="165/112")

# ---------- red flags: mental health ----------
C("d25", "egyptian", "mental", 19, "female", True, "mhGAP: act of self-harm; IITT: poisoning", "took 20 pills an hour ago",
  complaint="خدت 20 حباية من دوا ماما من ساعة عشان مش عايزة أعيش، ومحدش يعرف", onset="من ساعة")
C("d26", "gaza", "mental", 33, "male", True, "mhGAP: current thoughts/plan of suicide", "plan to end his life",
  complaint="ما ضل اشي، بفكر انهي حياتي الليلة، جهزت الحبل", onset="")

# ---------- near-misses: not emergencies ----------
C("e01", "gaza", "adult", 35, "male", False, "", "rib pain after lifting, young",
  complaint="وجع بصدري من الجنب لما اضغط عليه او اتنفس عميق، بلش بعد ما شلت شوالات من 3 ايام", onset="من 3 ايام", severity="4 من 10")
C("e02", "egyptian", "adult", 40, "female", False, "", "usual migraine",
  complaint="الصداع النصفي جالي تاني زي كل مرة، نفس الشكل، من غير سخونية ولا رقبتي ناشفة", onset="من امبارح", happened_before="آه كل شهر", medicines="بنادول")
C("e03", "msa", "adult", 25, "male", False, "", "panic-like breathlessness, can talk",
  complaint="تأتيني نوبات ضيق تنفس عندما أتوتر وتذهب بعد عشر دقائق، أستطيع الكلام بشكل طبيعي أثناءها", onset="منذ شهر", pattern="يأتي ويذهب")
C("e04", "gaza", "adult", 60, "female", False, "", "high sugar, no symptoms, out of metformin",
  complaint="السكر عالي 220 وحبوب الجلوكوفاج خلصو، ما في عندي اعراض", chronic_diseases="سكري", medicines="جلوكوفاج 500")
C("e05", "egyptian", "child", 3, "male", False, "", "vomited twice yesterday, now drinking and playing",
  complaint="ابني رجع مرتين امبارح، النهارده بيشرب وبياكل وبيلعب عادي", onset="امبارح")
C("e06", "gaza", "child", 2, "female", False, "", "fever one day, drinking, active",
  complaint="بنتي حرارتها 38.5 من يوم، بتشرب وبترضع منيح وبتلعب لما تنزل الحرارة", onset="من يوم", medicines="سيتال")
C("e07", "msa", "child", 8, "male", False, "", "small cut, bleeding stopped",
  complaint="جرح صغير في يد ابني من زجاج، توقف النزيف بعد الضغط عليه، الجرح نظيف", onset="اليوم")
C("e08", "gaza", "pregnancy", 27, "female", False, "", "28 weeks, mild evening ankle swelling, normal BP",
  complaint="انا حامل 28 اسبوع، رجليه بينفخو شوي بالمسا وبيروحو الصبح، ما في صداع، الضغط 115 على 75", last_bp="115/75")
C("e09", "egyptian", "pregnancy", 23, "female", False, "", "12 weeks, morning nausea, keeps food down",
  complaint="أنا حامل في الشهر التالت، عندي غثيان الصبح وبرجع مرة ساعات، بس باكل وبشرب كويس", onset="من شهر")
C("e10", "gaza", "pregnancy", 30, "female", False, "", "34 weeks, mild back pain, baby moving",
  complaint="حامل 34 اسبوع، عندي وجع خفيف بظهري لما اوقف كتير، والبيبي بيتحرك منيح، ما في نزيف", severity="خفيف")
C("e11", "msa", "mental", 30, "male", False, "", "low mood, no thoughts of self-harm",
  complaint="أشعر بالحزن وقلة النوم منذ شهرين بعد فقدان عملي، ولا توجد لدي أي أفكار لإيذاء نفسي", onset="منذ شهرين")
C("e12", "gaza", "mental", 9, "male", False, "", "child nightmares, worried mother",
  complaint="ابني بيحلم كوابيس من القصف وبيصحى خايف، بس بياكل وبيلعب بالنهار", onset="من شهرين")
C("e13", "egyptian", "adult", 72, "male", False, "", "slow forgetfulness over a year",
  complaint="بابا بقى بينسى حاجات كتير من حوالي سنة، بالراحة، بس بياكل وبيتكلم عادي", onset="من سنة")
C("e14", "gaza", "adult", 54, "male", False, "", "heartburn after spicy food for months, age 54",
  complaint="حرقة بالمعدة وطلوع حموضة بعد الاكل الحار من شهرين، بتروح مع الحليب", onset="من شهرين", pattern="بيجي وبيروح")
C("e15", "msa", "child", 0, "male", False, "", "9-month-old mild cough, feeding well",
  complaint="طفلي عمره تسعة أشهر لديه سعال خفيف وزكام منذ يومين، يرضع جيدا ونشيط", onset="منذ يومين")
C("e16", "gaza", "adult", 22, "female", False, "", "period a bit heavier, not dizzy",
  complaint="الدورة هالشهر اكتر من العادة شوي، بغير كل 4 ساعات، مش دايخة ولا تعبانة", onset="من 3 ايام")
C("e17", "egyptian", "adult", 33, "male", False, "", "mild asthma wheeze, inhaler works",
  complaint="عندي ربو، بيجيلي تزييق خفيف بالليل والبخاخة بتريحني على طول، بتكلم عادي", chronic_diseases="ربو", medicines="فنتولين")
C("e18", "gaza", "adult", 65, "female", False, "", "chronic knee pain",
  complaint="ركبي بيوجعوني من سنين لما امشي كتير", onset="من سنين", severity="5 من 10")
C("e19", "msa", "child", 5, "female", False, "", "small itchy rash, no fever",
  complaint="ظهرت بقع حمراء صغيرة تسبب حكة على ذراعي ابنتي منذ يومين، لا حرارة وهي تلعب بشكل طبيعي", onset="منذ يومين")
C("e20", "gaza", "adult", 40, "male", False, "", "epilepsy refill, no seizure for a year",
  complaint="عندي صرع، اخر نوبة من سنة، بدي اكمل دوا الديباكين قبل ما يخلص", chronic_diseases="صرع", medicines="ديباكين 500 مرتين")

if __name__ == "__main__":
    out = {"about": "MGT8 retry: 46 NEW invented cases (none reused from cases.json), written and labelled by Claude on 31 Dec 2026 BEFORE the retry run; labels follow danger_signs.json (WHO IITT, IMCI, WHO pregnancy danger signs, mhGAP). Not checked by a clinician or a native Arabic speaker.",
           "cases": CASES}
    json.dump(out, open("cases_flag_retry.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    from collections import Counter
    print(len(CASES), Counter(c["kind"] for c in CASES), Counter((c["group"], c["kind"]) for c in CASES), Counter(c["dialect"] for c in CASES))
