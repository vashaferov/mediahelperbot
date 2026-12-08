import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

const SCRIPT = 'scripts/write-config.mjs';

function cleanEnv(overrides) {
  const base = { PATH: process.env.PATH };
  const env = { ...base, ...overrides };
  return env;
}

function runScript(env, output) {
  return execFileSync(process.execPath, [SCRIPT, output], {
    env: cleanEnv(env),
    encoding: 'utf8',
  });
}

function configPath() {
  return path.join(mkdtempSync(path.join(tmpdir(), 'mh-config-')), 'config.js');
}

function readConfig(file) {
  return readFileSync(file, 'utf8');
}

test('writes chat, thread, schedule thread and allowlist', () => {
  const file = configPath();

  runScript(
    {
      TARGET_CHAT_ID: '-1002421282370',
      TARGET_THREAD_ID: '2',
      TARGET_THREAD_SCHEDULE_ID: '3',
      ALLOWED_USER_IDS: '1, 2',
    },
    file,
  );

  const content = readConfig(file);
  assert.match(content, /export const TARGET_CHAT_ID = -1002421282370;/);
  assert.match(content, /export const TARGET_THREAD_ID = 2;/);
  assert.match(content, /export const TARGET_THREAD_SCHEDULE_ID = 3;/);
  assert.match(content, /export const ALLOWED_USER_IDS = \[1, 2\];/);
});

test('empty thread becomes null and empty allowlist becomes everyone', () => {
  const file = configPath();

  runScript({ TARGET_CHAT_ID: '-100', TARGET_THREAD_SCHEDULE_ID: '3' }, file);

  const content = readConfig(file);
  assert.match(content, /export const TARGET_THREAD_ID = null;/);
  assert.match(content, /export const ALLOWED_USER_IDS = \[\];/);
});

test('a missing schedule thread fails the deploy step', () => {
  assert.throws(
    () => runScript({ TARGET_CHAT_ID: '-100' }, configPath()),
    (error) =>
      error.status === 1 &&
      /TARGET_THREAD_SCHEDULE_ID is required/.test(String(error.stderr)),
  );
});

test('a missing chat id fails the deploy step', () => {
  assert.throws(
    () => runScript({}, configPath()),
    (error) =>
      error.status === 1 &&
      /TARGET_CHAT_ID is required/.test(String(error.stderr)),
  );
});

test('a non-integer value fails the deploy step', () => {
  assert.throws(
    () => runScript({ TARGET_CHAT_ID: '-100', TARGET_THREAD_ID: 'topic' }, configPath()),
    (error) =>
      error.status === 1 &&
      /TARGET_THREAD_ID must be an integer/.test(String(error.stderr)),
  );
});
