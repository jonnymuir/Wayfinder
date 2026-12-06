/**
 * Scope values arriving as plain JSON (a host's inputs, the live model), mirroring
 * CalculationScopeJson in C#: numbers become decimals, { "$date": "yyyy-MM-dd" } becomes a date,
 * and other objects become groups that dotted names resolve through.
 */
import { CalcDate, Dec, dateFromJson } from './wayfinder-calculation-values.js';

/** Converts host-supplied scope values (plain JSON) into evaluator values. */
export function toScope(inputs) {
  const scope = {};
  for (const [key, value] of Object.entries(inputs)) {
    scope[key] = toScopeValue(value);
  }

  return scope;
}

/** A group of named values (an object in scope), as opposed to a single value such as a number. */
export const isGroup = (value) => value !== null && typeof value === 'object' && !(value instanceof Dec) && !(value instanceof CalcDate);

function toScopeValue(value) {
  if (typeof value === 'number') return Dec.fromNumber(value);
  const date = dateFromJson(value);
  if (date) return date;
  if (isGroup(value)) {
    return toScope(value);
  }

  return value;
}
