import assert from 'node:assert/strict';
import test from 'node:test';

import {
  SCHEDULE_API_FALLBACK_URL,
  SCHEDULE_API_URL,
  formatDutyMessage,
  loadSchedule,
  nearestEntries,
  selectEntriesForDate,
  todayInMoscow,
  tomorrowInMoscow,
} from '../tgcloud/lib/schedule.js';

const ENTRIES = [
  { date: '09.12.2026 (утро 10-12)', on_duty: ['Анна'], songs: [] },
  { date: '09.12.2026 (вечер 18-22)', on_duty: ['Борис'], songs: [] },
  { date: '10.12.2026', on_duty: [], songs: [] },
];

function lines(...values) {
  return values.join('\n');
}

test('tomorrowInMoscow uses the next Moscow date at the 12:00 MSK tick', () => {
  assert.equal(tomorrowInMoscow(Date.UTC(2026, 11, 8, 9, 0)), '09.12.2026');
});

test('tomorrowInMoscow is already tomorrow after Moscow midnight', () => {
  // 22:00 UTC on 8 Dec is 01:00 MSK on 9 Dec.
  assert.equal(tomorrowInMoscow(Date.UTC(2026, 11, 8, 22, 0)), '10.12.2026');
});

test('tomorrowInMoscow keeps today just before Moscow midnight', () => {
  // 20:59 UTC on 8 Dec is 23:59 MSK on 8 Dec.
  assert.equal(tomorrowInMoscow(Date.UTC(2026, 11, 8, 20, 59)), '09.12.2026');
});

test('tomorrowInMoscow rolls over the year', () => {
  assert.equal(tomorrowInMoscow(Date.UTC(2026, 11, 31, 9, 0)), '01.01.2027');
});

test('todayInMoscow uses the current Moscow date', () => {
  assert.equal(todayInMoscow(Date.UTC(2026, 11, 8, 20, 59)), '08.12.2026');
  assert.equal(todayInMoscow(Date.UTC(2026, 11, 8, 21, 0)), '09.12.2026');
});

test('nearestEntries returns every entry of the nearest upcoming date', () => {
  const entries = [
    { date: '08.12.2026', on_duty: ['Сегодня'], songs: [] },
    { date: '09.12.2026 (утро)', on_duty: ['Анна'], songs: [] },
    { date: '09.12.2026 (вечер)', on_duty: ['Борис'], songs: [] },
    { date: '10.12.2026', on_duty: ['Завтра'], songs: [] },
  ];

  assert.deepEqual(
    nearestEntries(entries, '08.12.2026').map((entry) => entry.date),
    ['08.12.2026'],
  );
  assert.deepEqual(
    nearestEntries(entries, '09.12.2026').map((entry) => entry.date),
    ['09.12.2026 (утро)', '09.12.2026 (вечер)'],
  );
});

test('nearestEntries skips past and malformed dates', () => {
  const entries = [
    { date: '07.12.2026', on_duty: [], songs: [] },
    { date: '09/12/2026', on_duty: [], songs: [] },
    { date: '10.12.2026 (утро)', on_duty: [], songs: [] },
  ];

  assert.deepEqual(
    nearestEntries(entries, '08.12.2026').map((entry) => entry.date),
    ['10.12.2026 (утро)'],
  );
  assert.deepEqual(nearestEntries(entries, '11.12.2026'), []);
  assert.deepEqual(nearestEntries(null, '08.12.2026'), []);
  assert.deepEqual(nearestEntries(entries, 'bad'), []);
});

test('loadSchedule returns the API array', async () => {
  let request = null;
  const entries = [{ date: '10.12.2026' }];
  const result = await loadSchedule(async (url, options) => {
    request = { url, options };
    return { ok: true, json: async () => entries };
  });

  assert.deepEqual(result, entries);
  assert.equal(request.url, SCHEDULE_API_URL);
  assert.deepEqual(request.options, { headers: { Accept: 'application/json' } });
});

test('loadSchedule falls back to the mirror when the direct API fails', async () => {
  const urls = [];
  const entries = [{ date: '10.12.2026' }];
  const result = await loadSchedule(async (url) => {
    urls.push(url);
    if (urls.length === 1) {
      throw new Error('fetch: request failed');
    }
    return { ok: true, json: async () => entries };
  });

  assert.deepEqual(result, entries);
  assert.deepEqual(urls, [SCHEDULE_API_URL, SCHEDULE_API_FALLBACK_URL]);
});

test('loadSchedule rejects non-200 and non-array responses', async () => {
  await assert.rejects(
    loadSchedule(async () => ({ ok: false, status: 503, statusText: 'Unavailable' })),
    /503 Unavailable/,
  );
  await assert.rejects(
    loadSchedule(async () => ({ ok: true, json: async () => ({}) })),
    /non-array/,
  );
});

