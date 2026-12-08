import { escapeHtml } from './logic.js';

// The schedule API returns dates as `ДД.ММ.ГГГГ` with an optional qualifier,
// for example `10.10.2026 (утро 10-12)`. A single day can have several entries.
const DATE_PREFIX = /^(\d{2}\.\d{2}\.\d{4})/;

// Moscow is UTC+3 all year (no daylight saving), so the date can be computed
// from the UTC clock without a time-zone library.
const MOSCOW_UTC_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const SCHEDULE_SITE = 'https://mediahlg.ru';

export function tomorrowInMoscow(nowMs) {
  const tomorrow = new Date(nowMs + MOSCOW_UTC_OFFSET_MS + DAY_MS);
  const day = String(tomorrow.getUTCDate()).padStart(2, '0');
  const month = String(tomorrow.getUTCMonth() + 1).padStart(2, '0');
  return `${day}.${month}.${tomorrow.getUTCFullYear()}`;
}

export function selectEntriesForDate(entries, date) {
  if (!Array.isArray(entries)) {
    return [];
  }
  return entries.filter((entry) => dateOf(entry) === date);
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
  const lines = onDuty.map((name) => `• ${escapeHtml(name)}`);
  if (onDuty.length < 2) {
    lines.push('⚠️ Требуется ещё один служитель!');
  }
  return lines.join('\n');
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
