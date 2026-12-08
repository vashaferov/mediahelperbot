import { api } from 'sdk';

import { TARGET_CHAT_ID, TARGET_THREAD_ID } from '../lib/config.js';

// Non-destructive setup check: run it with
//   npx tgcloud run tasks/checkTarget '{}'
export default async function () {
  const me = await api.getMe();
  console.log('bot', { id: me.id, username: me.username });

  try {
    const chat = await api.getChat({ chat_id: TARGET_CHAT_ID });
    console.log('chat', {
      id: chat.id,
      type: chat.type,
      title: chat.title,
      is_forum: chat.is_forum,
    });
  } catch (error) {
    console.error('getChat failed:', error?.description ?? error);
    return;
  }

  try {
    const member = await api.getChatMember({
      chat_id: TARGET_CHAT_ID,
      user_id: me.id,
    });
    console.log('membership', {
      status: member.status,
      can_post_messages: member.can_post_messages,
      can_send_media_messages: member.can_send_media_messages,
    });
  } catch (error) {
    console.error('getChatMember failed:', error?.description ?? error);
  }

  try {
    await api.sendChatAction({
      chat_id: TARGET_CHAT_ID,
      message_thread_id: TARGET_THREAD_ID,
      action: 'typing',
    });
    console.log('thread', TARGET_THREAD_ID, 'is writable');
  } catch (error) {
    console.error('thread check failed:', error?.description ?? error);
  }
}
