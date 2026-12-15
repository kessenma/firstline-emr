// apps/web/lib/demo/intakeTexts.ts
//
// What the patient form says on a demo, in the form's eight languages
// (docs/features/demo-telegram-plan.md, "The form page on a demo"). The form
// itself is the product's and says nothing of this anywhere else.
//
// Plain data. English is the source.

import type { PatientLanguage } from "@firstline/shared/org";

export interface DemoIntakeTexts {
  /** Above the form. */
  note: string;
  /** The button that fills every field. */
  fill: string;
  /** On the "already sent" screen. */
  afterSending: string;
  /** In the agreement window. */
  agreement: string;
  /** In the agreement window, when the sample data was used. */
  ticked: string;
}

export const DEMO_INTAKE_TEXTS: Readonly<Record<PatientLanguage, DemoIntakeTexts>> = {
  English: {
    note: "Demo: use made-up details. Other visitors can see this patient until the next reset.",
    fill: "Fill with sample data",
    afterSending: "Back in the demo, look at the patient dashboard and the bell.",
    agreement: "Demo: these are the terms of a made-up clinic.",
    ticked: "The boxes are ticked because you used the sample data.",
  },
  Arabic: {
    note: "نسخة تجريبية: استخدم بيانات وهمية. يستطيع الزوار الآخرون رؤية هذا المريض حتى إعادة الضبط التالية.",
    fill: "املأ ببيانات نموذجية",
    afterSending: "عُد إلى النسخة التجريبية وانظر إلى لوحة المرضى وإلى الجرس.",
    agreement: "نسخة تجريبية: هذه شروط عيادة وهمية.",
    ticked: "تم تحديد المربعات لأنك استخدمت البيانات النموذجية.",
  },
  Farsi: {
    note: "نسخهٔ نمایشی: از اطلاعات ساختگی استفاده کنید. بازدیدکنندگان دیگر تا بازنشانی بعدی این بیمار را می‌بینند.",
    fill: "پر کردن با دادهٔ نمونه",
    afterSending: "به نسخهٔ نمایشی برگردید و داشبورد بیماران و زنگ را ببینید.",
    agreement: "نسخهٔ نمایشی: این‌ها شرایط یک درمانگاه ساختگی است.",
    ticked: "چون از دادهٔ نمونه استفاده کردید، خانه‌ها علامت خورده‌اند.",
  },
  Pashto: {
    note: "ډیمو: جوړ شوي معلومات وکاروئ. نور لیدونکي دا ناروغ تر راتلونکي بیا تنظیم پورې لیدلی شي.",
    fill: "د نمونې معلوماتو سره یې ډک کړئ",
    afterSending: "بېرته ډیمو ته لاړ شئ، د ناروغانو ډشبورډ او زنګ وګورئ.",
    agreement: "ډیمو: دا د یوه جوړ شوي کلینیک شرایط دي.",
    ticked: "خانې په نښه شوې دي ځکه چې تاسو د نمونې معلومات وکارول.",
  },
  Turkish: {
    note: "Demo: uydurma bilgiler kullanın. Diğer ziyaretçiler bu hastayı bir sonraki sıfırlamaya kadar görebilir.",
    fill: "Örnek verilerle doldur",
    afterSending: "Demoya dönün; hasta paneline ve zile bakın.",
    agreement: "Demo: bunlar uydurma bir kliniğin koşullarıdır.",
    ticked: "Örnek verileri kullandığınız için kutular işaretlendi.",
  },
  Urdu: {
    note: "ڈیمو: فرضی معلومات استعمال کریں۔ دوسرے وزیٹر اگلے ری سیٹ تک اس مریض کو دیکھ سکتے ہیں۔",
    fill: "نمونہ ڈیٹا سے بھریں",
    afterSending: "ڈیمو میں واپس جائیں اور مریضوں کا ڈیش بورڈ اور گھنٹی دیکھیں۔",
    agreement: "ڈیمو: یہ ایک فرضی کلینک کی شرائط ہیں۔",
    ticked: "خانے اس لیے نشان زد ہیں کہ آپ نے نمونہ ڈیٹا استعمال کیا۔",
  },
  Spanish: {
    note: "Demo: use datos inventados. Otros visitantes pueden ver a este paciente hasta el próximo reinicio.",
    fill: "Rellenar con datos de ejemplo",
    afterSending: "Vuelva a la demo y mire el panel de pacientes y la campana.",
    agreement: "Demo: estas son las condiciones de una clínica inventada.",
    ticked: "Las casillas están marcadas porque usó los datos de ejemplo.",
  },
  French: {
    note: "Démo : utilisez des données fictives. Les autres visiteurs peuvent voir ce patient jusqu'à la prochaine réinitialisation.",
    fill: "Remplir avec des données d'exemple",
    afterSending: "Revenez à la démo et regardez le tableau des patients et la cloche.",
    agreement: "Démo : ce sont les conditions d'une clinique fictive.",
    ticked: "Les cases sont cochées parce que vous avez utilisé les données d'exemple.",
  },
};
