/**
 * Tables for lookup(), mirroring CalculationEvaluator.Lookup in C#: numeric keys, with linear
 * interpolation between points (or the lower point for a "step" table), clamped at both ends.
 */
import { CalculationError, Dec } from './wayfinder-calculation-values.js';

export function lookupTable(tableName, key, set, context) {
  const table = set.tables?.[tableName];
  if (!table) {
    throw new CalculationError(`Unknown table '${tableName}' in ${context}.`);
  }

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
