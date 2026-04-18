const path = require("path");
const dotenv = require("dotenv");

dotenv.config();

const rootDir = path.resolve(__dirname, "..");
const dataFilePath = path.join(rootDir, "data", "users.json");

function parseCommaSeparatedList(value) {
  return (value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

const config = {
  botToken: process.env.BOT_TOKEN || "",
  videoUrl: process.env.VIDEO_URL || "https://example.com/video",
  materialsDir: path.resolve(rootDir, process.env.MATERIALS_DIR || "./assets/materials"),
  botLogoPath: path.resolve(rootDir, process.env.BOT_LOGO_PATH || "./assets/bot-logo.jpg"),
  dataFilePath,
  adminUsernames: parseCommaSeparatedList(process.env.ADMIN_USERNAMES).map((username) =>
    username.replace(/^@/, "").toLowerCase()
  ),
  adminIds: parseCommaSeparatedList(process.env.ADMIN_IDS)
    .map((id) => Number(id))
    .filter((id) => Number.isInteger(id))
};

module.exports = config;
