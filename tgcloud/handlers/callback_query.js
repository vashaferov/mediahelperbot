import { api, fetch } from 'sdk';

import { ALLOWED_USER_IDS, TARGET_CHAT_ID } from '../lib/config.js';
import { createMenuHandler } from '../lib/menu.js';

const menu = createMenuHandler({
  api,
  targetChatId: TARGET_CHAT_ID,
  allowedUserIds: ALLOWED_USER_IDS,
  fetchFn: fetch,
});

export default async function (query) {
  try {
    await menu.handle(query);
  } catch (error) {
    // A callback query cannot be retried usefully; just record the failure.
    console.error('Failed to answer callback query', error);
  }
}
