using System.Globalization;

namespace Wayfinder.Models.ServiceDesign.Calculations;

/// <summary>One declared valueKind/default pair: <see cref="Label"/> names it in messages, <see cref="Path"/> locates it.</summary>
internal sealed record ValueKindDeclaration(string Label, string Path, string? ValueKind, string? Default);

/// <summary>
/// The scalar kinds a service-sourced field (or a shape property) may declare, and the checks on its
/// stand-in default. A "date" default is written as yyyy-MM-dd and becomes a calculation date.
/// </summary>
internal static class ServiceValueKinds
{
    private const string Kinds = "\"number\", \"string\", \"boolean\" or \"date\"";

    public static IEnumerable<ServiceBlueprintDiagnostic> Check(ValueKindDeclaration declaration, string omitHint)
    {
        var hasValueKind = !string.IsNullOrWhiteSpace(declaration.ValueKind);
        var hasDefault = !string.IsNullOrWhiteSpace(declaration.Default);
        var kind = declaration.ValueKind?.Trim().ToLowerInvariant();
        if (hasValueKind && kind is not ("number" or "string" or "boolean" or "date"))
        {
            yield return new ServiceBlueprintDiagnostic(
                "CALC_FIELD_INVALID_VALUE_KIND",
                declaration.Path,
                $"'{declaration.Label}' declares valueKind '{declaration.ValueKind}'. Expected {Kinds}, {omitHint}.");
        }

        if (hasDefault && !hasValueKind)
        {
            yield return new ServiceBlueprintDiagnostic(
                "CALC_FIELD_DEFAULT_WITHOUT_VALUE_KIND",
                declaration.Path,
                $"'{declaration.Label}' declares a default but no valueKind — validation can't parse the " +
                "default without knowing its kind. Add \"valueKind\": \"number\" | \"string\" | \"boolean\" | \"date\".");
        }
        else if (hasDefault && DefaultProblem(kind!, declaration.Default!) is { } problem)
        {
            yield return new ServiceBlueprintDiagnostic(
                "CALC_FIELD_DEFAULT_UNPARSEABLE",
                declaration.Path,
                $"'{declaration.Label}' declares valueKind \"{kind}\" but its default '{declaration.Default}' {problem}.");
        }
    }

    /// <summary>Why a default does not parse as its kind, or null when it does.</summary>
    private static string? DefaultProblem(string kind, string @default) => kind switch
    {
        "number" when !decimal.TryParse(@default.Replace("£", "").Replace(",", "").Trim(), NumberStyles.Number, CultureInfo.InvariantCulture, out _) => "is not a number",
        "boolean" when !bool.TryParse(@default.Trim(), out _) => "is not true/false",
        "date" when !DateOnly.TryParseExact(@default.Trim(), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _) => "is not a date written as yyyy-MM-dd",
        _ => null,
    };
}
