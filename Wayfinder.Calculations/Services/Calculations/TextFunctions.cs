using System.Globalization;
using System.Text.RegularExpressions;

namespace Wayfinder.Services.Calculations;

/// <summary>
/// The built-in text functions. They are culture-invariant and ordinal, so the same expression gives
/// the same text on every machine and in both runtimes. Positions and lengths count UTF-16 code
/// units, which both runtimes share; an out-of-range position clamps rather than failing. No result
/// may be longer than <see cref="MaxLength"/>, checked before it is built, so an expression always
/// finishes in bounded memory.
/// </summary>
internal static partial class TextFunctions
{
    public const int MaxLength = 100_000;

    /// <summary>Removes leading and trailing Unicode White_Space, the same set in both runtimes.</summary>
    public static object? Trim(CalculationArguments args)
    {
        args.RequireCount(1);
        return args.Text(0).Trim();
    }

    /// <summary>One-to-one, culture-invariant case mapping: <c>upper('straße')</c> is <c>STRAßE</c> and <c>upper('i')</c> is <c>I</c> everywhere.</summary>
    public static object? Upper(CalculationArguments args)
    {
        args.RequireCount(1);
        return args.Text(0).ToUpperInvariant();
    }

    public static object? Lower(CalculationArguments args)
    {
        args.RequireCount(1);
        return args.Text(0).ToLowerInvariant();
    }

    public static object? Len(CalculationArguments args)
    {
        args.RequireCount(1);
        return (decimal)args.Text(0).Length;
    }

    public static object? Left(CalculationArguments args)
    {
        args.RequireCount(2);
        var text = args.Text(0);
        return text[..Math.Clamp(args.Whole(1), 0, text.Length)];
    }

    public static object? Right(CalculationArguments args)
    {
        args.RequireCount(2);
        var text = args.Text(0);
        return text[(text.Length - Math.Clamp(args.Whole(1), 0, text.Length))..];
    }

    /// <summary><c>mid(s, start, n)</c>: up to <c>n</c> characters from the 1-based <c>start</c>, as in a spreadsheet.</summary>
    public static object? Mid(CalculationArguments args)
    {
        args.RequireCount(3);
        var text = args.Text(0);
        var from = Math.Clamp(args.Whole(1) - 1L, 0, text.Length);
        var length = Math.Clamp(args.Whole(2), 0, text.Length - from);
        return text.Substring((int)from, (int)length);
    }

    /// <summary>Joins text. <c>+</c> stays numeric, so joining never happens by accident.</summary>
    public static object? Concat(CalculationArguments args)
    {
        args.RequireAtLeast(2);
        var parts = Enumerable.Range(0, args.Count).Select(args.Text).ToList();
        return Bounded(parts.Sum(part => (long)part.Length), args, () => string.Concat(parts));
    }

    /// <summary>Replaces every occurrence of literal text (not a pattern), ordinally.</summary>
    public static object? Replace(CalculationArguments args)
    {
        args.RequireCount(3);
        var text = args.Text(0);
        var find = args.Text(1);
        var with = args.Text(2);
        if (find.Length == 0)
        {
            throw new CalculationException($"replace() needs text to find in {args.Context}.");
        }

        var length = text.Length + (Occurrences(text, find) * ((long)with.Length - find.Length));
        return Bounded(length, args, () => text.Replace(find, with, StringComparison.Ordinal));
    }

    /// <summary>
    /// <c>replaceMatches(text, pattern, with)</c>: replaces every match of a regular expression, left to right, with
    /// literal text (<c>$1</c> and the like are not read, since runtimes spell them differently). A pattern that matches
    /// nothing at all, which runtimes also treat differently, is an error, as is one that takes too long.
    /// </summary>
    public static object? ReplaceMatches(CalculationArguments args)
    {
        args.RequireCount(3);
        var text = args.Text(0);
        var pattern = args.Text(1);
        var with = args.Text(2);
        try
        {
            var found = Regex.Matches(text, pattern, RegexOptions.None, RegexPolicy.Timeout).ToList();
            if (found.Exists(match => match.Length == 0))
            {
                throw new CalculationException($"replaceMatches() pattern '{pattern}' matches nothing at all in {args.Context}; it must match at least one character.");
            }

            var length = text.Length + found.Sum(match => (long)with.Length - match.Length);
            return Bounded(length, args, () => Regex.Replace(text, pattern, _ => with, RegexOptions.None, RegexPolicy.Timeout));
        }
        catch (RegexParseException ex)
        {
            throw new CalculationException($"replaceMatches() has an invalid pattern '{pattern}' in {args.Context}: {ex.Message}");
        }
        catch (RegexMatchTimeoutException)
        {
            throw new CalculationException($"replaceMatches() pattern '{pattern}' took too long to evaluate in {args.Context}.");
        }
    }

