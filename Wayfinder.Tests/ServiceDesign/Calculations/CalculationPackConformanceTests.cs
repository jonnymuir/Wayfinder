using System.Globalization;
using FluentAssertions;
using Wayfinder.Services.Calculations;

namespace Wayfinder.Tests.ServiceDesign.Calculations;

/// <summary>The kit a pack author runs: it passes a pack that behaves, and names each way a pack does not.</summary>
public class CalculationPackConformanceTests
{
    private sealed class Pack(params ICalculationFunction[] functions) : ICalculationFunctionPack
    {
        public string Name => "demo";

        public int Version => 1;

        public IReadOnlyList<ICalculationFunction> Functions { get; } = functions;
    }

    private sealed record Function(string Name, Func<IReadOnlyList<object?>, object?> Body) : ICalculationFunction
    {
        public int MinArguments => 1;

        public int MaxArguments => 1;

        public string Description => Name;

        public object? Invoke(IReadOnlyList<object?> arguments) => Body(arguments);
    }

    private static readonly Function Shout = new("shout", args =>
        (args[0] as string ?? throw new CalculationException("needs text.")).ToUpperInvariant());

    private const string ShoutFixtures = """
        { "cases": [
          { "name": "shouts text", "expr": "demo.shout('quiet')", "expect": "QUIET" },
          { "name": "shouts an input", "inputs": { "word": "inch" }, "expr": "demo.shout(word)", "expect": "INCH" },
          { "name": "refuses a number", "expr": "demo.shout(1)", "expectError": true }
        ] }
        """;

    [Fact]
    public void A_pack_that_behaves_passes()
    {
        CalculationPackConformance.Check(new Pack(Shout), ShoutFixtures).Should().BeEmpty();
    }

    [Fact]
    public void A_function_that_depends_on_the_machine_culture_is_caught()
    {
        var cultural = new Function("shout", args => ((string)args[0]!).ToUpper(CultureInfo.CurrentCulture));

        CalculationPackConformance.Check(new Pack(cultural), ShoutFixtures.Replace("refuses a number", "unused", StringComparison.Ordinal)
            .Replace("demo.shout(1)", "demo.shout('x') + 1", StringComparison.Ordinal))
            .Should().Contain("shouts an input: gives a different result under tr-TR.");
    }

    [Fact]
    public void A_function_that_throws_the_wrong_exception_on_bad_input_is_caught()
    {
        var careless = new Function("shout", args => ((string)args[0]!).ToUpperInvariant());

        CalculationPackConformance.Check(new Pack(careless), ShoutFixtures)
            .Should().ContainSingle(failure => failure.StartsWith("refuses a number: a function threw something other than a CalculationException", StringComparison.Ordinal));
    }

    [Fact]
    public void A_wrong_result_is_reported_with_what_was_expected()
    {
        var wrong = new Function("shout", args => ((string)args[0]!).ToLowerInvariant());

        CalculationPackConformance.Check(new Pack(wrong), ShoutFixtures).Should().Contain("shouts text: expected QUIET but got quiet.");
    }

    [Fact]
    public void A_function_with_no_fixture_is_reported()
    {
        var whisper = new Function("whisper", args => ((string)args[0]!).ToLowerInvariant());

        CalculationPackConformance.Check(new Pack(Shout, whisper), ShoutFixtures).Should().Contain("demo.whisper has no fixture.");
    }
}
