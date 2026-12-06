using System.Text.Json.Nodes;
using Wayfinder.Services.Calculations;

namespace Wayfinder.Engine.Services;

/// <summary>
/// How a calculated value leaves the engine: as text on a page (formatted per its field's declared
/// format), and as JSON in the live model the browser re-evaluates.
/// </summary>
internal static class CalculatedValueOutput
{
    /// <summary>The text a stat-group or summary-list shows for a calculated value.</summary>
    public static string? Display(object? value, string? format) => value switch
    {
        null => null,
        decimal d when string.Equals(format, "gbp", StringComparison.OrdinalIgnoreCase) =>
            string.Create(
                System.Globalization.CultureInfo.GetCultureInfo("en-GB"),
                $"£{Math.Round(d, 0, MidpointRounding.AwayFromZero):N0}"),
        decimal d => d.ToString(System.Globalization.CultureInfo.InvariantCulture),
        bool b => b ? "true" : "false",
        // GOV.UK style ("5 December 2024"), with English month names on every machine.
        DateOnly date => date.ToString("d MMMM yyyy", System.Globalization.CultureInfo.GetCultureInfo("en-GB")),
        _ => value.ToString()
    };

    /// <summary>A scope value as JSON the browser's <c>toScope</c> reads back as the same kind of value.</summary>
    public static JsonNode? ToJson(object? value) => value switch
    {
        null => null,
        decimal d => JsonValue.Create(d),
        DateOnly date => new JsonObject { [CalculationScopeJson.DateTag] = date.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture) },
        bool b => JsonValue.Create(b),
        // Any other plain CLR numeric type a host's own serviceInputsResolver might reasonably
        // return (e.g. a plain `int Age` on its own member-record type, not pre-cast to
        // decimal) — found live: without these, an int fell through to the string.ToString()
        // case below and silently produced a JSON *string* ("47") instead of a JSON number
        // (47) in the embedded [data-wayfinder-live-model] payload. The client's own
        // toScope/calculation engine (UmbracoPrism.Client) only type-converts genuine JSON
        // numbers into evaluator Dec values, so every expression referencing the field (e.g.
        // "max(55, member.age + 1)") threw "Expected a number but got '47'" — which silently
        // aborted the client-side live-form's entire re-evaluation, leaving whatever the
        // server happened to render (a chart's bars/legend included) stuck uncorrected.
        int i => JsonValue.Create((decimal)i),
        long l => JsonValue.Create((decimal)l),
        short s => JsonValue.Create((decimal)s),
        byte by => JsonValue.Create((decimal)by),
        double db => JsonValue.Create((decimal)db),
        float f => JsonValue.Create((decimal)f),
        string text => JsonValue.Create(text),
        IReadOnlyDictionary<string, object?> map => new JsonObject(
            map.Select(pair => new KeyValuePair<string, JsonNode?>(pair.Key, ToJson(pair.Value)))),
        _ => JsonValue.Create(value.ToString())
    };
}
