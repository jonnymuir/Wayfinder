/**
 * Tables for lookup(), mirroring CalculationTables in C#. A table of values maps numeric keys to
 * numbers, interpolated linearly between points (or the lower point for a "step" table) and clamped
 * at both ends. A table of codes translates a text code to text, matched exactly; a code not in the
 * table is an error, never a blank.
 */
import { CalculationError, Dec, toDec, toStr } from './wayfinder-calculation-values.js';

export function lookupTable(tableName, args, set) {
  const key = args.value(1);
  const context = args.context;
  const table = set.tables?.[tableName];
  if (!table) {
    throw new CalculationError(`Unknown table '${tableName}' in ${context}.`);
  }

  return table.codes ? lookupCode(table, tableName, toStr(key, context), context) : interpolate(table, tableName, toDec(key, context), context);
}

function lookupCode(table, tableName, code, context) {
  if (Object.keys(table.values ?? {}).length > 0) {
    throw new CalculationError(`Table '${tableName}' has both values and codes; a table has one or the other, in ${context}.`);
  }

  if (!Object.hasOwn(table.codes, code)) {
    throw new CalculationError(`'${code}' is not a code in table '${tableName}', in ${context}.`);
  }

  return table.codes[code];
}

function interpolate(table, tableName, key, context) {
  const points = Object.entries(table.values)
    .map(([k, v]) => ({ key: Dec.fromString(k), value: Dec.fromNumber(v) }))
    .sort((a, b) => a.key.cmp(b.key));

  if (points.length === 0) {
    throw new CalculationError(`Table '${tableName}' is empty, in ${context}.`);
  }

  if (key.cmp(points[0].key) <= 0) return points[0].value;
  if (key.cmp(points[points.length - 1].key) >= 0) return points[points.length - 1].value;

  for (let i = 1; i < points.length; i++) {
    if (key.cmp(points[i].key) > 0) continue;

    const low = points[i - 1];
    const high = points[i];

    if ((table.interpolate ?? '').toLowerCase() === 'step') {
      return key.eq(high.key) ? high.value : low.value;
    }

    return low.value.add(high.value.sub(low.value).mul(key.sub(low.key)).div(high.key.sub(low.key)));
  }

  return points[points.length - 1].value;
}
