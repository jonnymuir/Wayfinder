using Wayfinder.Models.ServiceDesign.Calculations;

namespace Wayfinder.Services.Calculations;

/// <summary>
/// Calls a function from a pack: it must be one the host registered, its pack must be declared in
/// <c>calculations.requires</c> at the version the host has, and it gets evaluated values only.
/// Whatever the function does wrong becomes a <see cref="CalculationException"/> naming it.
/// </summary>
internal static class PackFunctionCalls
{
    public static object? Invoke(
        CalculationFunctionRegistry functions,
        string name,
        CalculationArguments args,
        ServiceBlueprintCalculationSet calculations)
    {
        if (!functions.TryGetPackFunction(name, out var function))
        {
            throw new CalculationException($"Unknown function '{name}' in {args.Context}.");
        }

        var pack = functions.Packs[name[..name.IndexOf('.', StringComparison.Ordinal)]];
        RequireDeclared(pack, name, calculations, args.Context);
        if (args.Count < function.MinArguments || args.Count > function.MaxArguments)
        {
            throw new CalculationException(
                $"{name}() expects {function.MinArguments} to {function.MaxArguments} argument(s), got {args.Count}, in {args.Context}.");
        }

        var values = Enumerable.Range(0, args.Count).Select(args.Value).ToList();
        var result = Run(function, name, values, args.Context);
        return result is null or decimal or string or bool or DateOnly
            ? result
            : throw new CalculationException($"{name}() returned a value the language does not have ({result.GetType().Name}) in {args.Context}.");
    }

    private static void RequireDeclared(ICalculationFunctionPack pack, string name, ServiceBlueprintCalculationSet calculations, string context)
    {
        var declared = calculations.Requires?.FirstOrDefault(requirement => requirement.Pack == pack.Name);
        if (declared is null)
        {
            throw new CalculationException($"{name}() needs the '{pack.Name}' pack declared in calculations.requires, in {context}.");
        }

        if (declared.Version != pack.Version)
        {
            throw new CalculationException(
                $"{name}() comes from version {pack.Version} of the '{pack.Name}' pack, but calculations.requires asks for version {declared.Version}, in {context}.");
        }
    }

    [System.Diagnostics.CodeAnalysis.SuppressMessage("Design", "CA1031:Do not catch general exception types",
        Justification = "A pack is host code the language cannot vouch for; any failure must fail this one expression, never the request.")]
    private static object? Run(ICalculationFunction function, string name, IReadOnlyList<object?> values, string context)
    {
        try
        {
            return function.Invoke(values);
        }
        catch (CalculationException ex)
        {
            throw new CalculationException($"{name}() in {context}: {ex.Message}");
        }
        catch (Exception ex)
        {
            throw new CalculationException($"{name}() failed unexpectedly ({ex.GetType().Name}) in {context}.");
        }
    }
}
