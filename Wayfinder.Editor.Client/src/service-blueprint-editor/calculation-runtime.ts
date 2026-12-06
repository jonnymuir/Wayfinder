/**
 * Typed wrapper around the real calculation-language runtime — reused directly, not
 * reimplemented (see docs/guides/calculation-language.md and the "verified technical facts"
 * this was grounded against). This is the ONLY module that imports the raw `.js` file; every
 * other module in this editor (the Calculations tab, the CodeMirror expression editor, the
 * Definition-tab lint checks, the field-ordering algorithm) goes through this one instead.
 *
 * `wayfinder-calculations.js` has no "collect every failure" evaluator (unlike C#'s
 * `CalculationEvaluator.EvaluateCollectingErrors`) — `evaluateCalculations` throws on the FIRST
 * failure, which would make a live preview all-or-nothing (one unresolvable service field blanks
 * every other field's result, even ones with no relation to it). `tryEvaluateFieldsForPreview`
 * instead orchestrates the real per-expression evaluator (`evaluateExpression`) itself, one field
 * at a time, so a field's own failure — or an upstream service field with no supplied value —
 * only ever affects that field and whatever genuinely depends on it, not the whole set.
 */

import {
  CalculationError,
  Dec,
  evaluateExpression,
  parseExpression,
  ServerOnlyFunctionError,
  toScope,
  type CalculationNode,
  type CalculationSet,
  type CalculationSeriesDefinition,
} from '../../../Wayfinder.Rendering.GovUk/wwwroot/js/wayfinder-calculations.js';
import type { FieldReference } from './component-property-references.js';

export type { CalculationNode, CalculationSet, CalculationSeriesDefinition };

/** Component-type discriminators (Component.cs's [JsonDerivedType] tags) that
 * CalculationScopeBuilder.DescribeInputs (C#) classifies as a "number" scope value — the one
 * category with no safe absent-value placeholder, see inScopeInputFieldKeys below. */
const NUMERIC_COMPONENT_TYPES = new Set(['number', 'decimal', 'slider']);

/**
 * Which input fieldKeys CalculationScopeBuilder.Build (C#) can statically guarantee occupy the
 * calc scope. A numeric field (slider/number/decimal) still needs a declared `default` — there's
 * no safe placeholder for a missing amount (0 is a real, meaningful value), so one with neither a
 * submission nor a default is genuinely absent from scope (`continue`d past, not an error).
 * Every other field type (text, boolean, etc.) always resolves — an unfilled text box already
 * means "" and an unticked checkbox already means false everywhere else in this system, so
 * `Build` gives it that placeholder even with no declared default. Every static check that needs
 * to know "is this name resolvable" — a field/loop-variable name collision, an unknown scope
 * reference — must use this set, not every input's fieldKey, or it drifts from what
 * CalculationScopeBuilder/CalculationEvaluator actually do at Save time.
 */
export function inScopeInputFieldKeys(allInputFields: FieldReference[]): Set<string> {
  // A DECLARED default of "" still guarantees the field is in scope — CalculationScopeBuilder.cs's
  // own check is `string.IsNullOrWhiteSpace(raw)` falling back to `defaultValue`, then only
  // `continue`s past the field if THAT is still null; an empty-string default is not null, so it
  // resolves cleanly server-side. A plain truthy check on field.default (`field.default` alone)
  // would treat "" as "no default" and wrongly flag a real, correctly-defaulted field as unknown —
  // exactly the false positive this must not produce.
  return new Set(
    allInputFields.filter((field) => field.default !== undefined || !NUMERIC_COMPONENT_TYPES.has(field.type)).map((field) => field.fieldKey)
  );
}

/** Mirrors the real (non-exported) MAX_SERIES_ROWS in wayfinder-calculations.js — a defensive
 * cap for this module's own hand-rolled series preview loop, not the real engine's own check. */
const MAX_PREVIEW_SERIES_ROWS = 1000;

export type ParseResult = { ok: true; node: CalculationNode } | { ok: false; message: string; position?: number };

/** Syntax-only check — no scope needed, instant feedback. */
export function tryParseExpression(expression: string): ParseResult {
  try {
    return { ok: true, node: parseExpression(expression) };
  } catch (error) {
    return { ok: false, ...describeError(error) };
  }
}

export interface ReferencedNames {
  /** Bare identifiers resolved as normal scope values — inputs, earlier fields, service fields, a series loop variable. */
  scopeNames: string[];
  /** lookup()'s first argument specifically — a table reference, never a scope value (see calculation-language.md's "Tables and lookup()"). */
  tableNames: string[];
}

/** Parses `expression` and walks its AST for referenced names. `null` if it doesn't parse — the
 * caller (calculation-ordering.ts, the "insert a reference" UI) should treat that as "nothing
 * determinable yet", not an error of its own; `tryParseExpression` is what surfaces the syntax
 * error itself. */
export function extractReferencedNames(expression: string): ReferencedNames | null {
  let node: CalculationNode;
  try {
    node = parseExpression(expression);
  } catch {
    return null;
  }

  const scopeNames = new Set<string>();
  const tableNames = new Set<string>();
  walk(node, scopeNames, tableNames);
  return { scopeNames: [...scopeNames], tableNames: [...tableNames] };
}

