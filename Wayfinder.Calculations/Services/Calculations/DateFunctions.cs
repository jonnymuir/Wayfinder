using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace Wayfinder.Services.Calculations;

/// <summary>
/// The built-in date functions. A date is its own kind of value (<see cref="DateOnly"/>), so it is
/// never mistaken for text or a number, and dates compare with <c>&lt;</c>, <c>=</c> and the rest.
/// There is deliberately no <c>today()</c>: the same expression must give the same answer every day,
/// so a host passes the date it means as a value. Every result must lie between 0001-01-01 and
/// 9999-12-31, as in both runtimes.
/// </summary>
internal static partial class DateFunctions
{
    /// <summary><c>date(y, m, d)</c>. An impossible date, such as 31 February, is an error.</summary>
    public static object? Date(CalculationArguments args)
    {
        args.RequireCount(3);
        var year = args.Whole(0);
        var month = args.Whole(1);
        var day = args.Whole(2);
        return Make(year, month, day) ?? throw new CalculationException($"date() has no date {year}-{month}-{day} in {args.Context}.");
    }

    /// <summary>
    /// <c>parseDate(text, format)</c>: reads text in exactly one format, built from <c>yyyy</c>,
    /// <c>MM</c>/<c>M</c>, <c>dd</c>/<c>d</c> and the separators <c>/ - .</c> and space.
    /// </summary>
    public static object? ParseDate(CalculationArguments args)
    {
        args.RequireCount(2);
        var text = args.Text(0);
        var format = args.Text(1);
        var pattern = FormatPattern(format) ?? throw new CalculationException(
            $"parseDate() format '{format}' must use yyyy, MM or M, dd or d once each, with / - . or space between, in {args.Context}.");
        var match = Regex.Match(text, pattern, RegexOptions.CultureInvariant, RegexPolicy.Timeout);
        var date = match.Success ? Make(Group(match, "y"), Group(match, "m"), Group(match, "d")) : null;
        return date ?? throw new CalculationException($"parseDate() cannot read '{text}' as {format} in {args.Context}.");
    }

    /// <summary>
    /// <c>formatDate(date, format)</c>: the date as text in the same formats <c>parseDate</c> reads, so the one undoes
    /// the other: <c>yyyy</c> four digits, <c>MM</c> and <c>dd</c> two, <c>M</c> and <c>d</c> as few as the number needs.
    /// </summary>
    public static object? FormatDate(CalculationArguments args)
    {
        args.RequireCount(2);
        var date = args.Date(0);
        var format = args.Text(1);
        var tokens = FormatTokens(format) ?? throw new CalculationException(
            $"formatDate() format '{format}' must use yyyy, MM or M, dd or d once each, with / - . or space between, in {args.Context}.");
        return string.Concat(tokens.Select(token => token switch
        {
            "yyyy" => date.Year.ToString("D4", CultureInfo.InvariantCulture),
            "MM" => date.Month.ToString("D2", CultureInfo.InvariantCulture),
            "M" => date.Month.ToString(CultureInfo.InvariantCulture),
            "dd" => date.Day.ToString("D2", CultureInfo.InvariantCulture),
            "d" => date.Day.ToString(CultureInfo.InvariantCulture),
            _ => token,
        }));
    }

    public static object? Year(CalculationArguments args) => Part(args, date => date.Year);

    public static object? Month(CalculationArguments args) => Part(args, date => date.Month);

    public static object? Day(CalculationArguments args) => Part(args, date => date.Day);

    public static object? AddDays(CalculationArguments args) => Shift(args, (date, n) => date.AddDays(n));

    /// <summary>Month ends clamp: 31 January plus one month is the last day of February.</summary>
    public static object? AddMonths(CalculationArguments args) => Shift(args, (date, n) => date.AddMonths(n));

    /// <summary>29 February plus one year is 28 February.</summary>
    public static object? AddYears(CalculationArguments args) => Shift(args, (date, n) => date.AddYears(n));

