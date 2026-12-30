import assert from 'node:assert/strict';
import test from 'node:test';

import {
  MENU_ANSWER_COMMENT,
  MENU_ANSWER_MEDIA,
  MENU_CALLBACK_COMMENT,
  MENU_CALLBACK_MEDIA,
  SCHEDULE_URL,
  callbackAnswer,
  createMenuHandler,
  menuKeyboard,
} from '../tgcloud/lib/menu.js';

function fakeApi() {
  const calls = [];
  return {
    calls,
    async answerCallbackQuery(params) {
      calls.push(params);
    },
  };
}

test('menu has media, comment and schedule buttons', () => {
  const keyboard = menuKeyboard();

  assert.equal(keyboard.inline_keyboard.length, 2);
  assert.deepEqual(keyboard.inline_keyboard[0], [
    { text: '📎 Что можно отправить', callback_data: MENU_CALLBACK_MEDIA },
    { text: '💬 Комментарий', callback_data: MENU_CALLBACK_COMMENT },
  ]);
  assert.deepEqual(keyboard.inline_keyboard[1], [
    { text: '📅 График дежурств', url: SCHEDULE_URL },
  ]);
});

test('callbackAnswer maps known data and ignores unknown data', () => {
  assert.equal(callbackAnswer(MENU_CALLBACK_MEDIA), MENU_ANSWER_MEDIA);
  assert.equal(callbackAnswer(MENU_CALLBACK_COMMENT), MENU_ANSWER_COMMENT);
  assert.equal(callbackAnswer('other'), null);
});

test('known callback data is answered with an alert', async () => {
  const api = fakeApi();
  const menu = createMenuHandler({ api, targetChatId: 100 });

  const outcome = await menu.handle({
    id: 'q1',
    data: MENU_CALLBACK_COMMENT,
    from: { id: 42 },
    message: { chat: { id: 5 } },
  });

  assert.equal(outcome, 'answered');
  assert.deepEqual(api.calls, [
    {
      callback_query_id: 'q1',
      text: MENU_ANSWER_COMMENT,
      show_alert: true,
    },
  ]);
});

test('unknown callback data is acknowledged without an alert', async () => {
  const api = fakeApi();
  const menu = createMenuHandler({ api, targetChatId: 100 });

  const outcome = await menu.handle({
    id: 'q2',
    data: 'other',
    from: { id: 42 },
    message: { chat: { id: 5 } },
  });

  assert.equal(outcome, 'answered');
  assert.deepEqual(api.calls, [{ callback_query_id: 'q2' }]);
});

test('strangers, the target chat and malformed queries are ignored', async () => {
  const api = fakeApi();
  const menu = createMenuHandler({
    api,
    targetChatId: 100,
    allowedUserIds: [1],
  });

  const stranger = await menu.handle({
    id: 'q3',
    data: MENU_CALLBACK_MEDIA,
    from: { id: 42 },
    message: { chat: { id: 5 } },
  });
  const target = await menu.handle({
    id: 'q4',
    data: MENU_CALLBACK_MEDIA,
    from: { id: 1 },
    message: { chat: { id: 100 } },
  });
  const noMessage = await menu.handle({ id: 'q5', data: MENU_CALLBACK_MEDIA, from: { id: 1 } });

  assert.equal(stranger, 'ignored');
  assert.equal(target, 'ignored');
  assert.equal(noMessage, 'ignored');
  assert.deepEqual(api.calls, [
    { callback_query_id: 'q3' },
    { callback_query_id: 'q4' },
    { callback_query_id: 'q5' },
  ]);
});

test('allowed callback from a private chat is answered', async () => {
  const api = fakeApi();
  const menu = createMenuHandler({
    api,
    targetChatId: 100,
    allowedUserIds: [42],
  });

  const outcome = await menu.handle({
    id: 'q6',
    data: MENU_CALLBACK_MEDIA,
    from: { id: 42 },
    message: { chat: { id: 5 } },
  });

  assert.equal(outcome, 'answered');
  assert.equal(api.calls[0].text, MENU_ANSWER_MEDIA);
});
