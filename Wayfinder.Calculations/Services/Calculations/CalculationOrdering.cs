namespace Wayfinder.Services.Calculations;

/// <summary>What <c>&lt;</c>, <c>&lt;=</c>, <c>&gt;</c> and <c>&gt;=</c> compare: two numbers, or two dates.</summary>
internal static class CalculationOrdering
{
    /// <summary>
    /// Orders two values for <c>&lt;</c>, <c>&lt;=</c>, <c>&gt;</c> and <c>&gt;=</c>: two numbers, or two
    /// dates. A date never compares with anything but a date.
    /// </summary>
    public static int Compare(object? left, object? right, string context)
    {
        if (left is DateOnly || right is DateOnly)
        {
            return left is DateOnly from && right is DateOnly to
                ? from.CompareTo(to)
                : throw new CalculationException($"Expected two dates to compare but got {CalculationValueText.Describe(left)} and {CalculationValueText.Describe(right)} in {context}.");
        }

        return CalculationValues.ToDecimal(left, context).CompareTo(CalculationValues.ToDecimal(right, context));
    }
}
