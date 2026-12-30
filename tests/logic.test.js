import assert from 'node:assert/strict';
import test from 'node:test';

import {
  errorDescription,
  escapeHtml,
  isAllowed,
  isCommand,
  isComment,
  isMyScheduleCommand,
  isNextScheduleCommand,
  isPrivateChat,
  isStartCommand,
  mediaOf,
  senderLink,
  shouldForward,
} from '../tgcloud/lib/logic.js';

test('senderLink prefers the username', () => {
  assert.equal(
    senderLink({ id: 42, username: 'tester' }),
    '<a href="https://t.me/tester">@tester</a>',
  );
});

test('senderLink falls back to the user id', () => {
  assert.equal(
    senderLink({ id: 42, username: null }),
    '<a href="tg://user?id=42">id42</a>',
  );
});

test('escapeHtml neutralizes markup', () => {
  assert.equal(escapeHtml('<b>a & b</b>'), '&lt;b&gt;a &amp; b&lt;/b&gt;');
});

test('isAllowed treats an empty list as everyone', () => {
  assert.equal(isAllowed(42, []), true);
  assert.equal(isAllowed(42, [1, 42]), true);
  assert.equal(isAllowed(42, [1]), false);
});

test('isCommand detects bot commands', () => {
  assert.equal(isCommand({ entities: [{ type: 'bot_command' }] }), true);
  assert.equal(isCommand({ entities: [{ type: 'bold' }] }), false);
  assert.equal(isCommand({}), false);
});

test('isStartCommand matches /start variants only', () => {
  assert.equal(isStartCommand({ text: '/start' }), true);
  assert.equal(isStartCommand({ text: ' /start@mhlgtest_bot' }), true);
  assert.equal(isStartCommand({ text: '/start payload' }), true);
  assert.equal(isStartCommand({ text: '/status' }), false);
  assert.equal(isStartCommand({ text: 'start' }), false);
  assert.equal(isStartCommand({}), false);
});

test('isNextScheduleCommand matches /nextschedule variants only', () => {
  assert.equal(isNextScheduleCommand({ text: '/nextschedule' }), true);
  assert.equal(isNextScheduleCommand({ text: ' /nextschedule@mhlgtest_bot' }), true);
  assert.equal(isNextScheduleCommand({ text: '/nextschedule extra' }), true);
  assert.equal(isNextScheduleCommand({ text: '/nextschedule2' }), false);
  assert.equal(isNextScheduleCommand({ text: '/schedule' }), false);
  assert.equal(isNextScheduleCommand({}), false);
});

test('isMyScheduleCommand matches /myschedule variants only', () => {
  assert.equal(isMyScheduleCommand({ text: '/myschedule' }), true);
  assert.equal(isMyScheduleCommand({ text: ' /myschedule@mhlgtest_bot' }), true);
  assert.equal(isMyScheduleCommand({ text: '/myschedule extra' }), true);
  assert.equal(isMyScheduleCommand({ text: '/myschedule2' }), false);
  assert.equal(isMyScheduleCommand({ text: '/nextschedule' }), false);
  assert.equal(isMyScheduleCommand({}), false);
});

test('isPrivateChat detects private chats and falls back to matching ids', () => {
  assert.equal(isPrivateChat({ chat: { id: 42, type: 'private' }, from: { id: 42 } }), true);
  assert.equal(isPrivateChat({ chat: { id: -1, type: 'group' }, from: { id: 42 } }), false);
  assert.equal(isPrivateChat({ chat: { id: 42 }, from: { id: 42 } }), true);
  assert.equal(isPrivateChat({ chat: { id: 5 }, from: { id: 42 } }), false);
  assert.equal(isPrivateChat({}, {}), false);
});

test('isComment requires the Комментарий: prefix and text after it', () => {
  assert.equal(isComment({ text: 'Комментарий: привет' }), true);
  assert.equal(isComment({ text: '  комментарий:  привет' }), true);
  assert.equal(isComment({ text: 'Комментарий:' }), false);
  assert.equal(isComment({ text: 'просто текст' }), false);
  assert.equal(isComment({}), false);
});

test('mediaOf picks the largest photo', () => {
  const media = mediaOf({ photo: [{ file_id: 'small' }, { file_id: 'large' }] });
  assert.deepEqual(media, { kind: 'photo', fileId: 'large' });
});

test('mediaOf supports video, document and audio', () => {
  assert.deepEqual(mediaOf({ video: { file_id: 'v1' } }), { kind: 'video', fileId: 'v1' });
  assert.deepEqual(mediaOf({ document: { file_id: 'd1' } }), { kind: 'document', fileId: 'd1' });
  assert.deepEqual(mediaOf({ audio: { file_id: 'a1' } }), { kind: 'audio', fileId: 'a1' });
});

test('mediaOf supports animations and stickers', () => {
  assert.deepEqual(mediaOf({ animation: { file_id: 'g1' } }), {
    kind: 'animation',
    fileId: 'g1',
  });
  assert.deepEqual(mediaOf({ sticker: { file_id: 's1' } }), {
    kind: 'sticker',
    fileId: 's1',
  });
});

test('mediaOf returns null for messages without media', () => {
  assert.equal(mediaOf({ text: 'hi' }), null);
});

test('errorDescription prefers the Bot API description', () => {
  assert.equal(errorDescription({ description: 'chat not found', message: 'x' }), 'chat not found');
  assert.equal(errorDescription({ message: 'boom' }), 'boom');
  assert.equal(errorDescription({}), 'unknown error');
});

test('shouldForward rejects the target chat, missing authors and strangers', () => {
  const base = {
    chat: { id: 5 },
    from: { id: 42 },
  };

  assert.equal(shouldForward(base, [], 100), true);
  assert.equal(shouldForward(base, [42], 100), true);
  assert.equal(shouldForward(base, [1], 100), false);
  assert.equal(shouldForward({ ...base, chat: { id: 100 } }, [], 100), false);
  assert.equal(shouldForward({ ...base, from: null }, [], 100), false);
});
