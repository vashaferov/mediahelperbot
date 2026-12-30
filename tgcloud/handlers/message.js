import { api, fetch, kv } from 'sdk';

import { ALLOWED_USER_IDS, TARGET_CHAT_ID, TARGET_THREAD_ID } from '../lib/config.js';
import { createForwarder } from '../lib/forwarding.js';

const forwarder = createForwarder({
  api,
  kv,
  targetChatId: TARGET_CHAT_ID,
  targetThreadId: TARGET_THREAD_ID,
  allowedUserIds: ALLOWED_USER_IDS,
  fetchFn: fetch,
});

export default async function (message) {
  try {
    const outcome = await forwarder.handle(message);
    if (outcome === 'unsupported') {
      await forwarder.reportUnsupported(message);
    } else if (outcome === 'not_comment') {
      await forwarder.reportCommentHint(message);
    }
  } catch (error) {
    // Log and swallow: a thrown error can be reported as a failed delivery, and
    // a redelivery would forward the same media twice. The user gets the reason.
    console.error('Failed to forward message', error);
    await forwarder.reportFailure(message, error);
  }
}
