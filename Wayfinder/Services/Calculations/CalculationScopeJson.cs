using System.Globalization;
using System.Text.Json;

namespace Wayfinder.Services.Calculations;

/// <summary>
/// Converts a JSON document into calculation-scope values: <see cref="decimal"/> for numbers,
/// nested <see cref="IReadOnlyDictionary{TKey,TValue}"/> for objects (so dotted identifier paths
/// like <c>member.age</c> resolve), and plain <see cref="string"/>/<see cref="bool"/>/<c>null</c>
/// otherwise. A date is written <c>{ "$date": "yyyy-MM-dd" }</c>, the one way a date crosses JSON in
/// both runtimes, and becomes a <see cref="DateOnly"/>. Used wherever a scope needs to arrive over the wire — MCP tool arguments, REST
/// request bodies — since <see cref="JsonSerializer"/> alone would box leaf values as
/// <see cref="JsonElement"/>, which the evaluator's <c>ResolvePath</c>/<c>ToDecimal</c>/<c>ToBool</c>
/// don't understand.
/// </summary>
public static class CalculationScopeJson
{
    public static IReadOnlyDictionary<string, object?> ToScopeValues(string json)
    {
        using var document = JsonDocument.Parse(json);
        return (IReadOnlyDictionary<string, object?>)ToScopeValue(document.RootElement)!;
    }

    public static object? ToScopeValue(JsonElement element) => element.ValueKind switch
    {
        JsonValueKind.Number => element.GetDecimal(),
        JsonValueKind.String => element.GetString(),
        JsonValueKind.True => true,
        JsonValueKind.False => false,
        JsonValueKind.Null => null,
        JsonValueKind.Object => ToObjectValue(element),
        _ => throw new InvalidOperationException($"Unsupported input kind {element.ValueKind}.")
    };

    /// <summary>The property name that marks an object as a date: <c>{ "$date": "2024-06-15" }</c>.</summary>
    public const string DateTag = "$date";

    /// <summary>A date when the object is a date tag; otherwise a group that dotted names resolve through.</summary>
    private static object ToObjectValue(JsonElement element) => IsDateTag(element)
        ? ToDate(element.GetProperty(DateTag).GetString()!)
        : element.EnumerateObject().ToDictionary(p => p.Name, p => ToScopeValue(p.Value)) as IReadOnlyDictionary<string, object?>;

    private static bool IsDateTag(JsonElement element) =>
        element.EnumerateObject().Count() == 1
        && element.TryGetProperty(DateTag, out var value)
        && value.ValueKind == JsonValueKind.String;

    private static DateOnly ToDate(string text) =>
        DateOnly.TryParseExact(text, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date)
            ? date
            : throw new InvalidOperationException($"'{text}' is not a date written as yyyy-MM-dd.");
}
