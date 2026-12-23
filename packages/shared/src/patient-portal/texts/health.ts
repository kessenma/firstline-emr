// packages/shared/src/patient-portal/texts/health.ts
//
// My health: allergies, medicines, problems (Phase 7, read only; Phase 9 adds changes).
// Placeholders: {reaction}; filled with fillText().
//
// English reviewed; the seven other languages were written without a native speaker and are
// unreviewed until one has read them (REVIEWED). Never call Telegram unsafe and claim nothing
// about safety (README → Privacy wording rules; texts.test.ts checks a word list).

import type { PatientLanguage } from "../../org/types";
import type { PortalTextEntry } from "./text";

export const TEXTS = {
  title: {
    English: "My health",
    Arabic: "صحتي",
    Farsi: "سلامت من",
    Pashto: "زما روغتیا",
    Turkish: "Sağlığım",
    Urdu: "میری صحت",
    Spanish: "Mi salud",
    French: "Ma santé",
  },
  intro: {
    English: "What your care team has written down about your health. If something is wrong or missing, tell your care team in a message.",
    Arabic: "ما دوّنه فريق رعايتك عن صحتك. إذا كان هناك خطأ أو شيء ناقص، أخبر فريق رعايتك في رسالة.",
    Farsi: "آنچه تیم مراقبت شما درباره سلامتتان نوشته است. اگر چیزی اشتباه است یا کم است، در یک پیام به تیم مراقبت خود بگویید.",
    Pashto: "هغه څه چې ستاسو د پاملرنې ټیم ستاسو د روغتیا په اړه لیکلي. که څه غلط وي یا پاتې وي، په یوه پیغام کې خپل د پاملرنې ټیم ته ووایاست.",
    Turkish: "Bakım ekibinizin sağlığınız hakkında yazdıkları. Yanlış ya da eksik bir şey varsa bakım ekibinize bir mesajla bildirin.",
    Urdu: "آپ کی نگہداشت ٹیم نے آپ کی صحت کے بارے میں جو لکھا ہے۔ اگر کچھ غلط ہو یا رہ گیا ہو تو پیغام میں اپنی نگہداشت ٹیم کو بتائیں۔",
    Spanish: "Lo que su equipo de atención ha anotado sobre su salud. Si algo está mal o falta, dígaselo a su equipo de atención en un mensaje.",
    French: "Ce que votre équipe de soins a noté sur votre santé. Si quelque chose est faux ou manque, dites-le à votre équipe de soins dans un message.",
  },
  allergiesHeading: {
    English: "Allergies",
    Arabic: "الحساسية",
    Farsi: "حساسیت‌ها",
    Pashto: "حساسیتونه",
    Turkish: "Alerjiler",
    Urdu: "الرجیز",
    Spanish: "Alergias",
    French: "Allergies",
  },
  allergiesEmpty: {
    English: "No allergies written down.",
    Arabic: "لا توجد حساسية مدوّنة.",
    Farsi: "هیچ حساسیتی ثبت نشده است.",
    Pashto: "هیڅ حساسیت نه دی لیکل شوی.",
    Turkish: "Yazılı alerji yok.",
    Urdu: "کوئی الرجی درج نہیں۔",
    Spanish: "No hay alergias anotadas.",
    French: "Aucune allergie notée.",
  },
  noKnownAllergies: {
    English: "No known allergies",
    Arabic: "لا توجد حساسية معروفة",
    Farsi: "حساسیت شناخته‌شده‌ای ندارد",
    Pashto: "هیڅ پېژندل شوی حساسیت نشته",
    Turkish: "Bilinen alerji yok",
    Urdu: "کوئی معلوم الرجی نہیں",
    Spanish: "Sin alergias conocidas",
    French: "Aucune allergie connue",
  },
  reactionLine: {
    English: "Reaction: {reaction}",
    Arabic: "رد الفعل: {reaction}",
    Farsi: "واکنش: {reaction}",
    Pashto: "غبرګون: {reaction}",
    Turkish: "Tepki: {reaction}",
    Urdu: "ردِعمل: {reaction}",
    Spanish: "Reacción: {reaction}",
    French: "Réaction : {reaction}",
  },
  medicinesHeading: {
    English: "Current medicines",
    Arabic: "الأدوية الحالية",
    Farsi: "داروهای فعلی",
    Pashto: "اوسني درمل",
    Turkish: "Kullandığım ilaçlar",
    Urdu: "موجودہ دوائیں",
    Spanish: "Medicamentos actuales",
    French: "Médicaments actuels",
  },
  medicinesEmpty: {
    English: "No medicines written down.",
    Arabic: "لا توجد أدوية مدوّنة.",
    Farsi: "هیچ دارویی ثبت نشده است.",
    Pashto: "هیڅ درمل نه دي لیکل شوي.",
    Turkish: "Yazılı ilaç yok.",
    Urdu: "کوئی دوا درج نہیں۔",
    Spanish: "No hay medicamentos anotados.",
    French: "Aucun médicament noté.",
  },
  problemsHeading: {
    English: "Health problems",
    Arabic: "المشكلات الصحية",
    Farsi: "مشکلات سلامت",
    Pashto: "روغتیايي ستونزې",
    Turkish: "Sağlık sorunları",
    Urdu: "صحت کے مسائل",
    Spanish: "Problemas de salud",
    French: "Problèmes de santé",
  },
  problemsEmpty: {
    English: "No health problems written down.",
    Arabic: "لا توجد مشكلات صحية مدوّنة.",
    Farsi: "هیچ مشکل سلامتی ثبت نشده است.",
    Pashto: "هیڅ روغتیايي ستونزه نه ده لیکل شوې.",
    Turkish: "Yazılı sağlık sorunu yok.",
    Urdu: "صحت کا کوئی مسئلہ درج نہیں۔",
    Spanish: "No hay problemas de salud anotados.",
    French: "Aucun problème de santé noté.",
  },
  addedByYou: {
    English: "Added by you",
    Arabic: "أضفتَه أنت",
    Farsi: "افزوده شده توسط شما",
    Pashto: "تاسو زیات کړی",
    Turkish: "Sizin eklediğiniz",
    Urdu: "آپ نے شامل کیا",
    Spanish: "Añadido por usted",
    French: "Ajouté par vous",
  },
} satisfies Record<string, PortalTextEntry>;

export type HealthKey = keyof typeof TEXTS;

export const UNTRANSLATED: readonly HealthKey[] = [];

export const REVIEWED: readonly PatientLanguage[] = ["English"];