function walk(node: CalculationNode, scopeNames: Set<string>, tableNames: Set<string>): void {
  switch (node.kind) {
    case 'number':
    case 'text':
    case 'bool':
      return;
    case 'identifier':
      scopeNames.add(firstSegment(node.path));
      return;
    case 'unary':
      walk(node.operand, scopeNames, tableNames);
      return;
    case 'binary':
      walk(node.left, scopeNames, tableNames);
      walk(node.right, scopeNames, tableNames);
      return;
    case 'call':
      if (node.name === 'lookup' && node.args.length > 0 && node.args[0].kind === 'identifier') {
        tableNames.add(node.args[0].path);
        for (const arg of node.args.slice(1)) {
          walk(arg, scopeNames, tableNames);
        }
        return;
      }
      for (const arg of node.args) {
        walk(arg, scopeNames, tableNames);
      }
      return;
  }
}

function firstSegment(path: string): string {
  const dot = path.indexOf('.');
  return dot === -1 ? path : path.slice(0, dot);
}

/** `server`: the field calls a function pack (or depends on one that does), which only the server can work out. */
export type FieldPreviewResult =
  | { status: 'ok'; display: string }
  | { status: 'error'; message: string }
  | { status: 'service' }
  | { status: 'server' };

/**
 * Evaluates every non-service field in `calculations.fields`, in the object's own key order —
 * the caller is responsible for that order already being a valid topological order (see
 * calculation-ordering.ts); this function trusts it rather than re-deriving it, so there's one
 * source of truth for "what order do fields evaluate in."
 *
 * Returns the final scope alongside the per-field display results — a series preview needs to
 * evaluate against the same resolved fields, and re-deriving that scope a second time would mean
 * two different code paths for "what a field resolved to," which could drift.
 */
export function tryEvaluateFieldsForPreview(
  calculations: CalculationSet,
  sampleInputs: Record<string, unknown>
): { results: Record<string, FieldPreviewResult>; scope: Record<string, unknown> } {
  const scope: Record<string, unknown> = toScope(sampleInputs);
  const results: Record<string, FieldPreviewResult> = {};
  const serverOnly = new Set<string>();

  for (const [name, field] of Object.entries(calculations.fields ?? {})) {
    results[name] = previewField(name, field, { scope, calculations, serverOnly });
  }

  return { results, scope };
}

interface PreviewState {
  scope: Record<string, unknown>;
  calculations: CalculationSet;
  /** Fields only the server can work out: they call a function pack, or depend on a field that does. */
  serverOnly: Set<string>;
}

function previewField(name: string, field: { source?: string; expr?: string }, state: PreviewState): FieldPreviewResult {
  if ((field.source ?? '').toLowerCase() === 'service') {
    return { status: 'service' };
  }

  if (!field.expr?.trim()) {
    return { status: 'error', message: 'No expression set.' };
  }

  if (extractReferencedNames(field.expr)?.scopeNames.some((reference) => state.serverOnly.has(reference))) {
    state.serverOnly.add(name);
    return { status: 'server' };
  }

  try {
    const value = evaluateExpression(field.expr, state.scope, state.calculations);
    state.scope[name] = value;
    return { status: 'ok', display: displayValue(value) };
  } catch (error) {
    if (!(error instanceof ServerOnlyFunctionError)) {
      return { status: 'error', message: describeError(error).message };
    }

    state.serverOnly.add(name);
    return { status: 'server' };
  }
}

export type SeriesPreviewResult = { status: 'ok'; rows: Array<Record<string, string>> } | { status: 'error'; message: string };

/** Evaluates one series against a scope already populated by `tryEvaluateFieldsForPreview`
 * (fields must be resolved first — a series may reference them). */
export function tryEvaluateSeriesForPreview(
  definition: CalculationSeriesDefinition,
  scope: Record<string, unknown>,
  calculations: CalculationSet
): SeriesPreviewResult {
  try {
    if (!definition.over?.trim()) {
      return { status: 'error', message: "Series has no loop variable ('over')." };
    }

    if (definition.over in scope) {
      return { status: 'error', message: `Loop variable '${definition.over}' collides with an existing name.` };
    }

    const from = toIntegerBound(evaluateExpression(definition.from, scope, calculations), "'from'");
    const to = toIntegerBound(evaluateExpression(definition.to, scope, calculations), "'to'");

    if (to - from + 1 > MAX_PREVIEW_SERIES_ROWS) {
      return {
        status: 'error',
        message: `Would produce ${to - from + 1} rows; the limit is ${MAX_PREVIEW_SERIES_ROWS}.`,
      };
    }

    const rows: Array<Record<string, string>> = [];
    for (let step = from; step <= to; step++) {
      const rowScope = { ...scope, [definition.over]: Dec.fromNumber(step) };
      const row: Record<string, string> = { [definition.over]: String(step) };
      for (const [column, expr] of Object.entries(definition.values ?? {})) {
        row[column] = displayValue(evaluateExpression(expr, rowScope, calculations));
      }
      rows.push(row);
    }

    return { status: 'ok', rows };
  } catch (error) {
    return { status: 'error', message: describeError(error).message };
  }
}

function toIntegerBound(value: unknown, label: string): number {
  const n = value instanceof Dec ? value.toNumber() : Number(value);
  if (!Number.isFinite(n) || !Number.isInteger(n)) {
    throw new CalculationError(`${label} must resolve to a whole number.`);
  }
  return n;
}

function displayValue(value: unknown): string {
  if (value instanceof Dec) {
    return value.toString();
  }
  return String(value);
}

function describeError(error: unknown): { message: string; position?: number } {
  if (error instanceof CalculationError) {
    const match = /at position (\d+)/.exec(error.message);
    return { message: error.message, position: match ? Number(match[1]) : undefined };
  }
  return { message: error instanceof Error ? error.message : String(error) };
}
