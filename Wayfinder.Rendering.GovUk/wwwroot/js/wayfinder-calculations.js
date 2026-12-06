/**
 * JavaScript evaluator for the Wayfinder service blueprint calculation language
 * (see docs/guides/calculation-language.md).
 *
 * This mirrors the C# implementation (Wayfinder/Services/Calculations) — same
 * grammar, same functions, same semantics. The shared conformance suite in
 * Wayfinder/calculation-fixtures/calculation-golden.json is executed against
 * both runtimes (see wayfinder-calculations.conformance.mjs); change either
 * implementation only alongside those fixtures.
 *
 * Ported from Umbraco.Prism's own TypeScript evaluator
 * (UmbracoPrism.Client/src/calculations/calculation-engine.ts) — that engine
 * mirrored this same grammar independently, in a different repo; this is now
 * the canonical shared source both C# (this repo) and any TypeScript/JS host
 * can be checked against, so the two runtimes stop drifting independently.
 * TypeScript-only syntax (interfaces, type aliases, parameter/return type
 * annotations) is stripped since this ships as plain JS with no build step,
 * matching wayfinder-slider.js/wayfinder-live-recalculate.js in this same
 * package — the logic itself (including the discriminated-union node shapes,
 * now just plain objects) is otherwise unchanged.
 *
 * Numeric semantics: fixed-point decimal (BigInt mantissa, 12 decimal places)
 * rather than IEEE floats, so 0.1 + 0.2 = 0.3 here exactly as it does in C#
 * decimal. The one float excursion is pow(), which computes via `Math.pow` in
 * both runtimes — wrap outputs that matter in round().
 */

import { CalculationError, Dec, toBool, toDec, toInteger } from './wayfinder-calculation-values.js';
import { CalculationArguments, functions } from './wayfinder-calculation-functions.js';
import { applyOperator } from './wayfinder-calculation-operators.js';
import { lookupTable } from './wayfinder-calculation-tables.js';

export { CalculationError, Dec };

/** Every function an expression can call, for editors that highlight or complete them. */
export const functionNames = Object.freeze(['lookup', ...functions.keys()]);

// ─── Parser ────────────────────────────────────────────────────────────────────
//
// Node shapes (previously a TS discriminated union, now plain objects distinguished
// by their own `kind` string):
//   { kind: 'number', value: Dec }
//   { kind: 'text', value: string }
//   { kind: 'bool', value: boolean }
//   { kind: 'identifier', path: string }
//   { kind: 'unary', op: string, operand: Node }
//   { kind: 'binary', op: string, left: Node, right: Node }
//   { kind: 'call', name: string, args: Node[] }

export function parseExpression(expression) {
  return parse(expression);
}

/**
 * Evaluates a single standalone expression (e.g. a component's showWhen) against a
 * scope that already contains inputs and calculated fields. Tables from `set` are
 * available to lookup(). Mirrors CalculationEvaluator.EvaluateExpression in C#.
 */
export function evaluateExpression(expression, scope, set) {
  return evaluateNode(parse(expression), scope, set ?? { fields: {} }, `expression '${expression}'`);
}

// Bounds the shape of an expression before any recursion starts, so a hostile blueprint cannot
// exhaust the call stack. Mirrors CalculationExpressionParser in C#, including the messages.
const MAX_EXPRESSION_LENGTH = 10000;
const MAX_TOKENS = 1000;
const MAX_NESTING_DEPTH = 64;

const isOp = (token, value) => token?.kind === 'op' && token.value === value;
const isPrefixOperator = (token) => isOp(token, '-') || (token.kind === 'identifier' && token.value === 'not');
const depthChange = (token) => (isOp(token, '(') ? 1 : isOp(token, ')') ? -1 : 0);

function enforceShapeLimits(tokens) {
  if (tokens.length > MAX_TOKENS) {
    throw new CalculationError(`Expression is too long (${tokens.length} tokens); the limit is ${MAX_TOKENS}.`);
  }

  let depth = 0;
  let prefixRun = 0;
  for (const token of tokens) {
    depth += depthChange(token);
    prefixRun = isPrefixOperator(token) ? prefixRun + 1 : 0;
    if (Math.max(depth, prefixRun) > MAX_NESTING_DEPTH) {
      throw new CalculationError(
        `Expression is nested too deeply; the limit is ${MAX_NESTING_DEPTH} levels (at position ${token.position}).`,
      );
    }
  }
}

