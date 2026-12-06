/**
 * The binary operators, other than the short-circuiting and/or, mirroring
 * CalculationEvaluator.ApplyOperator in C#. Both sides are already evaluated, left first.
 */
import { CalcDate, CalculationError, Dec, describe, toDec } from './wayfinder-calculation-values.js';

const either = (left, right, Kind) => left instanceof Kind || right instanceof Kind;
const both = (left, right, Kind) => left instanceof Kind && right instanceof Kind;

export function valuesEqual(left, right) {
  if (either(left, right, Dec)) return both(left, right, Dec) && left.eq(right);
  if (either(left, right, CalcDate)) return both(left, right, CalcDate) && left.cmp(right) === 0;
  return left === right;
}

/** Orders two numbers, or two dates. A date never compares with anything but a date. */
function compare(left, right, context) {
  if (!either(left, right, CalcDate)) return toDec(left, context).cmp(toDec(right, context));
  if (both(left, right, CalcDate)) return left.cmp(right);
  throw new CalculationError(`Expected two dates to compare but got ${describe(left)} and ${describe(right)} in ${context}.`);
}

function divide(left, right, context) {
  const divisor = toDec(right, context);
  if (divisor.eq(Dec.zero)) {
    throw new CalculationError(`Division by zero in ${context}.`);
  }

  return toDec(left, context).div(divisor);
}

const OPERATORS = {
  '=': (left, right) => valuesEqual(left, right),
  '<>': (left, right) => !valuesEqual(left, right),
  '<': (left, right, context) => compare(left, right, context) < 0,
  '<=': (left, right, context) => compare(left, right, context) <= 0,
  '>': (left, right, context) => compare(left, right, context) > 0,
  '>=': (left, right, context) => compare(left, right, context) >= 0,
  '+': (left, right, context) => toDec(left, context).add(toDec(right, context)),
  '-': (left, right, context) => toDec(left, context).sub(toDec(right, context)),
  '*': (left, right, context) => toDec(left, context).mul(toDec(right, context)),
  '/': divide,
};

export function applyOperator(op, left, right, context) {
  const apply = OPERATORS[op];
  if (!apply) {
    throw new CalculationError(`Unknown operator '${op}' in ${context}.`);
  }

  return apply(left, right, context);
}
