import { escapeHtml } from './logic.js';

// The schedule API returns dates as `ДД.ММ.ГГГГ` with an optional qualifier,
// for example `10.10.2026 (утро 10-12)`. A single day can have several entries.
const DATE_PREFIX = /^(\d{2}\.\d{2}\.\d{4})/;

// Moscow is UTC+3 all year (no daylight saving), so the date can be computed
// from the UTC clock without a time-zone library.
const MOSCOW_UTC_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const SCHEDULE_SITE = 'https://mediahlg.ru';
export const SCHEDULE_API_URL = `${SCHEDULE_SITE}/api/bot/schedule`;
// Telegram Serverless cannot reach mediahlg.ru directly; this mirror returns
// the same public JSON payload.
export const SCHEDULE_API_FALLBACK_URL =
  'https://mediahlg-ru.translate.goog/api/bot/schedule?_x_tr_sl=ru&_x_tr_tl=en&_x_tr_hl=en';
export const SCHEDULE_API_URLS = [SCHEDULE_API_URL, SCHEDULE_API_FALLBACK_URL];

export async function loadSchedule(fetchFn) {
  let lastError = null;
  for (const url of SCHEDULE_API_URLS) {
    try {
      return await loadScheduleFrom(fetchFn, url);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

async function loadScheduleFrom(fetchFn, url) {
  const response = await fetchFn(url, {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(
      `Schedule API responded ${response.status} ${response.statusText}`,
    );
  }
  const data = await response.json();
  if (!Array.isArray(data)) {
    throw new Error('Schedule API returned a non-array payload');
  }
  return data;
}

export function todayInMoscow(nowMs) {
  return moscowDate(nowMs, 0);
}

export function tomorrowInMoscow(nowMs) {
  return moscowDate(nowMs, 1);
}

function moscowDate(nowMs, dayOffset) {
  const date = new Date(nowMs + MOSCOW_UTC_OFFSET_MS + dayOffset * DAY_MS);
  const day = String(date.getUTCDate()).padStart(2, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${day}.${month}.${date.getUTCFullYear()}`;
}

// Returns every entry of the nearest upcoming date (today or later, Moscow).
export function nearestEntries(entries, today) {
  if (!Array.isArray(entries)) {
    return [];
  }
  const todayKey = dateKey(today);
  if (todayKey === null) {
    return [];
  }
  let bestKey = null;
  let result = [];
  for (const entry of entries) {
    const date = dateOf(entry);
    const key = date ? dateKey(date) : null;
    if (key === null || key < todayKey) {
      continue;
    }
    if (bestKey === null || key < bestKey) {
      bestKey = key;
      result = [];
    }
    if (key === bestKey) {
      result.push(entry);
    }
  }
  return result;
}

function dateKey(text) {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(text);
  return match ? Number(`${match[3]}${match[2]}${match[1]}`) : null;
}

export function selectEntriesForDate(entries, date) {
  if (!Array.isArray(entries)) {
    return [];
  }
  return entries.filter((entry) => dateOf(entry) === date);
}

export function entriesForUsername(entries, username) {
  if (!Array.isArray(entries)) {
    return [];
  }
  const target = normalizeUsername(username);
  if (!target) {
    return [];
  }
  return entries
    .filter((entry) =>
      asList(entry?.on_duty).some(
        (person) => normalizeUsername(person) === target,
      ),
    )
    .sort((a, b) => entrySortKey(a) - entrySortKey(b));
}

function normalizeUsername(value) {
  return asText(value).replace(/^@/, '').toLowerCase();
}

function entrySortKey(entry) {
  const date = dateOf(entry);
  const key = date ? dateKey(date) : null;
  return key ?? Number.MAX_SAFE_INTEGER;
}

export function formatMyDutiesMessage(entries) {
  const dates = (Array.isArray(entries) ? entries : []).map(
    (entry) => `• ${escapeHtml(asText(entry?.date) || '—')}`,
  );
  return ['📅 Мои дежурства:', ...dates].join('\n');
}

export function formatDutyMessage(entry) {
  const date = asText(entry?.date) || '—';
  const onDuty = asList(entry?.on_duty);
  const songs = asList(entry?.songs);

  return [
    `📅 Дежурство на ${escapeHtml(date)}`,
    '',
    '👥 За экраном:',
    dutyLines(onDuty),
    '',
    '📝 Песни:',
    songLines(songs),
    '',
    '',
    '🔄 Актуальный график:',
    SCHEDULE_SITE,
  ].join('\n');
}

function dateOf(entry) {
  const match = DATE_PREFIX.exec(asText(entry?.date));
  return match ? match[1] : null;
}

function dutyLines(onDuty) {
  if (onDuty.length === 0) {
    return '❗ На эту дату дежурные не назначены.';
  }
  const lines = onDuty.map((name) => `• ${formatDutyPerson(name)}`);
  if (onDuty.length < 2) {
    lines.push('⚠️ Требуется ещё один служитель!');
  }
  return lines.join('\n');
}

// The schedule API sends a Telegram login when the user has one, otherwise
// a display name. Only login-shaped values become clickable mentions.
const TELEGRAM_USERNAME = /^@?([A-Za-z][A-Za-z0-9_]{4,31})$/;

function formatDutyPerson(value) {
  const match = TELEGRAM_USERNAME.exec(value);
  if (match) {
    const username = match[1];
    return `<a href="https://t.me/${username}">@${username}</a>`;
  }
  return escapeHtml(value);
}

function songLines(songs) {
  if (songs.length === 0) {
    return '• —';
  }
  return songs.map((song) => `• ${escapeHtml(song)}`).join('\n');
}

function asList(value) {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.map(asText).filter(Boolean);
}

function asText(value) {
  return typeof value === 'string' ? value.trim() : '';
}
