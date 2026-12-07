using System.Globalization;
using System.Text.Json;
using Wayfinder.Models.ServiceDesign.Calculations;

namespace Wayfinder.Services.Calculations;

/// <summary>
/// The test kit for a function pack. Purity cannot be proved in C#, so it is tested: give it the pack
/// and fixtures in the same shape as Wayfinder's own <c>calculation-golden.json</c>
/// (<c>{ "cases": [ { "name", "expr", "inputs"?, "expect" | "expectError": true } ] }</c>) and it
/// returns every failure, empty when the pack conforms. It checks each case's result; that the same
/// results come back under other cultures and when run in parallel; that bad input is a
/// <see cref="CalculationException"/> rather than any other exception; and that every function in
/// the pack has at least one case.
/// </summary>
public static class CalculationPackConformance
{
    private static readonly string[] Cultures = ["tr-TR", "de-DE", "ar-SA"];
    private const int ParallelRuns = 8;

    public static IReadOnlyList<string> Check(ICalculationFunctionPack pack, string fixturesJson)
    {
        ArgumentNullException.ThrowIfNull(pack);
        var cases = ReadCases(fixturesJson);
        var evaluator = new CalculationEvaluator(CalculationFunctionRegistry.Create([pack]));
        var set = new ServiceBlueprintCalculationSet { Requires = [new ServiceBlueprintCalculationRequirement { Pack = pack.Name, Version = pack.Version }] };
        string Run(FixtureCase fixture) => Outcome(evaluator, set, fixture);

        var baseline = InCulture(CultureInfo.InvariantCulture, () => cases.Select(Run).ToList());
        var failures = new List<string>();
        failures.AddRange(cases.Select((fixture, i) => Expectation(fixture, baseline[i])).OfType<string>());
        foreach (var culture in Cultures)
        {
            var results = InCulture(CultureInfo.GetCultureInfo(culture), () => cases.Select(Run).ToList());
            failures.AddRange(Differences(cases, baseline, results, $"under {culture}"));
        }

        var parallel = new string[ParallelRuns * cases.Count];
        Parallel.For(0, parallel.Length, i => parallel[i] = Run(cases[i % cases.Count]));
        failures.AddRange(Enumerable.Range(0, parallel.Length)
            .Where(i => parallel[i] != baseline[i % cases.Count])
            .Select(i => cases[i % cases.Count].Name).Distinct().Select(name => $"{name}: gives a different result when run in parallel."));
        failures.AddRange(Uncovered(pack, cases));
        return failures.Distinct().ToList();
    }

    private sealed record FixtureCase(string Name, string Expression, IReadOnlyDictionary<string, object?> Inputs, JsonElement? Expect, bool ExpectError);

    private static List<FixtureCase> ReadCases(string fixturesJson)
    {
        using var document = JsonDocument.Parse(fixturesJson);
        return [.. document.RootElement.GetProperty("cases").EnumerateArray().Select(element => new FixtureCase(
            element.GetProperty("name").GetString()!,
            element.GetProperty("expr").GetString()!,
            element.TryGetProperty("inputs", out var inputs) ? (IReadOnlyDictionary<string, object?>)CalculationScopeJson.ToScopeValue(inputs)! : new Dictionary<string, object?>(),
            element.TryGetProperty("expect", out var expect) ? expect.Clone() : null,
            element.TryGetProperty("expectError", out var error) && error.GetBoolean()))];
    }

    /// <summary>The result as text that compares exactly: a value, or why it failed.</summary>
    private static string Outcome(CalculationEvaluator evaluator, ServiceBlueprintCalculationSet set, FixtureCase fixture)
    {
        try
        {
            return "value:" + Text(evaluator.EvaluateExpression(fixture.Expression, fixture.Inputs, set));
        }
        catch (CalculationException ex)
        {
            return ex.Message.Contains("failed unexpectedly", StringComparison.Ordinal) ? "crash:" + ex.Message : "error:" + ex.Message;
        }
    }

    private static string? Expectation(FixtureCase fixture, string outcome)
    {
        if (outcome.StartsWith("crash:", StringComparison.Ordinal))
        {
            return $"{fixture.Name}: a function threw something other than a CalculationException ({outcome[6..]}).";
        }

        if (fixture.ExpectError)
        {
            return outcome.StartsWith("error:", StringComparison.Ordinal) ? null : $"{fixture.Name}: expected an error but got {outcome[6..]}.";
        }

        var expected = fixture.Expect is { } element ? Text(Expected(element)) : "nothing";
        return outcome == "value:" + expected ? null : $"{fixture.Name}: expected {expected} but got {outcome[(outcome.IndexOf(':', StringComparison.Ordinal) + 1)..]}.";
    }

    /// <summary>As the golden fixtures write it: a number as a string compares by value, so "1.0" and "1" are equal.</summary>
    private static object? Expected(JsonElement element)
    {
        var value = CalculationScopeJson.ToScopeValue(element);
        return value is string text && decimal.TryParse(text, NumberStyles.Number, CultureInfo.InvariantCulture, out var number) ? number : value;
    }

    private static string Text(object? value) => value switch
    {
        null => "nothing",
        decimal number => number.ToString("G29", CultureInfo.InvariantCulture),
        string text => text,
        _ => CalculationValueText.Describe(value).Trim('\''),
    };

    private static IEnumerable<string> Differences(List<FixtureCase> cases, List<string> baseline, List<string> results, string when) =>
        cases.Where((_, i) => results[i] != baseline[i]).Select(fixture => $"{fixture.Name}: gives a different result {when}.");

    private static IEnumerable<string> Uncovered(ICalculationFunctionPack pack, List<FixtureCase> cases) =>
        pack.Functions
            .Select(function => $"{pack.Name}.{function.Name}")
            .Where(name => !cases.Any(fixture => fixture.Expression.Contains(name + "(", StringComparison.Ordinal)))
            .Select(name => $"{name} has no fixture.");

    private static T InCulture<T>(CultureInfo culture, Func<T> run)
    {
        var original = CultureInfo.CurrentCulture;
        try
        {
            CultureInfo.CurrentCulture = culture;
            return run();
        }
        finally
        {
            CultureInfo.CurrentCulture = original;
        }
    }
}
