using System.Text.RegularExpressions;

namespace Wayfinder.Services.Calculations;

/// <summary>
/// The built-in functions that take values. <c>lookup</c> is not here: its first argument names a
/// table rather than giving a value, so the evaluator handles it. Every function here is covered
/// by the shared golden fixtures, which the browser runtime must also pass.
/// </summary>
internal static class CoreFunctions
{
    public static object? If(CalculationArguments args)
    {
        args.RequireCount(3);
        return args.Boolean(0) ? args.Value(1) : args.Value(2);
    }

    public static object? Min(CalculationArguments args) => Fold(args, Math.Min);

    public static object? Max(CalculationArguments args) => Fold(args, Math.Max);

    public static object? Clamp(CalculationArguments args)
    {
        args.RequireCount(3);
        return Math.Min(Math.Max(args.Number(0), args.Number(1)), args.Number(2));
    }

    public static object? Abs(CalculationArguments args)
    {
        args.RequireCount(1);
        return Math.Abs(args.Number(0));
    }

    public static object? Floor(CalculationArguments args)
    {
        args.RequireCount(1);
        return Math.Floor(args.Number(0));
    }

    public static object? Round(CalculationArguments args)
    {
        if (args.Count is not (1 or 2))
        {
            throw new CalculationException($"round() expects 1 or 2 arguments in {args.Context}.");
        }

        var places = args.Count == 2 ? (int)args.Number(1) : 0;
        return Math.Round(args.Number(0), places, MidpointRounding.AwayFromZero);
    }

    /// <summary>The one function that leaves decimal arithmetic: fractional exponents are not exact in any base.</summary>
    public static object? Pow(CalculationArguments args)
    {
        args.RequireCount(2);
        return (decimal)Math.Pow((double)args.Number(0), (double)args.Number(1));
    }

    public static object? Matches(CalculationArguments args)
    {
        args.RequireCount(2);
        var text = args.Text(0);
        var pattern = args.Text(1);
        try
        {
            return Regex.IsMatch(text, pattern, RegexOptions.None, RegexPolicy.Timeout);
        }
        catch (RegexParseException ex)
        {
            throw new CalculationException($"matches() has an invalid pattern '{pattern}' in {args.Context}: {ex.Message}");
        }
        catch (RegexMatchTimeoutException)
        {
            throw new CalculationException($"matches() pattern '{pattern}' took too long to evaluate in {args.Context}.");
        }
    }

    private static decimal Fold(CalculationArguments args, Func<decimal, decimal, decimal> combine)
    {
        if (args.Count < 2)
        {
            throw new CalculationException($"{args.Function}() expects at least 2 arguments in {args.Context}.");
        }

        var result = args.Number(0);
        for (var i = 1; i < args.Count; i++)
        {
            result = combine(result, args.Number(i));
        }

        return result;
    }
}