test('selectEntriesForDate keeps every entry of that day', () => {
  const result = selectEntriesForDate(ENTRIES, '09.12.2026');

  assert.deepEqual(
    result.map((entry) => entry.date),
    ['09.12.2026 (утро 10-12)', '09.12.2026 (вечер 18-22)'],
  );
});

test('selectEntriesForDate ignores other and malformed dates', () => {
  assert.deepEqual(selectEntriesForDate(ENTRIES, '11.12.2026'), []);
  assert.deepEqual(selectEntriesForDate([{ date: '09/12/2026' }], '09.12.2026'), []);
  assert.deepEqual(selectEntriesForDate(null, '09.12.2026'), []);
});

test('formatDutyMessage renders the full message for two or more people', () => {
  const text = formatDutyMessage({
    date: '10.10.2026 (утро 10-12)',
    on_duty: ['Имя 1', 'Имя 2'],
    songs: ['Песня 1', 'Песня 2'],
  });

  assert.equal(
    text,
    lines(
      '📅 Дежурство на 10.10.2026 (утро 10-12)',
      '',
      '👥 За экраном:',
      '• Имя 1',
      '• Имя 2',
      '',
      '📝 Песни:',
      '• Песня 1',
      '• Песня 2',
      '',
      '',
      '🔄 Актуальный график:',
      'https://mediahlg.ru',
    ),
  );
});

test('formatDutyMessage lists every name when there are more than two', () => {
  const text = formatDutyMessage({
    date: '10.10.2026',
    on_duty: ['Имя 1', 'Имя 2', 'Имя 3'],
    songs: [],
  });

  assert.match(text, /• Имя 1\n• Имя 2\n• Имя 3\n\n📝 Песни:/);
  assert.doesNotMatch(text, /Требуется ещё один служитель/);
});

test('formatDutyMessage links Telegram logins and keeps names as text', () => {
  const text = formatDutyMessage({
    date: '10.10.2026',
    on_duty: ['vashaferov', '@Ivan_2026', 'Имя & Ко', 'Анна'],
    songs: [],
  });

  assert.ok(
    text.includes('• <a href="https://t.me/vashaferov">@vashaferov</a>'),
  );
  assert.ok(
    text.includes('• <a href="https://t.me/Ivan_2026">@Ivan_2026</a>'),
  );
  assert.ok(text.includes('• Имя &amp; Ко'));
  assert.ok(text.includes('• Анна'));
  assert.doesNotMatch(text, /href="[^"]*">@Анна/);
});

test('formatDutyMessage asks for another person when only one is on duty', () => {
  const text = formatDutyMessage({
    date: '10.10.2026',
    on_duty: ['Имя 1'],
    songs: ['Песня 1'],
  });

  assert.equal(
    text,
    lines(
      '📅 Дежурство на 10.10.2026',
      '',
      '👥 За экраном:',
      '• Имя 1',
      '⚠️ Требуется ещё один служитель!',
      '',
      '📝 Песни:',
      '• Песня 1',
      '',
      '',
      '🔄 Актуальный график:',
      'https://mediahlg.ru',
    ),
  );
});

test('formatDutyMessage reports a day without anyone on duty', () => {
  const text = formatDutyMessage({
    date: '10.10.2026',
    on_duty: [],
    songs: [],
  });

  assert.equal(
    text,
    lines(
      '📅 Дежурство на 10.10.2026',
      '',
      '👥 За экраном:',
      '❗ На эту дату дежурные не назначены.',
      '',
      '📝 Песни:',
      '• —',
      '',
      '',
      '🔄 Актуальный график:',
      'https://mediahlg.ru',
    ),
  );
});

test('formatDutyMessage lists every song the API returned', () => {
  const songs = ['1', '2', '3', '4', '5', '6', '7'];
  const text = formatDutyMessage({ date: '10.10.2026', on_duty: [], songs });

  for (const song of songs) {
    assert.ok(text.includes(`• ${song}\n`), `song ${song} is listed`);
  }
});

test('formatDutyMessage escapes HTML in the API data', () => {
  const text = formatDutyMessage({
    date: '10.10.2026 <вечер>',
    on_duty: ['Имя & Ко'],
    songs: ['<b>Песня</b>'],
  });

  assert.ok(text.includes('📅 Дежурство на 10.10.2026 &lt;вечер&gt;'));
  assert.ok(text.includes('• Имя &amp; Ко'));
  assert.ok(text.includes('• &lt;b&gt;Песня&lt;/b&gt;'));
});

test('formatDutyMessage tolerates missing or malformed fields', () => {
  const text = formatDutyMessage({ date: 42, on_duty: 'Имя', songs: null });

  assert.ok(text.includes('📅 Дежурство на —'));
  assert.ok(text.includes('❗ На эту дату дежурные не назначены.'));
  assert.ok(text.includes('📝 Песни:\n• —'));
});