function parse(expression) {
  if (!expression || !expression.trim()) {
    throw new CalculationError('Expression is empty.');
  }

  if (expression.length > MAX_EXPRESSION_LENGTH) {
    throw new CalculationError(
      `Expression is too long (${expression.length} characters); the limit is ${MAX_EXPRESSION_LENGTH}.`,
    );
  }

  const tokens = tokenize(expression);
  enforceShapeLimits(tokens);
  const state = { tokens, index: 0 };
  const node = parseOr(state);
  if (state.index < tokens.length) {
    throw new CalculationError(
      `Unexpected '${tokens[state.index].value}' at position ${tokens[state.index].position} in: ${expression}`,
    );
  }

  return node;
}

/**
 * Exported (in addition to being used internally by `parse`) so a syntax-highlighting
 * consumer — e.g. the service blueprint editor's Calculations tab — can drive token
 * classification directly off the real tokenizer instead of a second, hand-written one
 * that could drift from the actual grammar. Token shape: `{ kind: 'number'|'identifier'|
 * 'string'|'op', value: string, position: number }`.
 */
export function tokenize(text) {
  const tokens = [];
  let i = 0;
  while (i < text.length) {
    if (/\s/.test(text[i])) {
      i++;
      continue;
    }

    const { token, next } = scanToken(text, i);
    tokens.push(token);
    i = next;
  }

  return tokens;
}

const TWO_CHARACTER_OPERATORS = new Set(['<=', '<>', '>=']);

function scanWhile(text, start, pattern) {
  let i = start;
  while (i < text.length && pattern.test(text[i])) i++;
  return i;
}

function scanRun(text, start, kind, pattern) {
  const next = scanWhile(text, start, pattern);
  return { token: { kind, value: text.slice(start, next), position: start }, next };
}

function scanString(text, start) {
  const end = text.indexOf("'", start + 1);
  if (end < 0) {
    throw new CalculationError(`Unterminated string starting at position ${start}.`);
  }

  return { token: { kind: 'string', value: text.slice(start + 1, end), position: start }, next: end + 1 };
}

function scanOperator(text, start) {
  const pair = text.slice(start, start + 2);
  if (TWO_CHARACTER_OPERATORS.has(pair)) {
    return { token: { kind: 'op', value: pair, position: start }, next: start + 2 };
  }

  if ('+-*/()=<>,'.includes(text[start])) {
    return { token: { kind: 'op', value: text[start], position: start }, next: start + 1 };
  }

  throw new CalculationError(`Unexpected character '${text[start]}' at position ${start}.`);
}

function scanToken(text, start) {
  const c = text[start];
  if (/[0-9]/.test(c)) return scanRun(text, start, 'number', /[0-9.]/);
  if (/[A-Za-z_]/.test(c)) return scanRun(text, start, 'identifier', /[A-Za-z0-9_.]/);
  if (c === "'") return scanString(text, start);
  return scanOperator(text, start);
}

function peekIdentifier(state) {
  const token = state.tokens[state.index];
  return token && token.kind === 'identifier' ? token.value : null;
}

function peekOp(state, ...values) {
  const token = state.tokens[state.index];
  return token && token.kind === 'op' && values.includes(token.value) ? token.value : null;
}

function parseOr(state) {
  let left = parseAnd(state);
  while (peekIdentifier(state) === 'or') {
    state.index++;
    left = { kind: 'binary', op: 'or', left, right: parseAnd(state) };
  }

  return left;
}

function parseAnd(state) {
  let left = parseNot(state);
  while (peekIdentifier(state) === 'and') {
    state.index++;
    left = { kind: 'binary', op: 'and', left, right: parseNot(state) };
  }

  return left;
}

function parseNot(state) {
  if (peekIdentifier(state) === 'not') {
    state.index++;
    return { kind: 'unary', op: 'not', operand: parseNot(state) };
  }

  return parseComparison(state);
}

