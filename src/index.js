const fs = require("fs");
const fsPromises = require("fs/promises");
const path = require("path");
const { Telegraf, Input } = require("telegraf");

const config = require("./config");
const {
  isAdminUser,
  formatAdminStats,
  createPhonesExport,
  createUsersExport
} = require("./admin");
const {
  createStartMessage,
  PDF_PROMPT_MESSAGE,
  ASK_PHONE_MESSAGE,
  PHONE_RECEIVED_MESSAGE,
  FOLLOW_UP_ONE_HOUR_MESSAGE,
  FOLLOW_UP_TWENTY_FOUR_HOURS_MESSAGE,
  INVALID_CONTACT_MESSAGE
} = require("./messages");
const {
  createWatchVideoKeyboard,
  createGetPdfKeyboard,
  createContactKeyboard,
  createRemoveKeyboard,
  createAdminKeyboard,
  createUrlKeyboard,
  createBroadcastBuilderKeyboard
} = require("./keyboards");
const UserStore = require("./storage/userStore");
const ReminderScheduler = require("./utils/reminderScheduler");

const TWENTY_FIVE_MINUTES = 25 * 60 * 1000;
const ONE_HOUR = 60 * 60 * 1000;
const TWENTY_FOUR_HOURS = 24 * 60 * 60 * 1000;
const BROADCAST_DELAY_MS = 60;
const MATERIAL_FILES = [
  {
    fileName: "род и падежи.pdf",
    caption:
      "Bu material rod va padej mavzularini yaxshiroq tushunish hamda grammatikani mustahkamlash uchun."
  },
  {
    fileName: "Глаголы.pdf",
    caption:
      "Bu material fe'llarni o'rganib, grammatikani kuchaytirish va gaplarni to'g'ri tuzish uchun."
  },
  {
    fileName: "тексты для перевода.pdf",
    caption:
      "Bu material rus tilidan o'zbek tiliga tarjima qilish orqali so'z boyligini oshirish uchun."
  },
  {
    fileName: "таржима килиш учун гаплар.docx",
    caption:
      "Bu material o'zbek tilidan rus tiliga tarjima qilib, ko'proq amaliyot qilish uchun."
  }
];

if (!config.botToken) {
  throw new Error("BOT_TOKEN is missing. Add it to your .env file.");
}

if (!fs.existsSync(config.materialsDir)) {
  throw new Error(`Materials directory was not found: ${config.materialsDir}`);
}

const bot = new Telegraf(config.botToken);
const store = new UserStore(config.dataFilePath);
const scheduler = new ReminderScheduler();
const broadcastDrafts = new Map();
const publicAdminUsername = config.adminUsernames[0]
  ? `@${config.adminUsernames[0]}`
  : "@farmon_creator";

const BOT_DESCRIPTION = `Bu bot sizga rus tilida gapirishni boshlash uchun bepul video dars beradi.

📌 Faqat 15 daqiqada muhim bilimlarni oling
🎁 Oxirida maxsus material sizni kutmoqda

Admin: ${publicAdminUsername}`;

const BOT_SHORT_DESCRIPTION =
  "Rus tilida gapirishni boshlash uchun bepul video dars.";

