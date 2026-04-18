function createStartMessage(firstName) {
  const safeName = (firstName || "Do'stim").trim();

  return `${safeName} assalomu alaykum 👋,

Sizga va'da qilingan video dars shu yerda👇

📌 Faqat 15 daqiqa vaqt ajrating

🎁 Oxirida sizga foydali material beriladi`;
}
const PDF_PROMPT_MESSAGE = "Tarqatma materialni olishni xohlaysizmi? Quyidagi tugmani bosing";
const ASK_PHONE_MESSAGE = "Iltimos, telefon raqamingizni quyidagi Telegram tugmasi orqali yuboring";
const PHONE_RECEIVED_MESSAGE = "Ajoyib! Mana sizning materiallaringiz";
const FOLLOW_UP_ONE_HOUR_MESSAGE = "Videoni ko'rib bo'ldingizmi? Unda muhim ma'lumot bor";
const FOLLOW_UP_TWENTY_FOUR_HOURS_MESSAGE = "Chegirma tez orada tugaydi, foydalanishga ulgurib qoling";
const INVALID_CONTACT_MESSAGE = "Iltimos, telefon raqamingizni quyidagi Telegram tugmasi orqali yuboring.";

module.exports = {
  createStartMessage,
  PDF_PROMPT_MESSAGE,
  ASK_PHONE_MESSAGE,
  PHONE_RECEIVED_MESSAGE,
  FOLLOW_UP_ONE_HOUR_MESSAGE,
  FOLLOW_UP_TWENTY_FOUR_HOURS_MESSAGE,
  INVALID_CONTACT_MESSAGE
};