function parseComparison(state) {
  const left = parseAdditive(state);
  const op = peekOp(state, '=', '<>', '<', '<=', '>', '>=');
  if (op) {
    state.index++;
    return { kind: 'binary', op, left, right: parseAdditive(state) };
  }

  return left;
}

function parseAdditive(state) {
  let left = parseMultiplicative(state);
  for (let op = peekOp(state, '+', '-'); op; op = peekOp(state, '+', '-')) {
    state.index++;
    left = { kind: 'binary', op, left, right: parseMultiplicative(state) };
  }

  return left;
}

function parseMultiplicative(state) {
  let left = parseUnary(state);
  for (let op = peekOp(state, '*', '/'); op; op = peekOp(state, '*', '/')) {
    state.index++;
    left = { kind: 'binary', op, left, right: parseUnary(state) };
  }

  return left;
}

function parseUnary(state) {
  if (peekOp(state, '-')) {
    state.index++;
    return { kind: 'unary', op: '-', operand: parseUnary(state) };
  }

  return parsePrimary(state);
}

function parsePrimary(state) {
  const token = state.tokens[state.index];
  if (!token) {
    throw new CalculationError('Unexpected end of expression.');
  }

  switch (token.kind) {
    case 'number':
      state.index++;
      return { kind: 'number', value: Dec.fromString(token.value) };
    case 'string':
      state.index++;
      return { kind: 'text', value: token.value };
    case 'identifier':
      return parseIdentifier(state, token);
  }

  if (isOp(token, '(')) {
    return parseGroup(state);
  }

  throw new CalculationError(`Unexpected '${token.value}' at position ${token.position}.`);
}

function parseIdentifier(state, token) {
  if (token.value === 'true' || token.value === 'false') {
    state.index++;
    return { kind: 'bool', value: token.value === 'true' };
  }

  if (isOp(state.tokens[state.index + 1], '(')) {
    return parseCall(state, token);
  }

  state.index++;
  return { kind: 'identifier', path: token.value };
}

function parseCall(state, token) {
  if (token.value.includes('.')) {
    throw new CalculationError(`'${token.value}' is not a valid function name.`);
  }

  state.index += 2;
  const args = peekOp(state, ')') ? [] : parseArguments(state);
  expectClose(state, `Missing ')' for function '${token.value}'.`);
  return { kind: 'call', name: token.value, args };
}

function parseArguments(state) {
  const args = [parseOr(state)];
  while (peekOp(state, ',')) {
    state.index++;
    args.push(parseOr(state));
  }

  return args;
}

function parseGroup(state) {
  state.index++;
  const inner = parseOr(state);
  expectClose(state, "Missing closing ')'.");
  return inner;
}

function expectClose(state, message) {
  if (!peekOp(state, ')')) {
    throw new CalculationError(message);
  }

  state.index++;
}

// ─── Evaluator ─────────────────────────────────────────────────────────────────

const MAX_SERIES_ROWS = 1000;

/** Converts host-supplied scope values (plain JSON) into evaluator values. */
export function toScope(inputs) {
  const scope = {};
  for (const [key, value] of Object.entries(inputs)) {
    scope[key] = toScopeValue(value);
  }

  return scope;
}

/** A group of named values (an object in scope), as opposed to a single value such as a number. */
const isGroup = (value) => value !== null && typeof value === 'object' && !(value instanceof Dec);

function toScopeValue(value) {
  if (typeof value === 'number') return Dec.fromNumber(value);
  if (isGroup(value)) {
    return toScope(value);
  }

  return value;
}

export function evaluateCalculations(set, inputs) {
  const scope = { ...inputs };
  const fields = {};

  for (const [name, field] of Object.entries(set.fields ?? {})) {
    if ((field.source ?? '').toLowerCase() === 'service') {
      if (!(name in scope)) {
        throw new CalculationError(`Field '${name}' is service-sourced but the host did not supply it.`);
      }

      continue;
    }

    if (!field.expr || !field.expr.trim()) {
      throw new CalculationError(`Field '${name}' has no expression and no service source.`);
    }

    if (name in scope) {
      throw new CalculationError(`Field '${name}' collides with an input or earlier field.`);
    }

    const value = evaluateNode(parse(field.expr), scope, set, name);
    scope[name] = value;
    fields[name] = value;
  }

  const series = {};
  for (const [name, definition] of Object.entries(set.series ?? {})) {
    series[name] = evaluateSeries(name, definition, scope, set);
  }

  return { fields, series };
}

