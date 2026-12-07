namespace Wayfinder.Services.Calculations;

/// <summary>
/// The calculation language guide (docs/guides/calculation-language.md), shipped inside this
/// package so a host can hand it to an authoring agent or a person without a link to follow.
/// </summary>
public static class CalculationLanguageGuide
{
    private static readonly Lazy<string> Text = new(Read);

    /// <summary>The whole guide, as Markdown.</summary>
    public static string Markdown => Text.Value;

    private static string Read()
    {
        using var stream = typeof(CalculationLanguageGuide).Assembly.GetManifestResourceStream("Wayfinder.Calculations.calculation-language.md")
            ?? throw new InvalidOperationException("The calculation language guide is missing from Wayfinder.Calculations.");
        using var reader = new StreamReader(stream);
        return reader.ReadToEnd();
    }
}
