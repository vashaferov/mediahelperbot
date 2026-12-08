import {
  MESSAGE_COMMENT,
  MESSAGE_DELIVERED,
  MESSAGE_FAILED,
  MESSAGE_SENDER,
  MESSAGE_UNSUPPORTED,
  errorDescription,
  escapeHtml,
  isCommand,
  mediaOf,
  senderLink,
  shouldForward,
} from './logic.js';

// An album arrives as separate invocations with the same media_group_id.
// The marker lets only the first item send the author line and the notices.
const ALBUM_MARKER_TTL_SECONDS = 60;

export function createForwarder(options) {
  const { api, kv, targetChatId, targetThreadId = null, allowedUserIds = [] } = options;
  if (!targetChatId) {
    throw new Error('TARGET_CHAT_ID is not configured');
  }
  const context = { api, kv, targetChatId, targetThreadId, allowedUserIds };
  return {
    handle: (message) => handleMessage(context, message),
    reportUnsupported: (message) => reportUnsupported(context, message),
    reportFailure: (message, error) => reportFailure(context, message, error),
  };
}

function targetParams(targetChatId, targetThreadId) {
  const params = { chat_id: targetChatId };
  if (targetThreadId != null) {
    params.message_thread_id = targetThreadId;
  }
  return params;
}

async function sendToTarget(context, method, params) {
  const { api, targetChatId, targetThreadId } = context;
  const base = { ...targetParams(targetChatId, targetThreadId), ...params };
  try {
    return await method(base);
  } catch (error) {
    if (targetThreadId == null) {
      throw error;
    }
    const description = String(error?.description ?? error?.message ?? '');
    if (!description.toLowerCase().includes('thread')) {
      throw error;
    }
    console.warn(
      'Target chat has no topics, retrying without message_thread_id:',
      description,
    );
    const withoutThread = { ...base };
    delete withoutThread.message_thread_id;
    return method(withoutThread);
  }
}

async function notifyDelivered(context, chatId) {
  await context.api.sendMessage({
    chat_id: chatId,
    text: MESSAGE_DELIVERED,
    parse_mode: 'Markdown',
  });
}

async function hintOnce(context, chatId) {
  if (await context.kv.add(`hint:${chatId}`, 1)) {
    await context.api.sendMessage({
      chat_id: chatId,
      text: MESSAGE_COMMENT,
      parse_mode: 'Markdown',
    });
  }
}

async function isFirstAlbumItem(context, message) {
  if (!message.media_group_id) {
    return true;
  }
  return context.kv.add(`album:${message.media_group_id}`, 1, {
    ttl: ALBUM_MARKER_TTL_SECONDS,
  });
}

async function forwardMedia(context, message) {
  await sendToTarget(context, context.api.copyMessage, {
    from_chat_id: message.chat.id,
    message_id: message.message_id,
  });
  if (!(await isFirstAlbumItem(context, message))) {
    return;
  }
  await sendToTarget(context, context.api.sendMessage, {
    text: `${MESSAGE_SENDER}${senderLink(message.from)}`,
    parse_mode: 'HTML',
  });
  await notifyDelivered(context, message.chat.id);
  await hintOnce(context, message.chat.id);
}

async function forwardComment(context, message) {
  await sendToTarget(context, context.api.sendMessage, {
    text: `${escapeHtml(message.text)}\n\n${MESSAGE_SENDER}${senderLink(message.from)}`,
    parse_mode: 'HTML',
  });
  await notifyDelivered(context, message.chat.id);
}

async function reportUnsupported(context, message) {
  await context.api.sendMessage({
    chat_id: message.chat.id,
    text: MESSAGE_UNSUPPORTED,
  });
}

async function reportFailure(context, message, error) {
  const text = `${MESSAGE_FAILED}${errorDescription(error)}`;
  try {
    await context.api.sendMessage({
      chat_id: message.chat.id,
      text,
    });
  } catch (reportError) {
    console.error('Failed to report the error', reportError);
  }
}

async function handleMessage(context, message) {
  const { allowedUserIds, targetChatId } = context;
  if (!shouldForward(message, allowedUserIds, targetChatId)) {
    return 'ignored';
  }
  if (mediaOf(message)) {
    await forwardMedia(context, message);
    return 'forwarded';
  }
  if (message.text) {
    if (isCommand(message)) {
      return 'ignored';
    }
    await forwardComment(context, message);
    return 'forwarded';
  }
  return 'unsupported';
}
