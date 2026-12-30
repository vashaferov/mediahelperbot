import assert from 'node:assert/strict';
import test from 'node:test';

import {
  MENU_ANSWER_COMMENT,
  MENU_ANSWER_MEDIA,
  MENU_CALLBACK_COMMENT,
  MENU_CALLBACK_MEDIA,
  MENU_CALLBACK_MY_DUTIES,
  SCHEDULE_URL,
  callbackAnswer,
  createMenuHandler,
  menuKeyboard,
} from '../tgcloud/lib/menu.js';

function fakeApi() {
  const calls = [];
  const messages = [];
  return {
    calls,
    messages,
    async answerCallbackQuery(params) {
      calls.push(params);
    },
    async sendMessage(params) {
      messages.push(params);
    },
  };
}

test('menu has media, comment, my duties and schedule buttons', () => {
  const keyboard = menuKeyboard();

  assert.equal(keyboard.inline_keyboard.length, 3);
  assert.deepEqual(keyboard.inline_keyboard[0], [
    { text: '📎 Что можно отправить', callback_data: MENU_CALLBACK_MEDIA },
    { text: '💬 Комментарий', callback_data: MENU_CALLBACK_COMMENT },
  ]);
  assert.deepEqual(keyboard.inline_keyboard[1], [
    { text: '🗓 Мои дежурства', callback_data: MENU_CALLBACK_MY_DUTIES },
  ]);
  assert.deepEqual(keyboard.inline_keyboard[2], [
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

test('my duties button sends the caller duties in a private chat', async () => {
  const api = fakeApi();
  const schedule = [
    { date: '09.12.2026 (утро 10-12)', on_duty: ['vashaferov'], songs: [] },
    { date: '10.12.2026', on_duty: ['Иван'], songs: [] },
  ];
  const menu = createMenuHandler({
    api,
    targetChatId: 100,
    fetchFn: async () => ({ ok: true, json: async () => schedule }),
  });

  const outcome = await menu.handle({
    id: 'q7',
    data: MENU_CALLBACK_MY_DUTIES,
    from: { id: 42, username: 'vashaferov' },
    message: { chat: { id: 42, type: 'private' } },
  });

  assert.equal(outcome, 'duties');
  assert.deepEqual(api.calls, [{ callback_query_id: 'q7' }]);
  assert.equal(api.messages.length, 1);
  assert.equal(api.messages[0].chat_id, 42);
  assert.equal(api.messages[0].parse_mode, 'HTML');
  assert.match(api.messages[0].text, /09\.12\.2026 \(утро 10-12\)/);
  assert.doesNotMatch(api.messages[0].text, /10\.12\.2026/);
});

test('my duties button is refused outside a private chat', async () => {
  const api = fakeApi();
  let fetched = false;
  const menu = createMenuHandler({
    api,
    targetChatId: 100,
    fetchFn: async () => {
      fetched = true;
      return { ok: true, json: async () => [] };
    },
  });

  const outcome = await menu.handle({
    id: 'q8',
    data: MENU_CALLBACK_MY_DUTIES,
    from: { id: 42, username: 'vashaferov' },
    message: { chat: { id: -123, type: 'group' } },
  });

  assert.equal(outcome, 'ignored');
  assert.equal(fetched, false);
  assert.equal(api.calls.length, 1);
  assert.equal(api.calls[0].show_alert, true);
  assert.deepEqual(api.messages, []);
});
