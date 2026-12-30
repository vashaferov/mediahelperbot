import assert from 'node:assert/strict';
import test from 'node:test';

import { createForwarder } from '../tgcloud/lib/forwarding.js';
import { MESSAGE_DELIVERED } from '../tgcloud/lib/logic.js';

const TARGET_CHAT_ID = 100;

function makeMessage({
  text = null,
  photo = null,
  video = null,
  document = null,
  audio = null,
  mediaGroupId = null,
  userId = 42,
  username = 'tester',
  chatId = 5,
  messageId = 1,
  entities = null,
} = {}) {
  return {
    chat: { id: chatId, username },
    from: { id: userId, username },
    media_group_id: mediaGroupId,
    photo,
    video,
    document,
    audio,
    text,
    entities,
    message_id: messageId,
  };
}

function fakeApi() {
  const calls = [];
  const record = (name) => async (params) => {
    calls.push({ name, params });
    return {};
  };
  return {
    calls,
    copyMessage: record('copyMessage'),
    sendMessage: record('sendMessage'),
  };
}

function fakeKv() {
  const keys = new Set();
  return {
    keys,
    async add(key) {
      if (keys.has(key)) {
        return false;
      }
      keys.add(key);
      return true;
    },
  };
}

function makeForwarder(overrides = {}) {
  const api = overrides.api ?? fakeApi();
  const kv = overrides.kv ?? fakeKv();
  const forwarder = createForwarder({
    api,
    kv,
    targetChatId: TARGET_CHAT_ID,
    targetThreadId: overrides.targetThreadId ?? null,
    allowedUserIds: overrides.allowedUserIds ?? [],
    fetchFn: overrides.fetchFn,
    now: overrides.now,
  });
  return { api, kv, forwarder };
}

function texts(api) {
  return api.calls
    .filter((call) => call.name === 'sendMessage')
    .map((call) => call.params.text);
}

test('single photo is copied and announced', async () => {
  const { api, forwarder } = makeForwarder();

  await forwarder.handle(makeMessage({ photo: [{ file_id: 'p1' }] }));

  assert.deepEqual(api.calls[0], {
    name: 'copyMessage',
    params: { chat_id: TARGET_CHAT_ID, from_chat_id: 5, message_id: 1 },
  });
  assert.deepEqual(texts(api), [
    'Отправлено пользователем:\n<a href="https://t.me/tester">@tester</a>',
    MESSAGE_DELIVERED,
    "Если хотите добавить *комментарий* к данным файлам, отправьте сообщение в формате:\n'_Комментарий: <Ваш комментарий>_'",
  ]);
  assert.equal(api.calls[1].params.parse_mode, 'HTML');
  assert.equal(api.calls[1].params.chat_id, TARGET_CHAT_ID);
  assert.equal(api.calls[2].params.chat_id, 5);
});

test('album items are copied once each and announced once', async () => {
  const { api, forwarder } = makeForwarder();

  await forwarder.handle(
    makeMessage({ photo: [{ file_id: 'p1' }], mediaGroupId: 'g1', messageId: 1 }),
  );
  await forwarder.handle(
    makeMessage({ photo: [{ file_id: 'p2' }], mediaGroupId: 'g1', messageId: 2 }),
  );

  const copies = api.calls.filter((call) => call.name === 'copyMessage');
  assert.deepEqual(
    copies.map((call) => call.params.message_id),
    [1, 2],
  );
  assert.equal(texts(api).filter((text) => text === MESSAGE_DELIVERED).length, 1);
  assert.equal(
    texts(api).filter((text) => text.startsWith('Отправлено пользователем')).length,
    1,
  );
});

test('comment is forwarded with the sender link', async () => {
  const { api, forwarder } = makeForwarder();

  await forwarder.handle(makeMessage({ text: 'Комментарий: привет' }));

  assert.deepEqual(api.calls[0].params, {
    chat_id: TARGET_CHAT_ID,
    text: 'Комментарий: привет\n\nОтправлено пользователем:\n<a href="https://t.me/tester">@tester</a>',
    parse_mode: 'HTML',
  });
  assert.equal(api.calls[1].params.text, MESSAGE_DELIVERED);
});

test('comment text is escaped for HTML', async () => {
  const { api, forwarder } = makeForwarder();

  await forwarder.handle(makeMessage({ text: 'Комментарий: <b>привет</b> & пока' }));

  assert.equal(
    api.calls[0].params.text,
    'Комментарий: &lt;b&gt;привет&lt;/b&gt; &amp; пока\n\nОтправлено пользователем:\n' +
      '<a href="https://t.me/tester">@tester</a>',
  );
});

