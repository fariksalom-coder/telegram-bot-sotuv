const { Markup } = require("telegraf");

function createWatchVideoKeyboard(videoUrl) {
  return Markup.inlineKeyboard([
    Markup.button.url("Videoni ko'rish", videoUrl)
  ]);
}

function createGetPdfKeyboard() {
  return Markup.inlineKeyboard([
    Markup.button.callback("PDF olish", "get_pdf")
  ]);
}

function createContactKeyboard() {
  return Markup.keyboard([
    Markup.button.contactRequest("Telefon raqamini yuborish")
  ])
    .oneTime()
    .resize();
}

function createRemoveKeyboard() {
  return Markup.removeKeyboard();
}

function createAdminKeyboard() {
  return Markup.inlineKeyboard([
    [
      Markup.button.callback("Statistika", "admin_stats"),
      Markup.button.callback("Telefon Excel", "admin_phones")
    ],
    [
      Markup.button.callback("Users Excel", "admin_users_excel"),
      Markup.button.callback("Users JSON", "admin_users_json"),
      Markup.button.callback("Xabar yuborish", "admin_broadcast_prompt")
    ]
  ]);
}

function createUrlKeyboard(buttonText, buttonUrl) {
  if (!buttonText || !buttonUrl) {
    return undefined;
  }

  return Markup.inlineKeyboard([Markup.button.url(buttonText, buttonUrl)]);
}

function createBroadcastBuilderKeyboard(step) {
  if (step === "photo") {
    return Markup.inlineKeyboard([
      [
        Markup.button.callback("Rasmsiz davom etish", "admin_broadcast_skip_photo"),
        Markup.button.callback("Bekor qilish", "admin_broadcast_cancel")
      ]
    ]);
  }

  if (step === "button") {
    return Markup.inlineKeyboard([
      [
        Markup.button.callback("Tugmasiz yuborish", "admin_broadcast_skip_button"),
        Markup.button.callback("Bekor qilish", "admin_broadcast_cancel")
      ]
    ]);
  }

  if (step === "confirm") {
    return Markup.inlineKeyboard([
      [
        Markup.button.callback("Yuborish", "admin_broadcast_send_now"),
        Markup.button.callback("Bekor qilish", "admin_broadcast_cancel")
      ]
    ]);
  }

  return Markup.inlineKeyboard([
    [Markup.button.callback("Bekor qilish", "admin_broadcast_cancel")]
  ]);
}

module.exports = {
  createWatchVideoKeyboard,
  createGetPdfKeyboard,
  createContactKeyboard,
  createRemoveKeyboard,
  createAdminKeyboard,
  createUrlKeyboard,
  createBroadcastBuilderKeyboard
};
