export const MESSAGE_DELIVERED = '*Сообщение передано*';
export const MESSAGE_COMMENT =
  'Если хотите добавить *комментарий* к данным файлам, отправьте сообщение в формате:\n' +
  "'_Комментарий: <Ваш комментарий>_'";
export const MESSAGE_SENDER = 'Отправлено пользователем:\n';
export const MESSAGE_UNSUPPORTED =
  'Этот тип сообщения не поддерживается. Отправьте фото, видео, ' +
  'документ, аудио, GIF или текст с комментарием.';
export const MESSAGE_FAILED = 'Не удалось переслать материалы: ';
export const MESSAGE_WELCOME =
  'Привет! Я пересылаю материалы в целевой чат.\n\n' +
  'Что можно отправлять:\n' +
  '• фото, видео, документы, аудио, GIF, стикеры, voice и видео-кружки — перешлю в чат;\n' +
  '• альбомы — каждый файл будет переслан;\n' +
  '• комментарий — текстом в формате: «Комментарий: ваш текст».\n\n' +
  'Другие текстовые сообщения не пересылаются.\n' +
  'Кнопки ниже — краткая справка, ваши дежурства и ссылка на график.\n' +
  'Команды /start и /myschedule — показать это сообщение и ваши дежурства.';

export function senderLink(user) {
  if (user.username) {
    return `<a href="https://t.me/${user.username}">@${user.username}</a>`;
  }
  return `<a href="tg://user?id=${user.id}">id${user.id}</a>`;
}

export function escapeHtml(text) {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

export function isAllowed(userId, allowedUserIds) {
  return allowedUserIds.length === 0 || allowedUserIds.includes(userId);
}

export function isCommand(message) {
  return (message.entities ?? []).some((entity) => entity.type === 'bot_command');
}

export function isStartCommand(message) {
  return (
    typeof message.text === 'string' &&
    /^\/start(?:@[A-Za-z0-9_]+)?(?:\s|$)/i.test(message.text.trim())
  );
}

export function isNextScheduleCommand(message) {
  return (
    typeof message.text === 'string' &&
    /^\/nextschedule(?:@[A-Za-z0-9_]+)?(?:\s|$)/i.test(message.text.trim())
  );
}

export function isMyScheduleCommand(message) {
  return (
    typeof message.text === 'string' &&
    /^\/myschedule(?:@[A-Za-z0-9_]+)?(?:\s|$)/i.test(message.text.trim())
  );
}

export function isPrivateChat(message) {
  const chat = message?.chat;
  if (!chat) {
    return false;
  }
  if (chat.type) {
    return chat.type === 'private';
  }
  return Boolean(message.from) && chat.id === message.from.id;
}

export function isComment(message) {
  return (
    typeof message.text === 'string' &&
    /^\s*комментарий\s*:\s*\S/i.test(message.text)
  );
}

export function mediaOf(message) {
  if (message.photo?.length) {
    return { kind: 'photo', fileId: message.photo.at(-1).file_id };
  }
  for (const kind of [
    'video',
    'animation',
    'document',
    'audio',
    'voice',
    'video_note',
    'sticker',
  ]) {
    if (message[kind]) {
      return { kind, fileId: message[kind].file_id };
    }
  }
  return null;
}

export function shouldForward(message, allowedUserIds, targetChatId) {
  // Raw Bot API payload: the sender is `from`, not aiogram's `from_user`.
  const user = message.from;
  if (!user) {
    return false;
  }
  if (message.chat.id === targetChatId) {
    return false;
  }
  return isAllowed(user.id, allowedUserIds);
}

export function errorDescription(error) {
  if (error?.description) {
    return error.description;
  }
  if (error?.message) {
    return error.message;
  }
  return 'unknown error';
}