    /// <summary><c>daysBetween(a, b)</c>: days from <c>a</c> to <c>b</c>, negative when <c>b</c> is earlier.</summary>
    public static object? DaysBetween(CalculationArguments args)
    {
        args.RequireCount(2);
        var from = args.Date(0);
        return (decimal)(args.Date(1).DayNumber - from.DayNumber);
    }

    /// <summary>
    /// Whole months from <c>a</c> to <c>b</c>, as a spreadsheet's DATEDIF counts them: a month is
    /// complete once the day of the month is reached again. Negative when <c>b</c> is earlier.
    /// </summary>
    public static object? WholeMonthsBetween(CalculationArguments args) => Whole(args, (from, to) =>
        ((to.Year - from.Year) * 12) + to.Month - from.Month - (to.Day < from.Day ? 1 : 0));

    /// <summary>
    /// Whole years from <c>a</c> to <c>b</c>, as a spreadsheet's DATEDIF counts them, so
    /// <c>wholeYearsBetween(dateOfBirth, asAt)</c> is an age. Someone born on 29 February is a year
    /// older on 1 March in a common year, as UK law treats ages.
    /// </summary>
    public static object? WholeYearsBetween(CalculationArguments args) => Whole(args, (from, to) =>
        to.Year - from.Year - ((to.Month, to.Day).CompareTo((from.Month, from.Day)) < 0 ? 1 : 0));

    private static DateOnly? Make(int year, int month, int day) =>
        year is >= 1 and <= 9999 && month is >= 1 and <= 12 && day >= 1 && day <= DateTime.DaysInMonth(year, month)
            ? new DateOnly(year, month, day)
            : null;

    private static decimal Part(CalculationArguments args, Func<DateOnly, int> part)
    {
        args.RequireCount(1);
        return (decimal)part(args.Date(0));
    }

    private static DateOnly Shift(CalculationArguments args, Func<DateOnly, int, DateOnly> shift)
    {
        args.RequireCount(2);
        var date = args.Date(0);
        var amount = args.Whole(1);
        try
        {
            return shift(date, amount);
        }
        catch (ArgumentOutOfRangeException)
        {
            throw new CalculationException($"{args.Function}() goes past the dates the language supports (0001-01-01 to 9999-12-31) in {args.Context}.");
        }
    }

    private static decimal Whole(CalculationArguments args, Func<DateOnly, DateOnly, int> count)
    {
        args.RequireCount(2);
        var from = args.Date(0);
        var to = args.Date(1);
        return (decimal)(to >= from ? count(from, to) : -count(to, from));
    }

    private static int Group(Match match, string group) => int.Parse(match.Groups[group].ValueSpan, NumberStyles.None, CultureInfo.InvariantCulture);

    /// <summary>The anchored pattern for a format, or null when the format is not one the language reads.</summary>
    private static string? FormatPattern(string format) =>
        FormatTokens(format) is { } tokens ? $"^{string.Concat(tokens.Select(token => TokenGroup(token) ?? Regex.Escape(token)))}$" : null;

    /// <summary>
    /// A format's pieces, or null when it is not one the language reads: nothing but <c>yyyy</c>, <c>MM</c> or
    /// <c>M</c>, <c>dd</c> or <c>d</c>, each once, and <c>/</c>, <c>-</c>, <c>.</c> or a space between.
    /// </summary>
    private static List<string>? FormatTokens(string format)
    {
        var tokens = FormatToken().Matches(format).Select(t => t.Value).ToList();
        if (string.Concat(tokens) != format)
        {
            return null;
        }

        var parts = tokens.Where(token => TokenGroup(token) is not null).Select(token => token[0]).ToList();
        return parts.Count == 3 && parts.Distinct().Count() == 3 ? tokens : null;
    }

    private static string? TokenGroup(string token) => token switch
    {
        "yyyy" => "(?<y>[0-9]{4})",
        "MM" => "(?<m>[0-9]{2})",
        "M" => "(?<m>[0-9]{1,2})",
        "dd" => "(?<d>[0-9]{2})",
        "d" => "(?<d>[0-9]{1,2})",
        _ => null,
    };

    [GeneratedRegex("yyyy|MM|M|dd|d|[/\\-. ]", RegexOptions.CultureInvariant)]
    private static partial Regex FormatToken();
}
