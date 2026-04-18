class ReminderScheduler {
  constructor() {
    this.jobs = new Map();
  }

  schedule({ userId, reminderKey, runAt, task }) {
    const mapKey = this.getJobKey(userId, reminderKey);
    const delay = Math.max(new Date(runAt).getTime() - Date.now(), 0);

    this.cancel(userId, reminderKey);

    const timeoutId = setTimeout(async () => {
      try {
        await task();
      } finally {
        this.jobs.delete(mapKey);
      }
    }, delay);

    this.jobs.set(mapKey, timeoutId);
  }

  cancel(userId, reminderKey) {
    const mapKey = this.getJobKey(userId, reminderKey);
    const existingJob = this.jobs.get(mapKey);

    if (existingJob) {
      clearTimeout(existingJob);
      this.jobs.delete(mapKey);
    }
  }

  getJobKey(userId, reminderKey) {
    return `${userId}:${reminderKey}`;
  }
}

module.exports = ReminderScheduler;
