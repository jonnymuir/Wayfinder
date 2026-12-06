/**
 * The functions an expression can call, mirroring CalculationArguments.cs, CoreFunctions.cs and
 * CalculationFunctionRegistry.cs. lookup() is not here: its first argument names a table rather
 * than giving a value, so the evaluator handles it.
 */
import { dateFunctions } from './wayfinder-calculation-date-functions.js';
import { textFunctions } from './wayfinder-calculation-text-functions.js';
import { CalculationError, Dec, toBool, toDate, toDec, toInteger, toStr } from './wayfinder-calculation-values.js';

/**
 * The arguments of one call. Each is evaluated only when the function asks for it, in the order it
 * asks, so if() evaluates only the branch it takes. A function sees values, never the scope.
 */
export class CalculationArguments {
  constructor(name, count, evaluate, context) {
    this.name = name;
    this.count = count;
    this.evaluate = evaluate;
    this.context = context;
  }

  value(i) {
    return this.evaluate(i);
  }

  number(i) {
    return toDec(this.evaluate(i), this.context);
  }

  boolean(i) {
    return toBool(this.evaluate(i), this.context);
  }

  text(i) {
    return toStr(this.evaluate(i), this.context);
  }

  date(i) {
    return toDate(this.evaluate(i), this.context);
  }

  whole(i) {
    return toInteger(this.evaluate(i), this.context);
  }

  requireCount(expected) {
    if (this.count !== expected) {
      throw new CalculationError(`${this.name}() expects ${expected} argument(s), got ${this.count}, in ${this.context}.`);
    }
  }

  requireAtLeast(minimum) {
    if (this.count < minimum) {
      throw new CalculationError(`${this.name}() expects at least ${minimum} arguments in ${this.context}.`);
    }
  }

  fail(message) {
    throw new CalculationError(`${message} in ${this.context}.`);
  }
}

function fold(args, takeNext) {
  args.requireAtLeast(2);
  let result = args.number(0);
  for (let i = 1; i < args.count; i++) {
    const next = args.number(i);
    if (takeNext(next.cmp(result))) result = next;
  }

  return result;
}

function matches(args) {
  args.requireCount(2);
  const text = args.text(0);
  const pattern = args.text(1);
  // No evaluation timeout here (unlike the authoritative C# runtime's RegexPolicy.Timeout): JS
  // RegExp has no built-in cutoff. Harmless: this runtime is a non-authoritative preview
  // accelerator only (see the calculation-language guide), so a pathological pattern is at worst
  // a slow tab, never a trusted decision or a server-side hang.
  let re;
  try {
    re = new RegExp(pattern);
  } catch (ex) {
    throw new CalculationError(`matches() has an invalid pattern '${pattern}' in ${args.context}: ${ex.message}`);
  }

  return re.test(text);
}

const coreFunctions = {
  if(args) {
    args.requireCount(3);
    return args.boolean(0) ? args.value(1) : args.value(2);
  },
  min: (args) => fold(args, (order) => order < 0),
  max: (args) => fold(args, (order) => order > 0),
  clamp(args) {
    args.requireCount(3);
    const value = args.number(0);
    const low = args.number(1);
    const high = args.number(2);
    const atLeastLow = value.cmp(low) < 0 ? low : value;
    return atLeastLow.cmp(high) > 0 ? high : atLeastLow;
  },
  abs(args) {
    args.requireCount(1);
    return args.number(0).abs();
  },
  floor(args) {
    args.requireCount(1);
    return args.number(0).floor();
  },
  round(args) {
    if (args.count !== 1 && args.count !== 2) {
      throw new CalculationError(`round() expects 1 or 2 arguments in ${args.context}.`);
    }

    const places = args.count === 2 ? Number(args.number(1).toString()) : 0;
    return args.number(0).round(places);
  },
  pow(args) {
    args.requireCount(2);
    return Dec.fromNumber(Math.pow(args.number(0).toNumber(), args.number(1).toNumber()));
  },
  matches,
};

/** Every function by name: the single dispatch path, as CalculationFunctionRegistry is in C#. */
export const functions = new Map([
  ...Object.entries(coreFunctions),
  ...Object.entries(textFunctions),
  ...Object.entries(dateFunctions),
]);
