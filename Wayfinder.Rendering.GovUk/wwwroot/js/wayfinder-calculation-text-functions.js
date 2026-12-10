/**
 * The built-in text functions, mirroring TextFunctions.cs. Culture-invariant and ordinal; positions
 * and lengths count UTF-16 code units, which both runtimes share; out-of-range positions clamp.
 * No result may be longer than MAX_LENGTH, checked before it is built.
 */
import { Dec, WHITE_SPACE } from './wayfinder-calculation-values.js';

const MAX_LENGTH = 100000;
const EDGE_SPACE = new RegExp(`^[${WHITE_SPACE}]+|[${WHITE_SPACE}]+$`, 'g');
const ALL_SPACE = new RegExp(`^[${WHITE_SPACE}]*$`);
const STRICT_NUMBER = /^-?[0-9]+(\.[0-9]+)?$/;

// C#'s invariant casing maps one character to one character and leaves out the Turkish dotted
// and dotless i. JS's full mapping can change length ('ß' -> 'SS'), so a multi-character result
// keeps the original character. Checked against .NET for every code point, the only other
// differences are below: dotless i stays as it is, and the Greek letters with iota subscript take
// their one-character capital.
const UPPER_EXCEPTIONS = { '\u0131': '\u0131', '\u1FB3': '\u1FBC', '\u1FC3': '\u1FCC', '\u1FF3': '\u1FFC' };
for (const base of [0x1f80, 0x1f90, 0x1fa0]) {
  for (let i = 0; i < 8; i++) UPPER_EXCEPTIONS[String.fromCodePoint(base + i)] = String.fromCodePoint(base + 8 + i);
}

function mapCase(text, map, exceptions) {
  let result = '';
  for (const ch of text) {
    const mapped = exceptions[ch] ?? map(ch);
    result += exceptions[ch] || [...mapped].length === 1 ? mapped : ch;
  }

  return result;
}

const clamp = (value, low, high) => Math.min(Math.max(value, low), high);
const isBlank = (value) => value === null || value === undefined || (typeof value === 'string' && ALL_SPACE.test(value));

function bounded(args, length, build) {
  if (length > MAX_LENGTH) args.fail(`${args.name}() would make text longer than ${MAX_LENGTH} characters`);
  return build();
}

function occurrences(text, find) {
  let count = 0;
  for (let at = text.indexOf(find); at >= 0; at = text.indexOf(find, at + find.length)) count++;
  return count;
}

function single(fn) {
  return (args) => {
    args.requireCount(1);
    return fn(args.text(0));
  };
}

function pair(fn) {
  return (args) => {
    args.requireCount(2);
    return fn(args.text(0), args.text(1));
  };
}

export const textFunctions = {
  trim: single((text) => text.replace(EDGE_SPACE, '')),
  upper: single((text) => mapCase(text, (ch) => ch.toUpperCase(), UPPER_EXCEPTIONS)),
  lower: single((text) => mapCase(text, (ch) => ch.toLowerCase(), {})),
  len: single((text) => Dec.fromNumber(text.length)),
  left(args) {
    args.requireCount(2);
    const text = args.text(0);
    return text.slice(0, clamp(args.whole(1), 0, text.length));
  },
  right(args) {
    args.requireCount(2);
    const text = args.text(0);
    return text.slice(text.length - clamp(args.whole(1), 0, text.length));
  },
  mid(args) {
    args.requireCount(3);
    const text = args.text(0);
    const from = clamp(args.whole(1) - 1, 0, text.length);
    return text.slice(from, from + clamp(args.whole(2), 0, text.length - from));
  },
  concat(args) {
    args.requireAtLeast(2);
    const parts = Array.from({ length: args.count }, (_, i) => args.text(i));
    return bounded(args, parts.reduce((sum, part) => sum + part.length, 0), () => parts.join(''));
  },
  replace(args) {
    args.requireCount(3);
    const text = args.text(0);
    const find = args.text(1);
    const replacement = args.text(2);
    if (find.length === 0) args.fail('replace() needs text to find');
    const length = text.length + occurrences(text, find) * (replacement.length - find.length);
    return bounded(args, length, () => text.split(find).join(replacement));
  },
  replaceMatches(args) {
    args.requireCount(3);
    const text = args.text(0);
    const pattern = args.text(1);
    const replacement = args.text(2);
    // No evaluation timeout here, as for matches(): JS RegExp has none, and this runtime only previews.
    let re;
    try {
      re = new RegExp(pattern, 'g');
    } catch (ex) {
      args.fail(`replaceMatches() has an invalid pattern '${pattern}': ${ex.message}`);
    }

    const found = [...text.matchAll(re)];
    if (found.some((match) => match[0].length === 0)) {
      args.fail(`replaceMatches() pattern '${pattern}' matches nothing at all; it must match at least one character`);
    }

    const length = text.length + found.reduce((sum, match) => sum + replacement.length - match[0].length, 0);
    // A function, so the replacement is literal: $1 and $& are not read, as in the C# runtime.
    return bounded(args, length, () => text.replace(re, () => replacement));
  },
  padLeft(args) {
    args.requireCount(3);
    const text = args.text(0);
    const width = args.whole(1);
    const padding = args.text(2);
    if (padding.length !== 1) args.fail('padLeft() needs exactly one padding character');
    return bounded(args, width, () => text.padStart(width, padding));
  },
  startsWith: pair((text, prefix) => text.startsWith(prefix)),
  endsWith: pair((text, suffix) => text.endsWith(suffix)),
  contains: pair((text, part) => text.includes(part)),
  isBlank(args) {
    args.requireCount(1);
    return isBlank(args.value(0));
  },
  coalesce(args) {
    args.requireAtLeast(2);
    for (let i = 0; i < args.count; i++) {
      const value = args.value(i);
      if (!isBlank(value)) return value;
    }

    return null;
  },
  number(args) {
    args.requireCount(1);
    const text = args.text(0);
    if (!STRICT_NUMBER.test(text)) args.fail(`number() cannot read '${text}' as a number`);
    return Dec.fromString(text);
  },
  text(args) {
    args.requireCount(2);
    const number = args.number(0);
    const places = args.whole(1);
    if (places < 0 || places > 12) args.fail('text() takes 0 to 12 decimal places');
    // The decimal never prints a negative zero, so text(-0.001, 2) is '0.00' as in C#.
    const [whole, fraction = ''] = number.round(places).toString().split('.');
    return places === 0 ? whole : `${whole}.${fraction.padEnd(places, '0')}`;
  },
};
