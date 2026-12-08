import { api, fetch } from 'sdk';

import { TARGET_CHAT_ID, TARGET_THREAD_SCHEDULE_ID } from '../lib/config.js';
import {
  SCHEDULE_SITE,
  formatDutyMessage,
  selectEntriesForDate,
  tomorrowInMoscow,
} from '../lib/schedule.js';

const SCHEDULE_URL = `${SCHEDULE_SITE}/api/bot/schedule`;

// Runs daily at 09:00 UTC (12:00 MSK): announces tomorrow's duty in the
// schedule thread. A day may have several entries (утро, вечер), so one
// message is sent per matching entry.
export default async function (_input, ctx) {
  try {
    await sendTomorrowSchedule(ctx);
  } catch (error) {
    // A task runs at most once: there is no retry, so log and end the tick.
    console.error('Duty schedule digest failed', error);
  }
}

async function sendTomorrowSchedule(ctx) {
  if (TARGET_THREAD_SCHEDULE_ID == null) {
    throw new Error('TARGET_THREAD_SCHEDULE_ID is not configured');
  }

  // The nominal tick keeps the date deterministic; a manual run uses the clock.
  const nowMs = ctx?.task?.schedule?.time
    ? ctx.task.schedule.time * 1000
    : Date.now();
  const date = tomorrowInMoscow(nowMs);
  const entries = selectEntriesForDate(await loadSchedule(), date);

  if (entries.length === 0) {
    console.error(`No duty entries for ${date}`);
    return;
  }

  for (const entry of entries) {
    try {
      await api.sendMessage({
        chat_id: TARGET_CHAT_ID,
        message_thread_id: TARGET_THREAD_SCHEDULE_ID,
        text: formatDutyMessage(entry),
        parse_mode: 'HTML',
      });
    } catch (error) {
      console.error('Failed to send the duty digest', entry?.date, error);
    }
  }
}

async function loadSchedule() {
  const response = await fetch(SCHEDULE_URL, {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(
      `Schedule API responded ${response.status} ${response.statusText}`,
    );
  }
  const data = await response.json();
  if (!Array.isArray(data)) {
    throw new Error('Schedule API returned a non-array payload');
  }
  return data;
}
