/**
 * Values in the Wayfinder calculation language's JavaScript runtime: the fixed-point decimal, the
 * error type, and the type checks. Mirrors CalculationValues.cs: a value is used as a number,
 * true/false or text only if it already is one, so nothing is ever coerced.
 */

export class CalculationError extends Error {}

const SCALE = 12;
const ONE = 10n ** BigInt(SCALE);

/** Fixed-point decimal value: mantissa scaled by 10^12. */
export class Dec {
  constructor(mantissa) {
    this.m = mantissa;
  }

  static fromString(text) {
    const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text.trim());
    if (!match) {
      throw new CalculationError(`Invalid number '${text}'.`);
    }

    const [, sign, whole, fraction = ''] = match;
    const digits = fraction.length > SCALE ? fraction.slice(0, SCALE) : fraction.padEnd(SCALE, '0');
    let mantissa = BigInt(whole) * ONE + BigInt(digits === '' ? 0 : digits);
    if (fraction.length > SCALE && Number(fraction[SCALE]) >= 5) {
      mantissa += 1n;
    }

    return new Dec(sign === '-' ? -mantissa : mantissa);
  }

  static fromNumber(value) {
    if (!Number.isFinite(value)) {
      throw new CalculationError(`Cannot convert ${value} to a decimal.`);
    }

    return Dec.fromString(value.toFixed(SCALE));
  }

  toNumber() {
    return Number(this.m) / Number(ONE);
  }

  toString() {
    const negative = this.m < 0n;
    const abs = negative ? -this.m : this.m;
    const whole = abs / ONE;
    const fraction = (abs % ONE).toString().padStart(SCALE, '0').replace(/0+$/, '');
    return `${negative ? '-' : ''}${whole}${fraction ? '.' + fraction : ''}`;
  }

  add(other) {
    return new Dec(this.m + other.m);
  }

  sub(other) {
    return new Dec(this.m - other.m);
  }

  mul(other) {
    return new Dec(divRoundHalfAway(this.m * other.m, ONE));
  }

  div(other) {
    if (other.m === 0n) {
      throw new CalculationError('Division by zero.');
    }

    return new Dec(divRoundHalfAway(this.m * ONE, other.m));
  }

  neg() {
    return new Dec(-this.m);
  }

  abs() {
    return this.m < 0n ? this.neg() : this;
  }

  floor() {
    const remainder = ((this.m % ONE) + ONE) % ONE;
    return new Dec(this.m - remainder);
  }

  round(places) {
    const factor = 10n ** BigInt(SCALE - places);
    return new Dec(divRoundHalfAway(this.m, factor) * factor);
  }

  cmp(other) {
    return this.m < other.m ? -1 : this.m > other.m ? 1 : 0;
  }

  eq(other) {
    return this.m === other.m;
  }
}

Dec.zero = new Dec(0n);

function divRoundHalfAway(numerator, denominator) {
  const negative = numerator < 0n !== denominator < 0n;
  const n = numerator < 0n ? -numerator : numerator;
  const d = denominator < 0n ? -denominator : denominator;
  const quotient = n / d;
  const remainder = n % d;
  const rounded = remainder * 2n >= d ? quotient + 1n : quotient;
  return negative ? -rounded : rounded;
}

/**
 * A date: its own kind of value, never text or a number. Mirrors C#'s DateOnly, including its
 * range (0001-01-01 to 9999-12-31). Days are counted with Howard Hinnant's civil-date algorithms,
 * so arithmetic is exact integers with no time zone, unlike JS Date.
 */
export class CalcDate {
  constructor(year, month, day) {
    this.year = year;
    this.month = month;
    this.day = day;
    this.dayNumber = daysFromCivil(year, month, day);
  }

