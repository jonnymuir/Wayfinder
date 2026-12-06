namespace Wayfinder.Services.Calculations;

/// <summary>
/// The arguments of one function call. Each is evaluated only when the function asks for it, in
/// the order it asks, so <c>if</c> evaluates only the branch it takes and a type error is reported
/// for the first argument the function reads. A function sees values, never the scope.
/// </summary>
internal sealed class CalculationArguments(string function, int count, Func<int, object?> evaluate, string context)
{
    public string Function => function;

    public int Count => count;

    /// <summary>Where the call is, for error messages: a field name or the expression.</summary>
    public string Context => context;

    public object? Value(int index) => evaluate(index);

    public decimal Number(int index) => CalculationValues.ToDecimal(evaluate(index), context);

    public bool Boolean(int index) => CalculationValues.ToBool(evaluate(index), context);

    public string Text(int index) => CalculationValues.ToStr(evaluate(index), context);

    public DateOnly Date(int index) => CalculationValues.ToDate(evaluate(index), context);

    public int Whole(int index) => CalculationValues.ToInteger(evaluate(index), context);

    public void RequireAtLeast(int minimum)
    {
        if (count < minimum)
        {
            throw new CalculationException($"{function}() expects at least {minimum} arguments in {context}.");
        }
    }

    public void RequireCount(int expected)
    {
        if (count != expected)
        {
            throw new CalculationException($"{function}() expects {expected} argument(s), got {count}, in {context}.");
        }
    }
}
