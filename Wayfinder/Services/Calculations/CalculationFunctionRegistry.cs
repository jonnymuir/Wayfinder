using System.Collections.Frozen;
using System.Diagnostics.CodeAnalysis;

namespace Wayfinder.Services.Calculations;

/// <summary>
/// The functions an expression can call, by name. Immutable once built, so evaluation never
/// depends on what was registered when. It is the single dispatch path for every function, which
/// function packs will extend.
/// </summary>
internal sealed class CalculationFunctionRegistry
{
    private readonly FrozenDictionary<string, Func<CalculationArguments, object?>> _functions;

    private CalculationFunctionRegistry(Dictionary<string, Func<CalculationArguments, object?>> functions) =>
        _functions = functions.ToFrozenDictionary(StringComparer.Ordinal);

    public static CalculationFunctionRegistry Core { get; } = new(new Dictionary<string, Func<CalculationArguments, object?>>(StringComparer.Ordinal)
    {
        ["if"] = CoreFunctions.If,
        ["min"] = CoreFunctions.Min,
        ["max"] = CoreFunctions.Max,
        ["clamp"] = CoreFunctions.Clamp,
        ["abs"] = CoreFunctions.Abs,
        ["floor"] = CoreFunctions.Floor,
        ["round"] = CoreFunctions.Round,
        ["pow"] = CoreFunctions.Pow,
        ["matches"] = CoreFunctions.Matches,
        ["trim"] = TextFunctions.Trim,
        ["upper"] = TextFunctions.Upper,
        ["lower"] = TextFunctions.Lower,
        ["len"] = TextFunctions.Len,
        ["left"] = TextFunctions.Left,
        ["right"] = TextFunctions.Right,
        ["mid"] = TextFunctions.Mid,
        ["concat"] = TextFunctions.Concat,
        ["replace"] = TextFunctions.Replace,
        ["padLeft"] = TextFunctions.PadLeft,
        ["startsWith"] = TextFunctions.StartsWith,
        ["endsWith"] = TextFunctions.EndsWith,
        ["contains"] = TextFunctions.Contains,
        ["isBlank"] = TextFunctions.IsBlank,
        ["coalesce"] = TextFunctions.Coalesce,
        ["number"] = TextFunctions.Number,
        ["text"] = TextFunctions.Text,
        ["date"] = DateFunctions.Date,
        ["parseDate"] = DateFunctions.ParseDate,
        ["year"] = DateFunctions.Year,
        ["month"] = DateFunctions.Month,
        ["day"] = DateFunctions.Day,
        ["addDays"] = DateFunctions.AddDays,
        ["addMonths"] = DateFunctions.AddMonths,
        ["addYears"] = DateFunctions.AddYears,
        ["daysBetween"] = DateFunctions.DaysBetween,
        ["wholeMonthsBetween"] = DateFunctions.WholeMonthsBetween,
        ["wholeYearsBetween"] = DateFunctions.WholeYearsBetween,
    });

    public bool TryGet(string name, [MaybeNullWhen(false)] out Func<CalculationArguments, object?> function) =>
        _functions.TryGetValue(name, out function);
}
