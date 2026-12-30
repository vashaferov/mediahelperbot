import assert from 'node:assert/strict';
import test from 'node:test';

import { sendMyDuties } from '../tgcloud/lib/duties.js';
import { createForwarder } from '../tgcloud/lib/forwarding.js';
import {
  entriesForUsername,
  formatMyDutiesMessage,
} from '../tgcloud/lib/schedule.js';

const SCHEDULE = [
  { date: '10.12.2026 (вечер 18-22)', on_duty: ['@VasHaferov', 'Анна'], songs: [] },
  { date: '08.12.2026', on_duty: ['Прошлый'], songs: [] },
  { date: '09.12.2026 (утро 10-12)', on_duty: ['vashaferov'], songs: [] },
  { date: '11.12.2026', on_duty: ['Иван'], songs: [] },
  { date: '09.12.2026 (вечер 18-22)', on_duty: ['Имя', 'VASHaferov'], songs: [] },
];

function fakeApi() {
  const calls = [];
  const record = (name) => async (params) => {
    calls.push({ name, params });
    return {};
  };
  return {
    calls,
    sendMessage: record('sendMessage'),
    copyMessage: record('copyMessage'),
  };
}

function fakeKv() {
  return {
    async add() {
      return true;
    },
  };
}

function makeMessage({
  text = null,
  userId = 42,
  username = 'vashaferov',
  chatId = 42,
  chatType = 'private',
  entities = null,
} = {}) {
  return {
    chat: { id: chatId, type: chatType },
    from: { id: userId, username },
    text,
    entities,
    message_id: 1,
  };
}

test('entriesForUsername matches Telegram logins and sorts by date', () => {
  const result = entriesForUsername(SCHEDULE, 'vashaferov');

  assert.deepEqual(
    result.map((entry) => entry.date),
    [
      '09.12.2026 (утро 10-12)',
      '09.12.2026 (вечер 18-22)',
      '10.12.2026 (вечер 18-22)',
    ],
  );
});

test('entriesForUsername tolerates a leading @ and missing data', () => {
  const result = entriesForUsername(SCHEDULE, '@VASHaferov');

  assert.equal(result.length, 3);
  assert.deepEqual(entriesForUsername(SCHEDULE, ''), []);
  assert.deepEqual(entriesForUsername(SCHEDULE, null), []);
  assert.deepEqual(entriesForUsername(null, 'vashaferov'), []);
});

test('formatMyDutiesMessage lists dates and escapes HTML', () => {
  const text = formatMyDutiesMessage([
    { date: '09.12.2026 (утро <10-12>)', on_duty: [], songs: [] },
    { date: '10.12.2026', on_duty: [], songs: [] },
  ]);

  assert.equal(
    text,
    '📅 Мои дежурства:\n' +
      '• 09.12.2026 (утро &lt;10-12&gt;)\n' +
      '• 10.12.2026',
  );
});

test('sendMyDuties sends the caller schedule list', async () => {
  const api = fakeApi();
  const requested = [];

  await sendMyDuties({
    api,
    fetchFn: async (url) => {
      requested.push(url);
      return { ok: true, json: async () => SCHEDULE };
    },
    chatId: 42,
    username: 'vashaferov',
  });

  assert.equal(requested.length, 1);
  assert.equal(api.calls.length, 1);
  assert.equal(api.calls[0].params.chat_id, 42);
  assert.equal(api.calls[0].params.parse_mode, 'HTML');
  assert.match(api.calls[0].params.text, /09\.12\.2026 \(утро 10-12\)/);
  assert.match(api.calls[0].params.text, /10\.12\.2026 \(вечер 18-22\)/);
  assert.doesNotMatch(api.calls[0].params.text, /08\.12\.2026/);
});

test('sendMyDuties reports missing username, empty result and API failure', async () => {
  const noUsernameApi = fakeApi();
  await sendMyDuties({
    api: noUsernameApi,
    fetchFn: async () => {
      throw new Error('must not be called');
    },
    chatId: 42,
    username: null,
  });
  assert.match(noUsernameApi.calls[0].params.text, /логин/i);

  const emptyApi = fakeApi();
  await sendMyDuties({
    api: emptyApi,
    fetchFn: async () => ({ ok: true, json: async () => [] }),
    chatId: 42,
    username: 'vashaferov',
  });
  assert.match(emptyApi.calls[0].params.text, /нет.*дежурств/i);

  const failingApi = fakeApi();
  await sendMyDuties({
    api: failingApi,
    fetchFn: async () => ({ ok: false, status: 500, statusText: 'Error' }),
    chatId: 42,
    username: 'vashaferov',
  });
  assert.match(failingApi.calls[0].params.text, /Не удалось получить график: .*500 Error/);
});

test('/myschedule sends the caller duties in a private chat', async () => {
  const api = fakeApi();
  const forwarder = createForwarder({
    api,
    kv: fakeKv(),
    targetChatId: 100,
    fetchFn: async () => ({ ok: true, json: async () => SCHEDULE }),
  });

  const outcome = await forwarder.handle(
    makeMessage({ text: '/myschedule', entities: [{ type: 'bot_command' }] }),
  );

  assert.equal(outcome, 'my_schedule');
  assert.equal(api.calls.length, 1);
  assert.equal(api.calls[0].params.chat_id, 42);
  assert.match(api.calls[0].params.text, /Мои дежурства/);
});

test('/myschedule is ignored in a group chat', async () => {
  const api = fakeApi();
  let fetched = false;
  const forwarder = createForwarder({
    api,
    kv: fakeKv(),
    targetChatId: 100,
    fetchFn: async () => {
      fetched = true;
      return { ok: true, json: async () => SCHEDULE };
    },
  });

  const outcome = await forwarder.handle(
    makeMessage({
      text: '/myschedule',
      chatId: -123,
      chatType: 'group',
      entities: [{ type: 'bot_command' }],
    }),
  );

  assert.equal(outcome, 'ignored');
  assert.equal(fetched, false);
  assert.deepEqual(api.calls, []);
});
