import { isAllowed } from './logic.js';

export const MENU_CALLBACK_MEDIA = 'menu:media';
export const MENU_CALLBACK_COMMENT = 'menu:comment';
export const MENU_ANSWER_MEDIA =
  'Отправьте в этот чат фото, видео, документ, аудио, GIF, стикер, voice ' +
  'или видео-кружок — я перешлю материал в целевой чат.';
export const MENU_ANSWER_COMMENT =
  'Отправьте сообщение в формате:\nКомментарий: ваш текст\n\n' +
  'Только такие текстовые сообщения пересылаются в чат.';
export const SCHEDULE_URL = 'https://mediahlg.ru';

const CALLBACK_ANSWERS = {
  [MENU_CALLBACK_MEDIA]: MENU_ANSWER_MEDIA,
  [MENU_CALLBACK_COMMENT]: MENU_ANSWER_COMMENT,
};

export function menuKeyboard() {
  return {
    inline_keyboard: [
      [
        { text: '📎 Что можно отправить', callback_data: MENU_CALLBACK_MEDIA },
        { text: '💬 Комментарий', callback_data: MENU_CALLBACK_COMMENT },
      ],
      [{ text: '📅 График дежурств', url: SCHEDULE_URL }],
    ],
  };
}

export function callbackAnswer(data) {
  return CALLBACK_ANSWERS[data] ?? null;
}

export function createMenuHandler({ api, targetChatId, allowedUserIds = [] }) {
  return {
    async handle(query) {
      const permitted =
        Boolean(query?.from) &&
        Boolean(query?.message?.chat) &&
        query.message.chat.id !== targetChatId &&
        isAllowed(query.from.id, allowedUserIds);
      const params = { callback_query_id: query.id };
      if (!permitted) {
        await api.answerCallbackQuery(params);
        return 'ignored';
      }
      const answer = callbackAnswer(query.data);
      if (answer) {
        params.text = answer;
        params.show_alert = true;
      }
      await api.answerCallbackQuery(params);
      return 'answered';
    },
  };
}
