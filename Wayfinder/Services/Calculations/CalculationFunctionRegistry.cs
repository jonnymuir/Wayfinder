using System.Collections.Frozen;
using System.Diagnostics.CodeAnalysis;

namespace Wayfinder.Services.Calculations;

/// <summary>
/// The functions an expression can call, by name. Immutable once built, so evaluation never
/// depends on what was registered when. Today it holds only the core functions; it is the single
/// dispatch path that function packs will extend.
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
    });

    public bool TryGet(string name, [MaybeNullWhen(false)] out Func<CalculationArguments, object?> function) =>
        _functions.TryGetValue(name, out function);
}
