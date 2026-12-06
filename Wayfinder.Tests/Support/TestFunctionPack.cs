using Wayfinder.Services.Calculations;

namespace Wayfinder.Tests.Support;

/// <summary>A function pack for tests: one well-behaved function and two that misbehave in the ways a real pack might.</summary>
public sealed class TestFunctionPack(string name = "test", int version = 1) : ICalculationFunctionPack
{
    public string Name { get; } = name;

    public int Version { get; } = version;

    public IReadOnlyList<ICalculationFunction> Functions { get; } =
    [
        new Function("initials", 1, 2, "The initials of a name.", args =>
            string.Concat(((string)args[0]!).Split(' ', StringSplitOptions.RemoveEmptyEntries).Select(part => part[0]))),
        new Function("crash", 0, 0, "Throws the wrong kind of exception.", _ => throw new InvalidOperationException("secret detail")),
        new Function("plainInt", 0, 0, "Returns an int, which the language does not have.", _ => 42),
        new Function("strict", 1, 1, "Refuses anything but text.", args =>
            args[0] as string ?? throw new CalculationException("needs text.")),
    ];

    private sealed record Function(string Name, int MinArguments, int MaxArguments, string Description, Func<IReadOnlyList<object?>, object?> Body)
        : ICalculationFunction
    {
        public object? Invoke(IReadOnlyList<object?> arguments) => Body(arguments);
    }
}