test('comment does not send the hint', async () => {
  const { api, forwarder } = makeForwarder();

  await forwarder.handle(makeMessage({ text: 'Комментарий: текст' }));

  assert.equal(
    texts(api).some((text) => text.startsWith('Если хотите добавить')),
    false,
  );
});

test('plain text is not forwarded and gets the comment hint', async () => {
  const { api, forwarder } = makeForwarder();
  const message = makeMessage({ text: 'просто текст' });

  assert.equal(await forwarder.handle(message), 'not_comment');
  await forwarder.reportCommentHint(message);

  assert.equal(api.calls.length, 1);
  assert.equal(api.calls[0].params.chat_id, 5);
  assert.match(api.calls[0].params.text, /Комментарий: <Ваш комментарий>/);
  assert.equal(api.calls[0].params.parse_mode, 'Markdown');
});

test('/nextschedule sends the nearest date to the caller DM', async () => {
  const schedule = [
    { date: '01.01.2026', on_duty: ['Прошлый'], songs: [] },
    { date: '10.12.2026', on_duty: ['Позже'], songs: [] },
    { date: '09.12.2026 (утро)', on_duty: ['Анна'], songs: ['Песня'] },
    { date: '09.12.2026 (вечер)', on_duty: ['Борис'], songs: [] },
  ];
  const { api, forwarder } = makeForwarder({
    fetchFn: async () => ({ ok: true, json: async () => schedule }),
    now: () => Date.UTC(2026, 11, 8, 9, 0),
  });

  const outcome = await forwarder.handle(
    makeMessage({
      text: '/nextschedule',
      entities: [{ type: 'bot_command' }],
      chatId: 5,
      userId: 42,
    }),
  );

  assert.equal(outcome, 'schedule');
  assert.equal(api.calls.length, 2);
  for (const call of api.calls) {
    assert.equal(call.name, 'sendMessage');
    assert.equal(call.params.chat_id, 42);
    assert.equal(call.params.parse_mode, 'HTML');
    assert.equal(call.params.message_thread_id, undefined);
  }
  assert.match(api.calls[0].params.text, /09\.12\.2026 \(утро\)/);
  assert.match(api.calls[1].params.text, /09\.12\.2026 \(вечер\)/);
});

test('/nextschedule reports when there are no upcoming entries', async () => {
  const { api, forwarder } = makeForwarder({
    fetchFn: async () => ({
      ok: true,
      json: async () => [{ date: '01.01.2026', on_duty: [], songs: [] }],
    }),
    now: () => Date.UTC(2026, 11, 8, 9, 0),
  });

  assert.equal(
    await forwarder.handle(makeMessage({ text: '/nextschedule', userId: 42 })),
    'schedule',
  );
  assert.equal(api.calls.length, 1);
  assert.equal(api.calls[0].params.chat_id, 42);
  assert.match(api.calls[0].params.text, /нет предстоящих дежурств/);
});

test('/nextschedule reports API failures in the caller DM', async () => {
  const { api, forwarder } = makeForwarder({
    fetchFn: async () => ({ ok: false, status: 500, statusText: 'Error' }),
  });

  assert.equal(
    await forwarder.handle(makeMessage({ text: '/nextschedule', userId: 42 })),
    'schedule',
  );
  assert.equal(api.calls.length, 1);
  assert.equal(api.calls[0].params.chat_id, 42);
  assert.match(api.calls[0].params.text, /Не удалось получить график: .*500 Error/);
});

test('/start replies with the welcome message', async () => {
  const { api, forwarder } = makeForwarder();

  const outcome = await forwarder.handle(
    makeMessage({ text: '/start', entities: [{ type: 'bot_command' }] }),
  );

  assert.equal(outcome, 'started');
  assert.equal(api.calls.length, 1);
  assert.equal(api.calls[0].name, 'sendMessage');
  assert.equal(api.calls[0].params.chat_id, 5);
  assert.match(api.calls[0].params.text, /Привет!/);
  assert.match(api.calls[0].params.text, /Комментарий: ваш текст/);
});

test('other commands and messages without text or media are ignored', async () => {
  const { api, forwarder } = makeForwarder();

  const command = await forwarder.handle(
    makeMessage({ text: '/help', entities: [{ type: 'bot_command' }] }),
  );
  const empty = await forwarder.handle(makeMessage({ text: null }));

  assert.equal(command, 'ignored');
  assert.equal(empty, 'unsupported');
  assert.deepEqual(api.calls, []);
});

