namespace Wayfinder.Services.Calculations;

/// <summary>
/// The language's type checks. A value is used as a number, true/false or text only if it already
/// is one: nothing is coerced, so <c>1 + '1'</c> is an error rather than <c>2</c> or <c>'11'</c>.
/// </summary>
internal static class CalculationValues
{
    public static decimal ToDecimal(object? value, string context) => value switch
    {
        decimal d => d,
        int i => i,
        long l => l,
        double dbl => (decimal)dbl,
        _ => throw new CalculationException($"Expected a number but got {CalculationValueText.Describe(value)} in {context}.")
    };

    public static bool ToBool(object? value, string context) => value switch
    {
        bool b => b,
        _ => throw new CalculationException($"Expected true/false but got {CalculationValueText.Describe(value)} in {context}.")
    };

    public static string ToStr(object? value, string context) => value switch
    {
        string s => s,
        _ => throw new CalculationException($"Expected a string but got {CalculationValueText.Describe(value)} in {context}.")
    };

    public static DateOnly ToDate(object? value, string context) => value switch
    {
        DateOnly date => date,
        _ => throw new CalculationException($"Expected a date but got {CalculationValueText.Describe(value)} in {context}.")
    };

    /// <summary>A number that must be whole and fit an <see cref="int"/>, such as a count or a position.</summary>
    public static int ToInteger(object? value, string context)
    {
        var number = ToDecimal(value, context);
        if (!IsWholeInt(number))
        {
            throw new CalculationException($"Expected a whole number in {context}.");
        }

        return (int)number;
    }

    private static bool IsWholeInt(decimal number) => number == Math.Floor(number) && number is >= int.MinValue and <= int.MaxValue;
}