async function sendReminder(userId, reminderKey, text, extra) {
  await bot.telegram.sendMessage(userId, text, extra);
  await store.markReminderSent(userId, reminderKey);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function syncBotProfile() {
  await bot.telegram.setMyDescription(BOT_DESCRIPTION);
  await bot.telegram.setMyShortDescription(BOT_SHORT_DESCRIPTION);

  if (!fs.existsSync(config.botLogoPath)) {
    console.warn(`Bot logo file was not found: ${config.botLogoPath}`);
    return;
  }

  try {
    const logoBuffer = await fsPromises.readFile(config.botLogoPath);
    const formData = new FormData();

    formData.set(
      "photo",
      JSON.stringify({
        type: "static",
        photo: "attach://bot_logo"
      })
    );
    formData.set(
      "bot_logo",
      new Blob([logoBuffer], { type: "image/jpeg" }),
      path.basename(config.botLogoPath)
    );

    const response = await fetch(
      `https://api.telegram.org/bot${config.botToken}/setMyProfilePhoto`,
      {
        method: "POST",
        body: formData
      }
    );
    const result = await response.json();

    if (!response.ok || !result.ok) {
      throw new Error(result.description || `HTTP ${response.status}`);
    }
  } catch (error) {
    // Profile photo sync is optional, so the bot should still start even if it fails.
    console.warn("Failed to sync bot profile photo:", error.message);
  }
}

async function getHandoutMaterials() {
  return MATERIAL_FILES
    .map((material) => ({
      filePath: path.join(config.materialsDir, material.fileName),
      caption: material.caption
    }))
    .filter((material) => fs.existsSync(material.filePath));
}

async function scheduleUserReminders(userId) {
  const now = Date.now();
  const reminders = [
    {
      key: "pdfPrompt",
      runAt: new Date(now + TWENTY_FIVE_MINUTES).toISOString(),
      task: () =>
        sendReminder(userId, "pdfPrompt", PDF_PROMPT_MESSAGE, createGetPdfKeyboard())
    },
    {
      key: "followup1h",
      runAt: new Date(now + ONE_HOUR).toISOString(),
      task: () => sendReminder(userId, "followup1h", FOLLOW_UP_ONE_HOUR_MESSAGE)
    },
    {
      key: "followup24h",
      runAt: new Date(now + TWENTY_FOUR_HOURS).toISOString(),
      task: () =>
        sendReminder(
          userId,
          "followup24h",
          FOLLOW_UP_TWENTY_FOUR_HOURS_MESSAGE
        )
    }
  ];

  for (const reminder of reminders) {
    await store.scheduleReminder(userId, reminder.key, reminder.runAt);
    scheduler.schedule({
      userId,
      reminderKey: reminder.key,
      runAt: reminder.runAt,
      task: reminder.task
    });
  }
}

function restoreScheduledReminders() {
  const users = store.getAllUsers();

  for (const user of users) {
    const reminders = user.reminders || {};

    for (const [reminderKey, reminderState] of Object.entries(reminders)) {
      if (!reminderState || !reminderState.scheduledFor || reminderState.sentAt) {
        continue;
      }

      const reminderHandlers = {
        pdfPrompt: () =>
          sendReminder(user.id, "pdfPrompt", PDF_PROMPT_MESSAGE, createGetPdfKeyboard()),
        followup1h: () =>
          sendReminder(user.id, "followup1h", FOLLOW_UP_ONE_HOUR_MESSAGE),
        followup24h: () =>
          sendReminder(
            user.id,
            "followup24h",
            FOLLOW_UP_TWENTY_FOUR_HOURS_MESSAGE
          )
      };

      const task = reminderHandlers[reminderKey];

      if (!task) {
        continue;
      }

      scheduler.schedule({
        userId: user.id,
        reminderKey,
        runAt: reminderState.scheduledFor,
        task
      });
    }
  }
}

async function ensureAdminAccess(ctx) {
  if (isAdminUser(ctx.from, config)) {
    return true;
  }

  await ctx.reply("Sizda admin panelga kirish uchun ruxsat yo'q.");
  return false;
}

function getBroadcastRecipients() {
  return [
    ...new Set(store.getAllUsers().map((user) => user.id).filter((id) => Number.isInteger(id)))
  ];
}

async function sendBroadcastMessage(userId, draft) {
  const replyMarkup = createUrlKeyboard(draft.buttonText, draft.buttonUrl)?.reply_markup;

  if (draft.photoFileId) {
    await bot.telegram.sendPhoto(userId, draft.photoFileId, {
      caption: draft.text,
      reply_markup: replyMarkup
    });
    return;
  }

  await bot.telegram.sendMessage(userId, draft.text, {
    reply_markup: replyMarkup
  });
}

async function broadcastDraft(draft) {
  const uniqueUserIds = getBroadcastRecipients();
  let sentCount = 0;
  let failedCount = 0;

  for (const userId of uniqueUserIds) {
    try {
      await sendBroadcastMessage(userId, draft);
      sentCount += 1;
    } catch (error) {
      failedCount += 1;
      console.warn(`Broadcast failed for user ${userId}:`, error.message);
    }

    await sleep(BROADCAST_DELAY_MS);
  }

  return {
    total: uniqueUserIds.length,
    sentCount,
    failedCount
  };
}

async function broadcastText(text) {
  const uniqueUserIds = [
    ...getBroadcastRecipients()
  ];
  let sentCount = 0;
  let failedCount = 0;

  for (const userId of uniqueUserIds) {
    try {
      await bot.telegram.sendMessage(userId, text);
      sentCount += 1;
    } catch (error) {
      failedCount += 1;
      console.warn(`Broadcast failed for user ${userId}:`, error.message);
    }

    await sleep(BROADCAST_DELAY_MS);
  }

  return {
    total: uniqueUserIds.length,
    sentCount,
    failedCount
  };
}

function setBroadcastDraft(adminId, draft) {
  broadcastDrafts.set(adminId, draft);
}

function getBroadcastDraft(adminId) {
  return broadcastDrafts.get(adminId) || null;
}

function clearBroadcastDraft(adminId) {
  broadcastDrafts.delete(adminId);
}

async function askForBroadcastPhoto(ctx) {
  setBroadcastDraft(ctx.from.id, {
    step: "waiting_photo",
    photoFileId: null,
    text: "",
    buttonText: "",
    buttonUrl: ""
  });

  await ctx.reply(
    "Rasm yuboring. Agar rasm kerak bo'lmasa, `Rasmsiz davom etish` tugmasini bosing.",
    {
      parse_mode: "Markdown",
      ...createBroadcastBuilderKeyboard("photo")
    }
  );
}

async function askForBroadcastText(ctx) {
  const currentDraft = getBroadcastDraft(ctx.from.id);

  if (!currentDraft) {
    return;
  }

  currentDraft.step = "waiting_text";
  setBroadcastDraft(ctx.from.id, currentDraft);

  await ctx.reply(
    "Endi rasm ostida ko'rinadigan matnni yuboring.",
    createBroadcastBuilderKeyboard("text")
  );
}

async function askForBroadcastButtonText(ctx) {
  const currentDraft = getBroadcastDraft(ctx.from.id);

  if (!currentDraft) {
    return;
  }

  currentDraft.step = "waiting_button_text";
  setBroadcastDraft(ctx.from.id, currentDraft);

  await ctx.reply(
    "Tugma matnini yuboring. Agar tugma kerak bo'lmasa, `Tugmasiz yuborish` tugmasini bosing.",
    {
      parse_mode: "Markdown",
      ...createBroadcastBuilderKeyboard("button")
    }
  );
}

async function askForBroadcastButtonUrl(ctx) {
  const currentDraft = getBroadcastDraft(ctx.from.id);

  if (!currentDraft) {
    return;
  }

  currentDraft.step = "waiting_button_url";
  setBroadcastDraft(ctx.from.id, currentDraft);

  await ctx.reply(
    "Endi tugma uchun havolani yuboring. Masalan: https://www.falarus.uz",
    createBroadcastBuilderKeyboard("text")
  );
}

async function showBroadcastPreview(ctx) {
  const currentDraft = getBroadcastDraft(ctx.from.id);

  if (!currentDraft) {
    return;
  }

  currentDraft.step = "ready_to_send";
  setBroadcastDraft(ctx.from.id, currentDraft);

  await ctx.reply("Mana preview. Hammasi to'g'ri bo'lsa, `Yuborish` tugmasini bosing.");

  const previewKeyboard =
    createUrlKeyboard(currentDraft.buttonText, currentDraft.buttonUrl) ||
    undefined;

  if (currentDraft.photoFileId) {
    await ctx.replyWithPhoto(currentDraft.photoFileId, {
      caption: currentDraft.text,
      ...(previewKeyboard || {})
    });
  } else {
    await ctx.reply(currentDraft.text, previewKeyboard);
  }

  await ctx.reply(
    "Tasdiqlash uchun quyidagi tugmadan foydalaning.",
    createBroadcastBuilderKeyboard("confirm")
  );
}

async function runBroadcastFlow(ctx, text) {
  const cleanedText = (text || "").trim();

  if (!cleanedText) {
    await ctx.reply("Yuborish uchun matn kiriting. Masalan: /broadcast Assalomu alaykum");
    return;
  }

  await ctx.reply("Xabar barcha foydalanuvchilarga yuborilmoqda...");
  const result = await broadcastText(cleanedText);

  await ctx.reply(
    [
      "Xabar yuborildi.",
      `Jami foydalanuvchilar: ${result.total}`,
      `Muvaffaqiyatli yuborildi: ${result.sentCount}`,
      `Yuborilmadi: ${result.failedCount}`
    ].join("\n")
  );
}

async function handleBroadcastDraftMessage(ctx) {
  const draft = getBroadcastDraft(ctx.from.id);

  if (!draft || !isAdminUser(ctx.from, config)) {
    return false;
  }

  if (draft.step === "waiting_photo") {
    if (!("photo" in ctx.message) || !ctx.message.photo?.length) {
      await ctx.reply(
        "Iltimos, rasm yuboring yoki `Rasmsiz davom etish` tugmasini bosing.",
        {
          parse_mode: "Markdown",
          ...createBroadcastBuilderKeyboard("photo")
        }
      );
      return true;
    }

    draft.photoFileId = ctx.message.photo[ctx.message.photo.length - 1].file_id;
    setBroadcastDraft(ctx.from.id, draft);
    await askForBroadcastText(ctx);
    return true;
  }

  if (!("text" in ctx.message)) {
    await ctx.reply("Bu bosqichda matn yuborish kerak.");
    return true;
  }

  if (draft.step === "waiting_text") {
    draft.text = ctx.message.text.trim();

    if (!draft.text) {
      await ctx.reply("Matn bo'sh bo'lmasligi kerak.");
      return true;
    }

    setBroadcastDraft(ctx.from.id, draft);
    await askForBroadcastButtonText(ctx);
    return true;
  }

  if (draft.step === "waiting_button_text") {
    draft.buttonText = ctx.message.text.trim();

    if (!draft.buttonText) {
      await ctx.reply("Tugma matni bo'sh bo'lmasligi kerak.");
      return true;
    }

    setBroadcastDraft(ctx.from.id, draft);
    await askForBroadcastButtonUrl(ctx);
    return true;
  }

  if (draft.step === "waiting_button_url") {
    const buttonUrl = ctx.message.text.trim();

    try {
      const parsedUrl = new URL(buttonUrl);

      if (!["http:", "https:"].includes(parsedUrl.protocol)) {
        throw new Error("Invalid protocol");
      }

      draft.buttonUrl = parsedUrl.toString();
      setBroadcastDraft(ctx.from.id, draft);
      await showBroadcastPreview(ctx);
    } catch (error) {
      await ctx.reply("Havola noto'g'ri. Iltimos, to'liq URL yuboring: https://example.com");
    }

    return true;
  }

  return false;
}

bot.start(async (ctx) => {
  await store.ensureUser(ctx.from);
  await store.recordVideoClick(ctx.from.id);
  // URL buttons do not send click events back to the bot,
  // so reminders are started when the user enters the funnel with /start.
  await scheduleUserReminders(ctx.from.id);

  await ctx.reply(
    createStartMessage(ctx.from.first_name),
    createWatchVideoKeyboard(config.videoUrl)
  );
});

bot.action("get_pdf", async (ctx) => {
  await ctx.answerCbQuery();

  await ctx.reply(ASK_PHONE_MESSAGE, createContactKeyboard());
});

bot.command("admin", async (ctx) => {
  if (!(await ensureAdminAccess(ctx))) {
    return;
  }

  await ctx.reply("Admin panelga xush kelibsiz.", createAdminKeyboard());
});

bot.command("broadcast", async (ctx) => {
  if (!(await ensureAdminAccess(ctx))) {
    return;
  }

  const messageText = ctx.message.text.replace(/^\/broadcast(@\w+)?\s*/i, "");
  await runBroadcastFlow(ctx, messageText);
});

bot.action("admin_stats", async (ctx) => {
  await ctx.answerCbQuery();

  if (!(await ensureAdminAccess(ctx))) {
    return;
  }

  await ctx.reply(formatAdminStats(store.getAllUsers()));
});

bot.action("admin_phones", async (ctx) => {
  await ctx.answerCbQuery();

  if (!(await ensureAdminAccess(ctx))) {
    return;
  }

  const users = store.getAllUsers();
  const usersWithPhone = users.filter((user) => user.phone);

  if (usersWithPhone.length === 0) {
    await ctx.reply("Hozircha telefon raqami qoldirilmagan.");
    return;
  }

  await ctx.replyWithDocument(createPhonesExport(users), {
    caption: "Telefon raqamlari Excel fayli"
  });
});

bot.action("admin_users_excel", async (ctx) => {
  await ctx.answerCbQuery();

  if (!(await ensureAdminAccess(ctx))) {
    return;
  }

  await ctx.replyWithDocument(createUsersExport(store.getAllUsers()), {
    caption: "Foydalanuvchilar Excel fayli"
  });
});

bot.action("admin_users_json", async (ctx) => {
  await ctx.answerCbQuery();

  if (!(await ensureAdminAccess(ctx))) {
    return;
  }

  await ctx.replyWithDocument(Input.fromLocalFile(config.dataFilePath), {
    caption: "Barcha foydalanuvchilar JSON fayli"
  });
});

bot.action("admin_broadcast_prompt", async (ctx) => {
  await ctx.answerCbQuery();

  if (!(await ensureAdminAccess(ctx))) {
    return;
  }

  await askForBroadcastPhoto(ctx);
});

bot.action("admin_broadcast_skip_photo", async (ctx) => {
  await ctx.answerCbQuery();

  if (!(await ensureAdminAccess(ctx))) {
    return;
  }

  const draft = getBroadcastDraft(ctx.from.id);

  if (!draft) {
    await ctx.reply("Yangi rassilka yaratish uchun `/admin` dan qayta boshlang.");
    return;
  }

  draft.photoFileId = null;
  setBroadcastDraft(ctx.from.id, draft);
  await askForBroadcastText(ctx);
});

bot.action("admin_broadcast_skip_button", async (ctx) => {
  await ctx.answerCbQuery();

  if (!(await ensureAdminAccess(ctx))) {
    return;
  }

  const draft = getBroadcastDraft(ctx.from.id);

  if (!draft) {
    await ctx.reply("Yangi rassilka yaratish uchun `/admin` dan qayta boshlang.");
    return;
  }

  draft.buttonText = "";
  draft.buttonUrl = "";
  setBroadcastDraft(ctx.from.id, draft);
  await showBroadcastPreview(ctx);
});

bot.action("admin_broadcast_send_now", async (ctx) => {
  await ctx.answerCbQuery();

  if (!(await ensureAdminAccess(ctx))) {
    return;
  }

  const draft = getBroadcastDraft(ctx.from.id);

  if (!draft || draft.step !== "ready_to_send") {
    await ctx.reply("Avval xabarni tayyorlab oling.");
    return;
  }

  await ctx.reply("Rassilka barcha foydalanuvchilarga yuborilmoqda...");
  const result = await broadcastDraft(draft);
  clearBroadcastDraft(ctx.from.id);

  await ctx.reply(
    [
      "Rassilka yakunlandi.",
      `Jami foydalanuvchilar: ${result.total}`,
      `Muvaffaqiyatli yuborildi: ${result.sentCount}`,
      `Yuborilmadi: ${result.failedCount}`
    ].join("\n")
  );
});

bot.action("admin_broadcast_cancel", async (ctx) => {
  await ctx.answerCbQuery();

  if (!(await ensureAdminAccess(ctx))) {
    return;
  }

  clearBroadcastDraft(ctx.from.id);
  await ctx.reply("Rassilka bekor qilindi.");
});

bot.on("contact", async (ctx) => {
  const contact = ctx.message.contact;

  if (contact.user_id && contact.user_id !== ctx.from.id) {
    await ctx.reply(INVALID_CONTACT_MESSAGE, createContactKeyboard());
    return;
  }

  await store.ensureUser(ctx.from);
  await store.savePhone(ctx.from.id, contact.phone_number);

  await ctx.reply(PHONE_RECEIVED_MESSAGE, createRemoveKeyboard());
  const materials = await getHandoutMaterials();

  if (materials.length === 0) {
    await ctx.reply("Hozircha materiallar topilmadi. Iltimos, birozdan keyin qayta urinib ko'ring.");
    return;
  }

  for (const material of materials) {
    await ctx.replyWithDocument(Input.fromLocalFile(material.filePath), {
      caption: material.caption
    });
  }
});

bot.on("message", async (ctx) => {
  if ("contact" in ctx.message) {
    return;
  }

  if (await handleBroadcastDraftMessage(ctx)) {
    return;
  }

  if ("text" in ctx.message) {
    if (ctx.message.text.startsWith("/")) {
      return;
    }

    await ctx.reply(INVALID_CONTACT_MESSAGE, createContactKeyboard());
  }
});

bot.catch((error) => {
  console.error("Bot error:", error);
});

async function startBot() {
  await store.init();
  restoreScheduledReminders();

  await syncBotProfile();
  await bot.telegram.setMyCommands([
    { command: "start", description: "Botni ishga tushirish" },
    { command: "admin", description: "Admin panelni ochish" },
    { command: "broadcast", description: "Barchaga xabar yuborish" }
  ]);
  await bot.launch();

  console.log("Bot is running...");
}

startBot().catch((error) => {
  console.error("Failed to start bot:", error);
  process.exit(1);
});

process.once("SIGINT", () => bot.stop("SIGINT"));
process.once("SIGTERM", () => bot.stop("SIGTERM"));
