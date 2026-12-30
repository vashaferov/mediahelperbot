import { errorDescription } from './logic.js';
import {
  entriesForUsername,
  formatMyDutiesMessage,
  loadSchedule,
} from './schedule.js';

export const MESSAGE_NO_USERNAME =
  'Не удалось определить ваш Telegram-логин. Укажите username в настройках Telegram.';
export const MESSAGE_NO_DUTIES = 'В графике нет ваших дежурств.';

// Shared by the /myschedule command and the "Мои дежурства" menu button.
export async function sendMyDuties({ api, fetchFn, chatId, username }) {
  if (typeof username !== 'string' || !username.trim()) {
    await api.sendMessage({ chat_id: chatId, text: MESSAGE_NO_USERNAME });
    return;
  }
  let entries;
  try {
    entries = await loadSchedule(fetchFn);
  } catch (error) {
    console.error('Failed to load the schedule', error);
    await api.sendMessage({
      chat_id: chatId,
      text: `Не удалось получить график: ${errorDescription(error)}`,
    });
    return;
  }
  const mine = entriesForUsername(entries, username);
  if (mine.length === 0) {
    await api.sendMessage({ chat_id: chatId, text: MESSAGE_NO_DUTIES });
    return;
  }
  await api.sendMessage({
    chat_id: chatId,
    text: formatMyDutiesMessage(mine),
    parse_mode: 'HTML',
  });
}
