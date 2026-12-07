using System.Collections.Frozen;
using System.Diagnostics.CodeAnalysis;
using System.Text.RegularExpressions;

namespace Wayfinder.Services.Calculations;

/// <summary>
/// The functions an expression can call: the built-in ones, plus the function packs a host
/// registered. Immutable once built, so evaluation never depends on what was registered when.
/// Built-in names are bare (<c>round</c>); pack functions are always namespaced (<c>uk.isNino</c>),
/// so a future built-in can never collide with an installed pack.
/// </summary>
public sealed partial class CalculationFunctionRegistry
{
    private readonly FrozenDictionary<string, ICalculationFunctionPack> _packs;
    private readonly FrozenDictionary<string, ICalculationFunction> _packFunctions;

    private CalculationFunctionRegistry(IReadOnlyList<ICalculationFunctionPack> packs)
    {
        _packs = packs.ToFrozenDictionary(pack => pack.Name, StringComparer.Ordinal);
        _packFunctions = packs
            .SelectMany(pack => pack.Functions.Select(function => (Name: $"{pack.Name}.{function.Name}", Function: function)))
            .ToFrozenDictionary(entry => entry.Name, entry => entry.Function, StringComparer.Ordinal);
    }

    /// <summary>The built-in functions only.</summary>
    public static CalculationFunctionRegistry Core { get; } = new([]);

    /// <summary>The built-in functions plus <paramref name="packs"/>, each checked for a valid, unique name.</summary>
    /// <exception cref="ArgumentException">A pack or function name is invalid or repeated.</exception>
    public static CalculationFunctionRegistry Create(IEnumerable<ICalculationFunctionPack> packs)
    {
        ArgumentNullException.ThrowIfNull(packs);
        var list = packs.ToList();
        foreach (var pack in list)
        {
            CheckName(pack.Name, "pack");
            CheckName(pack.Functions.Select(function => function.Name), $"function in pack '{pack.Name}'");
        }

        CheckName(list.Select(pack => pack.Name), "pack");
        return new CalculationFunctionRegistry(list);
    }

    /// <summary>The packs this host has, by name.</summary>
    public IReadOnlyDictionary<string, ICalculationFunctionPack> Packs => _packs;

    /// <summary>Every function an expression can call on this host, built-in ones first, then each pack's in order.</summary>
    public IReadOnlyList<CalculationFunctionDescriptor> Catalog() =>
    [
        .. BuiltInFunctions.All.Select(function => new CalculationFunctionDescriptor(
            function.Name, null, null, function.MinArguments, function.MaxArguments, function.Description, function.Parameters)),
        .. _packs.Values.OrderBy(pack => pack.Name, StringComparer.Ordinal).SelectMany(pack => pack.Functions.Select(function =>
            new CalculationFunctionDescriptor(
                $"{pack.Name}.{function.Name}", pack.Name, pack.Version, function.MinArguments, function.MaxArguments, function.Description, function.Parameters))),
    ];

    internal static bool TryGetCore(string name, [MaybeNullWhen(false)] out Func<CalculationArguments, object?> function) =>
        BuiltInFunctions.Runnable.TryGetValue(name, out function);

    internal bool TryGetPackFunction(string name, [MaybeNullWhen(false)] out ICalculationFunction function) =>
        _packFunctions.TryGetValue(name, out function);

    private static void CheckName(string name, string what)
    {
        if (string.IsNullOrEmpty(name) || !Identifier().IsMatch(name))
        {
            throw new ArgumentException($"'{name}' is not a valid {what} name: use letters and digits, starting with a letter.");
        }
    }

    private static void CheckName(IEnumerable<string> names, string what)
    {
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var name in names)
        {
            CheckName(name, what);
            if (!seen.Add(name))
            {
                throw new ArgumentException($"There is more than one {what} called '{name}'.");
            }
        }
    }

    [GeneratedRegex("^[A-Za-z][A-Za-z0-9]*$", RegexOptions.CultureInvariant)]
    private static partial Regex Identifier();
}
