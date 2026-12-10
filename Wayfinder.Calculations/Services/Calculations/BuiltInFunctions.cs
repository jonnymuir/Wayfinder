using System.Collections.Frozen;

namespace Wayfinder.Services.Calculations;

/// <summary>
/// One built-in function: what it is called, the arguments it takes and what it does, beside the
/// code that runs it, so the catalog an editor or agent reads can never drift from the evaluator.
/// </summary>
/// <param name="Parameters">A name for each argument, in order; the first <paramref name="MinArguments"/> are required.</param>
/// <param name="MaxArguments">The most arguments it takes, or null when it takes any number.</param>
internal sealed record BuiltInFunction(
    string Name, IReadOnlyList<string> Parameters, int MinArguments, int? MaxArguments, string Description, Func<CalculationArguments, object?>? Invoke);

/// <summary>The built-in functions, in the order the catalog lists them.</summary>
internal static class BuiltInFunctions
{
    /// <summary><c>lookup</c> reads the scope's tables, so the evaluator runs it itself; it has no <see cref="BuiltInFunction.Invoke"/>.</summary>
    public static IReadOnlyList<BuiltInFunction> All { get; } =
    [
        new("lookup", ["tableName", "key"], 2, 2, "The value for a key in a table of values or codes; the table is a bare name.", null),
        new("if", ["cond", "then", "else"], 3, 3, "One of two values; only the branch taken is evaluated.", CoreFunctions.If),
        new("min", ["a", "b"], 2, null, "The smallest of two or more numbers.", CoreFunctions.Min),
        new("max", ["a", "b"], 2, null, "The largest of two or more numbers.", CoreFunctions.Max),
        new("clamp", ["value", "lo", "hi"], 3, 3, "A number held between lo and hi.", CoreFunctions.Clamp),
        new("abs", ["x"], 1, 1, "A number without its sign.", CoreFunctions.Abs),
        new("floor", ["x"], 1, 1, "A number rounded down, towards negative infinity.", CoreFunctions.Floor),
        new("round", ["x", "places"], 1, 2, "A number rounded to whole numbers, or to some decimal places; halves round away from zero.", CoreFunctions.Round),
        new("pow", ["x", "y"], 2, 2, "x raised to the power y.", CoreFunctions.Pow),
        new("matches", ["text", "pattern"], 2, 2, "True when a regular expression matches the text.", CoreFunctions.Matches),
        new("trim", ["text"], 1, 1, "Text without its surrounding spaces.", TextFunctions.Trim),
        new("upper", ["text"], 1, 1, "Text in upper case, the same on every machine.", TextFunctions.Upper),
        new("lower", ["text"], 1, 1, "Text in lower case, the same on every machine.", TextFunctions.Lower),
        new("len", ["text"], 1, 1, "The number of characters in some text.", TextFunctions.Len),
        new("left", ["text", "count"], 2, 2, "The first count characters of some text.", TextFunctions.Left),
        new("right", ["text", "count"], 2, 2, "The last count characters of some text.", TextFunctions.Right),
        new("mid", ["text", "start", "count"], 3, 3, "count characters of some text from start, counting from 1.", TextFunctions.Mid),
        new("concat", ["a", "b"], 2, null, "Two or more values joined as text.", TextFunctions.Concat),
        new("replace", ["text", "find", "with"], 3, 3, "Text with every occurrence of some literal text replaced.", TextFunctions.Replace),
        new("replaceMatches", ["text", "pattern", "with"], 3, 3, "Text with every match of a regular expression replaced by literal text.", TextFunctions.ReplaceMatches),
        new("padLeft", ["text", "width", "ch"], 3, 3, "Text padded on the left to a width with one character.", TextFunctions.PadLeft),
        new("startsWith", ["text", "prefix"], 2, 2, "True when the text starts with the prefix.", TextFunctions.StartsWith),
        new("endsWith", ["text", "suffix"], 2, 2, "True when the text ends with the suffix.", TextFunctions.EndsWith),
        new("contains", ["text", "part"], 2, 2, "True when the text contains the part.", TextFunctions.Contains),
        new("isBlank", ["value"], 1, 1, "True for nothing, or text of only spaces.", TextFunctions.IsBlank),
        new("coalesce", ["a", "b"], 2, null, "The first of two or more values that is not blank.", TextFunctions.Coalesce),
        new("number", ["text"], 1, 1, "Text read as a number, strictly; anything else is an error.", TextFunctions.Number),
        new("text", ["number", "places"], 2, 2, "A number as text with a fixed number of decimal places.", TextFunctions.Text),
        new("date", ["year", "month", "day"], 3, 3, "A date; an impossible one is an error.", DateFunctions.Date),
        new("parseDate", ["text", "format"], 2, 2, "Text read as a date in one exact format, such as dd/MM/yyyy.", DateFunctions.ParseDate),
        new("formatDate", ["date", "format"], 2, 2, "A date as text in one exact format, such as yyyy-MM-dd; the reverse of parseDate.", DateFunctions.FormatDate),
        new("year", ["date"], 1, 1, "The year of a date.", DateFunctions.Year),
        new("month", ["date"], 1, 1, "The month of a date, 1 to 12.", DateFunctions.Month),
        new("day", ["date"], 1, 1, "The day of the month of a date.", DateFunctions.Day),
        new("addDays", ["date", "days"], 2, 2, "A date some days later, or earlier for a negative number.", DateFunctions.AddDays),
        new("addMonths", ["date", "months"], 2, 2, "A date some months later; the end of a month stays within the month.", DateFunctions.AddMonths),
        new("addYears", ["date", "years"], 2, 2, "A date some years later; 29 February becomes 28 February.", DateFunctions.AddYears),
        new("daysBetween", ["from", "to"], 2, 2, "The days from one date to another, negative when the second is earlier.", DateFunctions.DaysBetween),
        new("wholeMonthsBetween", ["from", "to"], 2, 2, "The complete months between two dates.", DateFunctions.WholeMonthsBetween),
        new("wholeYearsBetween", ["from", "to"], 2, 2, "The complete years between two dates, such as an age.", DateFunctions.WholeYearsBetween),
    ];

    /// <summary>The functions with code to run, by name.</summary>
    public static FrozenDictionary<string, Func<CalculationArguments, object?>> Runnable { get; } = All
        .Where(function => function.Invoke is not null)
        .ToFrozenDictionary(function => function.Name, function => function.Invoke!, StringComparer.Ordinal);
}
