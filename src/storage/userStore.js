const fs = require("fs/promises");
const path = require("path");

function createEmptyReminders() {
  return {
    pdfPrompt: { scheduledFor: null, sentAt: null },
    followup1h: { scheduledFor: null, sentAt: null },
    followup24h: { scheduledFor: null, sentAt: null }
  };
}

class UserStore {
  constructor(filePath) {
    this.filePath = filePath;
    this.users = [];
    this.writeQueue = Promise.resolve();
  }

  async init() {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });

    try {
      const rawContent = await fs.readFile(this.filePath, "utf8");
      const parsed = JSON.parse(rawContent);
      this.users = Array.isArray(parsed) ? parsed : [];
    } catch (error) {
      if (error.code === "ENOENT") {
        this.users = [];
        await this.persist();
        return;
      }

      throw error;
    }
  }

  getAllUsers() {
    return this.users;
  }

  getUser(userId) {
    return this.users.find((user) => user.id === userId) || null;
  }

  async ensureUser(telegramUser) {
    const existingUser = this.getUser(telegramUser.id);
    const now = new Date().toISOString();

    if (existingUser) {
      existingUser.username = telegramUser.username || existingUser.username || null;
      existingUser.firstName = telegramUser.first_name || existingUser.firstName || null;
      existingUser.lastName = telegramUser.last_name || existingUser.lastName || null;
      existingUser.updatedAt = now;
      existingUser.reminders = existingUser.reminders || createEmptyReminders();

      await this.persist();
      return existingUser;
    }

    const newUser = {
      id: telegramUser.id,
      username: telegramUser.username || null,
      firstName: telegramUser.first_name || null,
      lastName: telegramUser.last_name || null,
      phone: null,
      createdAt: now,
      updatedAt: now,
      videoClickedAt: null,
      reminders: createEmptyReminders()
    };

    this.users.push(newUser);
    await this.persist();
    return newUser;
  }

  async recordVideoClick(userId) {
    const user = this.getUser(userId);

    if (!user) {
      return null;
    }

    const scheduledBase = new Date().toISOString();
    user.videoClickedAt = scheduledBase;
    user.updatedAt = scheduledBase;
    user.reminders = createEmptyReminders();

    await this.persist();
    return user;
  }

  async scheduleReminder(userId, reminderKey, scheduledFor) {
    const user = this.getUser(userId);

    if (!user) {
      return null;
    }

    user.reminders = user.reminders || createEmptyReminders();
    user.reminders[reminderKey] = {
      scheduledFor,
      sentAt: null
    };
    user.updatedAt = new Date().toISOString();

    await this.persist();
    return user;
  }

  async markReminderSent(userId, reminderKey) {
    const user = this.getUser(userId);

    if (!user || !user.reminders || !user.reminders[reminderKey]) {
      return null;
    }

    user.reminders[reminderKey].sentAt = new Date().toISOString();
    user.updatedAt = new Date().toISOString();

    await this.persist();
    return user;
  }

  async savePhone(userId, phone) {
    const user = this.getUser(userId);

    if (!user) {
      return null;
    }

    user.phone = phone;
    user.updatedAt = new Date().toISOString();

    await this.persist();
    return user;
  }

  async persist() {
    this.writeQueue = this.writeQueue.then(() =>
      fs.writeFile(this.filePath, JSON.stringify(this.users, null, 2), "utf8")
    );

    return this.writeQueue;
  }
}

module.exports = UserStore;