  /** The date, or null when there is no such day in the supported range. */
  static of(year, month, day) {
    const valid = year >= 1 && year <= 9999 && month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);
    return valid ? new CalcDate(year, month, day) : null;
  }

  static fromDayNumber(dayNumber) {
    if (dayNumber < MIN_DAY || dayNumber > MAX_DAY) return null;
    const { year, month, day } = civilFromDays(dayNumber);
    return new CalcDate(year, month, day);
  }

  cmp(other) {
    return Math.sign(this.dayNumber - other.dayNumber);
  }

  toString() {
    const pad = (n, width) => String(n).padStart(width, '0');
    return `${pad(this.year, 4)}-${pad(this.month, 2)}-${pad(this.day, 2)}`;
  }
}

export const isLeapYear = (year) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
export const daysInMonth = (year, month) => [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];

function daysFromCivil(year, month, day) {
  const y = month <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yearOfEra = y - era * 400;
  const dayOfYear = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
  const dayOfEra = yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
  return era * 146097 + dayOfEra;
}

function civilFromDays(days) {
  const era = Math.floor(days / 146097);
  const dayOfEra = days - era * 146097;
  const yearOfEra = Math.floor((dayOfEra - Math.floor(dayOfEra / 1460) + Math.floor(dayOfEra / 36524) - Math.floor(dayOfEra / 146096)) / 365);
  const dayOfYear = dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100));
  const mp = Math.floor((5 * dayOfYear + 2) / 153);
  const day = dayOfYear - Math.floor((153 * mp + 2) / 5) + 1;
  const month = mp < 10 ? mp + 3 : mp - 9;
  return { year: yearOfEra + era * 400 + (month <= 2 ? 1 : 0), month, day };
}

const MIN_DAY = daysFromCivil(1, 1, 1);
const MAX_DAY = daysFromCivil(9999, 12, 31);

/**
 * A date as it crosses JSON, { "$date": "yyyy-MM-dd" }, read as a CalcDate; null for anything else.
 * Mirrors CalculationScopeJson.DateTag in C#. A malformed date is an error, never text.
 */
export function dateFromJson(value) {
  if (!isDateTag(value)) return null;
  const match = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(value.$date);
  const date = match ? CalcDate.of(Number(match[1]), Number(match[2]), Number(match[3])) : null;
  if (!date) throw new CalculationError(`'${value.$date}' is not a date written as yyyy-MM-dd.`);
  return date;
}

function isDateTag(value) {
  const keys = value !== null && typeof value === 'object' ? Object.keys(value) : [];
  return keys.length === 1 && keys[0] === '$date' && typeof value.$date === 'string';
}

const INT_MIN = Dec.fromString('-2147483648');
const INT_MAX = Dec.fromString('2147483647');
const isWholeInt = (dec) => dec.eq(dec.floor()) && dec.cmp(INT_MIN) >= 0 && dec.cmp(INT_MAX) <= 0;

/** Unicode White_Space, the set C#'s char.IsWhiteSpace uses. JS's own trim() differs (it strips U+FEFF and keeps U+0085). */
export const WHITE_SPACE = '\\t-\\r \\u0085\\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000';

/** How a value appears in an error message, as CalculationValues.Describe gives it in C#. */
export const describe = (value) => (value === null || value === undefined ? 'nothing' : `'${value}'`);

export function toDec(value, context) {
  if (value instanceof Dec) return value;
  throw new CalculationError(
    `Expected a number but got ${describe(value)} in ${context}.`,
  );
}

export function toBool(value, context) {
  if (typeof value === 'boolean') return value;
  throw new CalculationError(
    `Expected true/false but got ${describe(value)} in ${context}.`,
  );
}

export function toStr(value, context) {
  if (typeof value === 'string') return value;
  throw new CalculationError(
    `Expected a string but got ${describe(value)} in ${context}.`,
  );
}

export function toDate(value, context) {
  if (value instanceof CalcDate) return value;
  throw new CalculationError(`Expected a date but got ${describe(value)} in ${context}.`);
}

export function toInteger(value, context) {
  const dec = toDec(value, context);
  if (!isWholeInt(dec)) {
    throw new CalculationError(`Expected a whole number in ${context}.`);
  }

  return dec.toNumber();
}
