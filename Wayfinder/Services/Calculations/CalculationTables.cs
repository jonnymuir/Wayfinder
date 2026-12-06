using System.Globalization;
using Wayfinder.Models.ServiceDesign.Calculations;

namespace Wayfinder.Services.Calculations;

/// <summary>
/// Tables for <c>lookup(table, key)</c>. A table of <c>values</c> maps numeric keys to numbers,
/// interpolated linearly between points (or taking the lower point for a "step" table) and clamped at
/// both ends. A table of <c>codes</c> translates a text code to text, matched exactly; a code that is
/// not in the table is an error, never a blank.
/// </summary>
internal static class CalculationTables
{
    public static object Lookup(string tableName, CalculationArguments args, ServiceBlueprintCalculationSet calculations)
    {
        var key = args.Value(1);
        var table = Find(tableName, calculations, args.Context);
        if (table.Codes is null)
        {
            return Interpolate(table, tableName, CalculationValues.ToDecimal(key, args.Context), args.Context);
        }

        if (table.Values.Count > 0)
        {
            throw new CalculationException($"Table '{tableName}' has both values and codes; a table has one or the other, in {args.Context}.");
        }

        var code = CalculationValues.ToStr(key, args.Context);
        return table.Codes.TryGetValue(code, out var text)
            ? text
            : throw new CalculationException($"'{code}' is not a code in table '{tableName}', in {args.Context}.");
    }

    private static ServiceBlueprintCalculationTable Find(string tableName, ServiceBlueprintCalculationSet calculations, string context) =>
        calculations.Tables is not null && calculations.Tables.TryGetValue(tableName, out var table)
            ? table
            : throw new CalculationException($"Unknown table '{tableName}' in {context}.");

    private static decimal Interpolate(
        ServiceBlueprintCalculationTable table,
        string tableName,
        decimal key,
        string context)
    {
        var points = table.Values
            .Select(pair => (
                Key: decimal.Parse(pair.Key, NumberStyles.AllowDecimalPoint | NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture),
                pair.Value))
            .OrderBy(point => point.Key)
            .ToArray();

        if (points.Length == 0)
        {
            throw new CalculationException($"Table '{tableName}' is empty, in {context}.");
        }

        if (key <= points[0].Key)
        {
            return points[0].Value;
        }

        if (key >= points[^1].Key)
        {
            return points[^1].Value;
        }

        for (var i = 1; i < points.Length; i++)
        {
            if (key > points[i].Key)
            {
                continue;
            }

            var (lowKey, lowValue) = points[i - 1];
            var (highKey, highValue) = points[i];

            if (string.Equals(table.Interpolate, "step", StringComparison.OrdinalIgnoreCase))
            {
                return key == highKey ? highValue : lowValue;
            }

            return lowValue + (highValue - lowValue) * (key - lowKey) / (highKey - lowKey);
        }

        return points[^1].Value;
    }
}