    /// <summary><c>padLeft(s, n, ch)</c>: pads to <c>n</c> characters with the single character <c>ch</c>; longer text is unchanged.</summary>
    public static object? PadLeft(CalculationArguments args)
    {
        args.RequireCount(3);
        var text = args.Text(0);
        var width = args.Whole(1);
        var padding = args.Text(2);
        if (padding.Length != 1)
        {
            throw new CalculationException($"padLeft() needs exactly one padding character in {args.Context}.");
        }

        return Bounded(width, args, () => text.PadLeft(Math.Max(width, text.Length), padding[0]));
    }

    public static object? StartsWith(CalculationArguments args)
    {
        args.RequireCount(2);
        return args.Text(0).StartsWith(args.Text(1), StringComparison.Ordinal);
    }

    public static object? EndsWith(CalculationArguments args)
    {
        args.RequireCount(2);
        return args.Text(0).EndsWith(args.Text(1), StringComparison.Ordinal);
    }

    public static object? Contains(CalculationArguments args)
    {
        args.RequireCount(2);
        return args.Text(0).Contains(args.Text(1), StringComparison.Ordinal);
    }

    /// <summary>True for nothing, or text that is empty or only White_Space. A number or a boolean is never blank.</summary>
    public static object? IsBlank(CalculationArguments args)
    {
        args.RequireCount(1);
        return Blank(args.Value(0));
    }

    /// <summary>The first argument that is not blank, evaluating no further; nothing if all are blank.</summary>
    public static object? Coalesce(CalculationArguments args)
    {
        args.RequireAtLeast(2);
        for (var i = 0; i < args.Count; i++)
        {
            var value = args.Value(i);
            if (!Blank(value))
            {
                return value;
            }
        }

        return null;
    }

    /// <summary>Reads text as a number: digits with an optional sign and decimal point, nothing else. <c>number('1,000')</c> is an error.</summary>
    public static object? Number(CalculationArguments args)
    {
        args.RequireCount(1);
        var text = args.Text(0);
        return StrictNumber().IsMatch(text) && decimal.TryParse(text, NumberStyles.AllowLeadingSign | NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out var number)
            ? number
            : throw new CalculationException($"number() cannot read '{text}' as a number in {args.Context}.");
    }

    /// <summary><c>text(n, places)</c>: the number with exactly <c>places</c> decimal places (0 to 12), rounded away from zero.</summary>
    public static object? Text(CalculationArguments args)
    {
        args.RequireCount(2);
        var number = args.Number(0);
        var places = args.Whole(1);
        if (places is < 0 or > 12)
        {
            throw new CalculationException($"text() takes 0 to 12 decimal places in {args.Context}.");
        }

        var rounded = Math.Round(number, places, MidpointRounding.AwayFromZero);
        return (rounded == 0m ? 0m : rounded).ToString($"F{places}", CultureInfo.InvariantCulture);
    }

    private static long Occurrences(string text, string find)
    {
        var count = 0L;
        for (var at = text.IndexOf(find, StringComparison.Ordinal); at >= 0; at = text.IndexOf(find, at + find.Length, StringComparison.Ordinal))
        {
            count++;
        }

        return count;
    }

    private static bool Blank(object? value) => value is null || (value is string text && string.IsNullOrWhiteSpace(text));

    private static string Bounded(long length, CalculationArguments args, Func<string> build) =>
        length <= MaxLength
            ? build()
            : throw new CalculationException($"{args.Function}() would make text longer than {MaxLength} characters in {args.Context}.");

    [GeneratedRegex(@"^-?[0-9]+(\.[0-9]+)?$", RegexOptions.CultureInvariant)]
    private static partial Regex StrictNumber();
}
