using Wayfinder.Extensions;
using Wayfinder.Models.ServiceDesign;
using Wayfinder.Services.Calculations;

namespace Wayfinder.Engine.Services.Validation;

/// <summary>
/// Checks a blueprint's use of function packs against this host: every pack it requires must be
/// registered at that version, and a pack function used where the browser previews values (a
/// calculation, a component's <c>showWhen</c>) is flagged, because packs run only on the server.
/// </summary>
internal sealed class PackFunctionChecks(CalculationFunctionRegistry functions, ServiceBlueprint blueprint)
{
    public IEnumerable<ServiceBlueprintDiagnostic> Diagnostics() => Unavailable().Concat(ServerOnly());

    private IEnumerable<ServiceBlueprintDiagnostic> Unavailable()
    {
        var index = 0;
        foreach (var requirement in blueprint.Calculations?.Requires ?? [])
        {
            var path = $"calculations.requires[{index++}]";
            var available = functions.Packs.TryGetValue(requirement.Pack, out var pack) ? $"version {pack.Version}" : "no such pack";
            if (pack?.Version != requirement.Version)
            {
                yield return new ServiceBlueprintDiagnostic(
                    "CALC_PACK_UNAVAILABLE",
                    path,
                    $"This blueprint requires version {requirement.Version} of the '{requirement.Pack}' function pack, but this host has {available}.");
            }
        }
    }

    private IEnumerable<ServiceBlueprintDiagnostic> ServerOnly() =>
        PreviewedExpressions()
            .SelectMany(entry => PackCalls(entry.Expression).Select(name => new ServiceBlueprintDiagnostic(
                "CALC_SERVER_ONLY_FUNCTION",
                entry.Path,
                $"{name}() comes from a function pack, which runs only on the server, so this page cannot update its value as the person types; it appears when they continue.",
                ServiceBlueprintDiagnosticSeverity.Warning)));

    /// <summary>The expressions the browser's live form re-evaluates: calculations, and component <c>showWhen</c>.</summary>
    private IEnumerable<(string Path, string Expression)> PreviewedExpressions()
    {
        var calculations = blueprint.Calculations;
        foreach (var field in calculations?.Fields ?? Enumerable.Empty<KeyValuePair<string, Wayfinder.Models.ServiceDesign.Calculations.ServiceBlueprintCalculationField>>())
        {
            yield return ($"calculations.fields.{field.Key}.expr", field.Value.Expr ?? "");
        }

        foreach (var series in calculations?.Series ?? Enumerable.Empty<KeyValuePair<string, Wayfinder.Models.ServiceDesign.Calculations.ServiceBlueprintCalculationSeries>>())
        {
            var parts = new[] { series.Value.From, series.Value.To }.Concat(series.Value.Values.Values);
            yield return ($"calculations.series.{series.Key}", string.Join(" ", parts));
        }

        foreach (var stage in blueprint.Stages)
        {
            foreach (var entry in stage.Components.FlattenWithPaths($"stages.{stage.StageKey}.components"))
            {
                yield return ($"{entry.Path}.showWhen", entry.Component.ShowWhen ?? "");
            }
        }
    }

    private static SortedSet<string> PackCalls(string expression)
    {
        var calls = new SortedSet<string>(StringComparer.Ordinal);
        if (string.IsNullOrWhiteSpace(expression))
        {
            return calls;
        }

        try
        {
            Collect(CalculationExpressionParser.Parse(expression), calls);
        }
        catch (CalculationException)
        {
            // A parse error is reported by the expression checks; it calls no pack function here.
        }

        return calls;
    }

    private static void Collect(CalcNode node, ISet<string> calls)
    {
        switch (node)
        {
            case CalcNode.FunctionCall call:
                if (call.Name.Contains('.', StringComparison.Ordinal))
                {
                    calls.Add(call.Name);
                }

                foreach (var arg in call.Args)
                {
                    Collect(arg, calls);
                }

                break;
            case CalcNode.Binary binary:
                Collect(binary.Left, calls);
                Collect(binary.Right, calls);
                break;
            case CalcNode.Unary unary:
                Collect(unary.Operand, calls);
                break;
        }
    }
}
