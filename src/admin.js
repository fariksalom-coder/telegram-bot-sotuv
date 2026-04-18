const { Input } = require("telegraf");
const XLSX = require("xlsx");

function isAdminUser(user, config) {
  if (!user) {
    return false;
  }

  const username = (user.username || "").toLowerCase();

  if (config.adminIds.includes(user.id)) {
    return true;
  }

  return Boolean(username) && config.adminUsernames.includes(username);
}

function formatAdminStats(users) {
  const totalUsers = users.length;
  const usersWithPhone = users.filter((user) => user.phone).length;
  const usersWithoutPhone = totalUsers - usersWithPhone;
  const watchedVideo = users.filter((user) => user.videoClickedAt).length;

  return [
    "Admin panel statistikasi:",
    `Jami foydalanuvchilar: ${totalUsers}`,
    `Telefon yuborganlar: ${usersWithPhone}`,
    `Telefon yubormaganlar: ${usersWithoutPhone}`,
    `Voronkaga kirganlar (/start): ${watchedVideo}`
  ].join("\n");
}

function createExcelDocument(sheetName, rows, fileName) {
  const workbook = XLSX.utils.book_new();
  const worksheet = XLSX.utils.json_to_sheet(rows);

  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);

  return Input.fromBuffer(
    XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }),
    fileName
  );
}

function createPhonesExport(users) {
  const rows = users
    .filter((user) => user.phone)
    .map((user) => ({
      id: user.id,
      username: user.username || "",
      firstName: user.firstName || "",
      lastName: user.lastName || "",
      phone: user.phone || ""
    }));

  return createExcelDocument("Phones", rows, "phones.xlsx");
}

function createUsersExport(users) {
  const rows = users.map((user) => ({
    id: user.id,
    username: user.username || "",
    firstName: user.firstName || "",
    lastName: user.lastName || "",
    phone: user.phone || "",
    createdAt: user.createdAt || "",
    updatedAt: user.updatedAt || "",
    videoClickedAt: user.videoClickedAt || "",
    pdfPromptScheduledFor: user.reminders?.pdfPrompt?.scheduledFor || "",
    pdfPromptSentAt: user.reminders?.pdfPrompt?.sentAt || "",
    followup1hScheduledFor: user.reminders?.followup1h?.scheduledFor || "",
    followup1hSentAt: user.reminders?.followup1h?.sentAt || "",
    followup24hScheduledFor: user.reminders?.followup24h?.scheduledFor || "",
    followup24hSentAt: user.reminders?.followup24h?.sentAt || ""
  }));

  return createExcelDocument("Users", rows, "users.xlsx");
}

module.exports = {
  isAdminUser,
  formatAdminStats,
  createPhonesExport,
  createUsersExport
};
