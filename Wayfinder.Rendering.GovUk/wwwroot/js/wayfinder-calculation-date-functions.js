/**
 * The built-in date functions, mirroring DateFunctions.cs. There is deliberately no today(): the
 * same expression must give the same answer every day, so a host passes the date it means.
 */
import { CalcDate, Dec, daysInMonth } from './wayfinder-calculation-values.js';

const FORMAT_TOKEN = /yyyy|MM|M|dd|d|[/\-. ]/g;
const TOKEN_GROUPS = { yyyy: '(?<y>[0-9]{4})', MM: '(?<m>[0-9]{2})', M: '(?<m>[0-9]{1,2})', dd: '(?<d>[0-9]{2})', d: '(?<d>[0-9]{1,2})' };
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');

/**
 * A format's pieces, or null when it is not one the language reads: nothing but yyyy, MM or M, dd or d, each
 * once, and / - . or a space between.
 */
function formatTokens(format) {
  const tokens = format.match(FORMAT_TOKEN) ?? [];
  if (tokens.join('') !== format) return null;
  const parts = tokens.filter((token) => TOKEN_GROUPS[token]).map((token) => token[0]);
  return parts.length === 3 && new Set(parts).size === 3 ? tokens : null;
}

/** The anchored pattern for a format, or null when the format is not one the language reads. */
function formatPattern(format) {
  const tokens = formatTokens(format);
  return tokens ? `^${tokens.map((token) => TOKEN_GROUPS[token] ?? escapeRegExp(token)).join('')}$` : null;
}

const pad = (n, width) => String(n).padStart(width, '0');
const FORMAT_PIECES = { yyyy: (d) => pad(d.year, 4), MM: (d) => pad(d.month, 2), M: (d) => String(d.month), dd: (d) => pad(d.day, 2), d: (d) => String(d.day) };

function part(read) {
  return (args) => {
    args.requireCount(1);
    return Dec.fromNumber(read(args.date(0)));
  };
}

function shift(move) {
  return (args) => {
    args.requireCount(2);
    const date = args.date(0);
    const amount = args.whole(1);
    const moved = move(date, amount);
    if (!moved) args.fail(`${args.name}() goes past the dates the language supports (0001-01-01 to 9999-12-31)`);
    return moved;
  };
}

function addMonths(date, months) {
  const total = date.year * 12 + (date.month - 1) + months;
  const year = Math.floor(total / 12);
  const month = total - year * 12 + 1;
  return year < 1 || year > 9999 ? null : CalcDate.of(year, month, Math.min(date.day, daysInMonth(year, month)));
}

function whole(count) {
  return (args) => {
    args.requireCount(2);
    const from = args.date(0);
    const to = args.date(1);
    return Dec.fromNumber(to.cmp(from) >= 0 ? count(from, to) : -count(to, from));
  };
}

const monthDayBefore = (to, from) => to.month < from.month || (to.month === from.month && to.day < from.day);

export const dateFunctions = {
  date(args) {
    args.requireCount(3);
    const year = args.whole(0);
    const month = args.whole(1);
    const day = args.whole(2);
    return CalcDate.of(year, month, day) ?? args.fail(`date() has no date ${year}-${month}-${day}`);
  },
  parseDate(args) {
    args.requireCount(2);
    const text = args.text(0);
    const format = args.text(1);
    const pattern = formatPattern(format);
    if (!pattern) args.fail(`parseDate() format '${format}' must use yyyy, MM or M, dd or d once each, with / - . or space between`);
    const match = new RegExp(pattern).exec(text);
    const date = match ? CalcDate.of(Number(match.groups.y), Number(match.groups.m), Number(match.groups.d)) : null;
    return date ?? args.fail(`parseDate() cannot read '${text}' as ${format}`);
  },
  formatDate(args) {
    args.requireCount(2);
    const date = args.date(0);
    const format = args.text(1);
    const tokens = formatTokens(format);
    if (!tokens) args.fail(`formatDate() format '${format}' must use yyyy, MM or M, dd or d once each, with / - . or space between`);
    return tokens.map((token) => (FORMAT_PIECES[token] ? FORMAT_PIECES[token](date) : token)).join('');
  },
  year: part((date) => date.year),
  month: part((date) => date.month),
  day: part((date) => date.day),
  addDays: shift((date, days) => CalcDate.fromDayNumber(date.dayNumber + days)),
  addMonths: shift(addMonths),
  addYears: shift((date, years) => addMonths(date, years * 12)),
  daysBetween(args) {
    args.requireCount(2);
    const from = args.date(0);
    return Dec.fromNumber(args.date(1).dayNumber - from.dayNumber);
  },
  wholeMonthsBetween: whole((from, to) => (to.year - from.year) * 12 + to.month - from.month - (to.day < from.day ? 1 : 0)),
  wholeYearsBetween: whole((from, to) => to.year - from.year - (monthDayBefore(to, from) ? 1 : 0)),
};
