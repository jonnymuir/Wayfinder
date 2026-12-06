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

const INT_MIN = Dec.fromString('-2147483648');
const INT_MAX = Dec.fromString('2147483647');
const isWholeInt = (dec) => dec.eq(dec.floor()) && dec.cmp(INT_MIN) >= 0 && dec.cmp(INT_MAX) <= 0;

/** Unicode White_Space, the set C#'s char.IsWhiteSpace uses. JS's own trim() differs (it strips U+FEFF and keeps U+0085). */
export const WHITE_SPACE = '\\t-\\r \\u0085\\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000';

export function toDec(value, context) {
  if (value instanceof Dec) return value;
  throw new CalculationError(
    `Expected a number but got ${value === null || value === undefined ? 'nothing' : `'${value}'`} in ${context}.`,
  );
}

export function toBool(value, context) {
  if (typeof value === 'boolean') return value;
  throw new CalculationError(
    `Expected true/false but got ${value === null || value === undefined ? 'nothing' : `'${value}'`} in ${context}.`,
  );
}

export function toStr(value, context) {
  if (typeof value === 'string') return value;
  throw new CalculationError(
    `Expected a string but got ${value === null || value === undefined ? 'nothing' : `'${value}'`} in ${context}.`,
  );
}

export function toInteger(value, context) {
  const dec = toDec(value, context);
  if (!isWholeInt(dec)) {
    throw new CalculationError(`Expected a whole number in ${context}.`);
  }

  return dec.toNumber();
}