function evaluateSeries(seriesName, definition, scope, set) {
  if (!definition.over || !definition.over.trim()) {
    throw new CalculationError(`Series '${seriesName}' has no loop variable ('over').`);
  }

  if (definition.over in scope) {
    throw new CalculationError(
      `Series '${seriesName}' loop variable '${definition.over}' collides with an existing name.`,
    );
  }

  const from = toInteger(evaluateNode(parse(definition.from), scope, set, seriesName), `series '${seriesName}' 'from'`);
  const to = toInteger(evaluateNode(parse(definition.to), scope, set, seriesName), `series '${seriesName}' 'to'`);

  if (to - from + 1 > MAX_SERIES_ROWS) {
    throw new CalculationError(
      `Series '${seriesName}' would produce ${to - from + 1} rows; the limit is ${MAX_SERIES_ROWS}.`,
    );
  }

  const parsedValues = Object.entries(definition.values).map(([column, expr]) => [column, parse(expr)]);

  const rows = [];
  const rowScope = { ...scope };
  for (let step = from; step <= to; step++) {
    const loopValue = Dec.fromNumber(step);
    rowScope[definition.over] = loopValue;
    const row = { [definition.over]: loopValue };
    for (const [column, node] of parsedValues) {
      row[column] = evaluateNode(node, rowScope, set, `${seriesName}.${column}`);
    }

    rows.push(row);
  }

  return rows;
}

function evaluateNode(node, scope, set, context) {
  switch (node.kind) {
    case 'number':
    case 'text':
    case 'bool':
      return node.value;

    case 'identifier':
      return resolvePath(node.path, scope, context);

    case 'unary':
      return node.op === '-'
        ? toDec(evaluateNode(node.operand, scope, set, context), context).neg()
        : !toBool(evaluateNode(node.operand, scope, set, context), context);

    case 'binary':
      return evaluateBinary(node, scope, set, context);

    case 'call':
      return evaluateCall(node, scope, set, context);

    default:
      throw new CalculationError(`Unknown node kind '${node.kind}' in ${context}.`);
  }
}

function evaluateBinary(node, scope, set, context) {
  if (node.op === 'and' || node.op === 'or') {
    const left = toBool(evaluateNode(node.left, scope, set, context), context);
    if (node.op === 'and' && !left) return false;
    if (node.op === 'or' && left) return true;
    return toBool(evaluateNode(node.right, scope, set, context), context);
  }

  const left = evaluateNode(node.left, scope, set, context);
  const right = evaluateNode(node.right, scope, set, context);

  return applyOperator(node.op, left, right, context);
}

function evaluateCall(node, scope, set, context) {
  const args = new CalculationArguments(node.name, node.args.length, (i) => evaluateNode(node.args[i], scope, set, context), context);
  if (node.name === 'lookup') {
    args.requireCount(2);
    if (node.args[0].kind !== 'identifier') {
      throw new CalculationError(`lookup() requires a table name as its first argument in ${context}.`);
    }

    return lookupTable(node.args[0].path, args.number(1), set, context);
  }

  const fn = functions.get(node.name);
  if (!fn) {
    throw new CalculationError(`Unknown function '${node.name}' in ${context}.`);
  }

  return fn(args);
}

function resolvePath(path, scope, context) {
  const segments = path.split('.');
  let current = scope;
  for (const segment of segments) {
    if (isGroup(current)) {
      const map = current;
      if (!(segment in map)) {
        throw new CalculationError(`Unknown name '${path}' in ${context}.`);
      }

      current = map[segment];
      continue;
    }

    throw new CalculationError(`'${path}' cannot be resolved ('${segment}' is not a group) in ${context}.`);
  }

  return current;
}

