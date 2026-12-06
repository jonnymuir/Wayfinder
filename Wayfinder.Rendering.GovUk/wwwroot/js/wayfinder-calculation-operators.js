/**
 * The binary operators, other than the short-circuiting and/or, mirroring
 * CalculationEvaluator.ApplyOperator in C#. Both sides are already evaluated, left first.
 */
import { CalculationError, Dec, toDec } from './wayfinder-calculation-values.js';

export function valuesEqual(left, right) {
  if (left instanceof Dec || right instanceof Dec) {
    return left instanceof Dec && right instanceof Dec && left.eq(right);
  }

  return left === right;
}

const compare = (left, right, context) => toDec(left, context).cmp(toDec(right, context));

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