test('forwarding reports its outcome', async () => {
  const { forwarder } = makeForwarder({ allowedUserIds: [42] });

  assert.equal(await forwarder.handle(makeMessage({ photo: [{ file_id: 'p1' }] })), 'forwarded');
  assert.equal(await forwarder.handle(makeMessage({ text: 'Комментарий: привет' })), 'forwarded');
  assert.equal(await forwarder.handle(makeMessage({ text: 'привет' })), 'not_comment');
  assert.equal(await forwarder.handle(makeMessage({ text: 'hi', userId: 1 })), 'ignored');
  assert.equal(await forwarder.handle(makeMessage({ text: 'hi', chatId: TARGET_CHAT_ID })), 'ignored');
});

test('strangers, the target chat and channel posts are ignored', async () => {
  const { api, forwarder } = makeForwarder({ allowedUserIds: [1] });

  await forwarder.handle(makeMessage({ text: 'hi', userId: 42 }));
  await forwarder.handle(makeMessage({ text: 'hi', chatId: TARGET_CHAT_ID }));
  const channelPost = makeMessage({ text: 'hi' });
  channelPost.from = null;
  await forwarder.handle(channelPost);

  assert.deepEqual(api.calls, []);
});

test('configured thread is added to every target call', async () => {
  const { api, forwarder } = makeForwarder({ targetThreadId: 7 });

  await forwarder.handle(makeMessage({ video: { file_id: 'v1' } }));

  const targetCalls = api.calls.filter((call) => call.params.chat_id === TARGET_CHAT_ID);
  assert.equal(targetCalls.length, 2);
  for (const call of targetCalls) {
    assert.equal(call.params.message_thread_id, 7);
  }
});

test('thread errors retry without message_thread_id', async () => {
  const api = fakeApi();
  const failingCopy = api.copyMessage;
  let attempts = 0;
  api.copyMessage = async (params) => {
    attempts += 1;
    if (attempts === 1) {
      throw { description: 'Bad Request: message thread not found' };
    }
    return failingCopy(params);
  };
  const { forwarder } = makeForwarder({ api, targetThreadId: 7 });

  await forwarder.handle(makeMessage({ photo: [{ file_id: 'p1' }] }));

  assert.equal(api.calls[0].params.message_thread_id, undefined);
});

test('unrelated bot API errors are rethrown', async () => {
  const api = fakeApi();
  api.copyMessage = async () => {
    throw { description: 'Bad Request: chat not found' };
  };
  const { forwarder } = makeForwarder({ api, targetThreadId: 7 });

  await assert.rejects(
    forwarder.handle(makeMessage({ photo: [{ file_id: 'p1' }] })),
    (error) => error.description === 'Bad Request: chat not found',
  );
});

test('bot API errors are rethrown when no thread is configured', async () => {
  const api = fakeApi();
  api.copyMessage = async () => {
    throw { description: 'Bad Request: chat not found' };
  };
  const { forwarder } = makeForwarder({ api });

  await assert.rejects(
    forwarder.handle(makeMessage({ photo: [{ file_id: 'p1' }] })),
    (error) => error.description === 'Bad Request: chat not found',
  );
});

test('a missing target chat fails fast', () => {
  assert.throws(
    () => createForwarder({ api: fakeApi(), kv: fakeKv(), targetChatId: 0 }),
    /TARGET_CHAT_ID/,
  );
});

test('the hint is sent once per chat', async () => {
  const { api, forwarder } = makeForwarder();

  await forwarder.handle(makeMessage({ photo: [{ file_id: 'p1' }], messageId: 1 }));
  await forwarder.handle(makeMessage({ photo: [{ file_id: 'p2' }], messageId: 2 }));

  assert.equal(
    texts(api).filter((text) => text.startsWith('Если хотите добавить')).length,
    1,
  );
});

test('unsupported content gets an explanation', async () => {
  const { api, forwarder } = makeForwarder();
  const message = makeMessage({ text: null });

  assert.equal(await forwarder.handle(message), 'unsupported');
  await forwarder.reportUnsupported(message);

  assert.equal(api.calls[0].params.chat_id, 5);
  assert.match(api.calls[0].params.text, /не поддерживается/);
});

test('a failure is reported to the sender', async () => {
  const { api, forwarder } = makeForwarder();

  await forwarder.reportFailure(makeMessage(), {
    description: 'Bad Request: chat not found',
  });

  assert.equal(api.calls[0].params.chat_id, 5);
  assert.match(api.calls[0].params.text, /Bad Request: chat not found/);
});

test('a failed failure report does not throw', async () => {
  const api = fakeApi();
  api.sendMessage = async () => {
    throw { description: 'bot was blocked by the user' };
  };
  const { forwarder } = makeForwarder({ api });

  await assert.doesNotReject(
    forwarder.reportFailure(makeMessage(), { description: 'boom' }),
  );
});
