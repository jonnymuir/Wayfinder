using System.Globalization;

namespace Wayfinder.Services.Calculations;

/// <summary>Values as they appear in error messages.</summary>
internal static class CalculationValueText
{
    /// <summary>How a value appears in an error message: the same on every machine, so a date is ISO 8601.</summary>
    public static string Describe(object? value) => value switch
    {
        null => "nothing",
        DateOnly date => $"'{date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)}'",
        IFormattable formattable => $"'{formattable.ToString(null, CultureInfo.InvariantCulture)}'",
        _ => $"'{value}'",
    };
}
