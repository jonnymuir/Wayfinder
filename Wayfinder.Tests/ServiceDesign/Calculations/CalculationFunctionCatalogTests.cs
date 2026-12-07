using FluentAssertions;
using Wayfinder.Models.ServiceDesign.Calculations;
using Wayfinder.Services.Calculations;

namespace Wayfinder.Tests.ServiceDesign.Calculations;

/// <summary>
/// The catalog an editor and an authoring agent read describes every built-in function exactly
/// as the evaluator runs it: the argument counts it states are the ones a call is held to.
/// </summary>
public class CalculationFunctionCatalogTests
{
    private static readonly CalculationEvaluator Evaluator = new(CalculationFunctionRegistry.Core);

    public static TheoryData<string> BuiltIns() => [.. CalculationFunctionRegistry.Core.Catalog().Select(function => function.Name)];

    private static CalculationFunctionDescriptor Describe(string name) => CalculationFunctionRegistry.Core.Catalog().Single(function => function.Name == name);

    private static Action Call(string name, int arguments) => () => Evaluator.EvaluateExpression(
        $"{name}({string.Join(", ", Enumerable.Repeat("t", arguments))})",
        new Dictionary<string, object?> { ["t"] = 1m },
        new ServiceBlueprintCalculationSet());

    [Theory]
    [MemberData(nameof(BuiltIns))]
    public void Every_built_in_function_is_described_with_a_name_for_each_argument_it_can_take(string name)
    {
        var function = Describe(name);

        function.Pack.Should().BeNull();
        function.Description.Should().NotBeNullOrWhiteSpace().And.EndWith(".");
        function.Parameters.Should().HaveCount(function.MaxArguments ?? function.MinArguments).And.OnlyHaveUniqueItems();
    }

    [Theory]
    [MemberData(nameof(BuiltIns))]
    public void A_call_with_fewer_arguments_than_the_catalog_requires_is_refused(string name)
    {
        Call(name, Describe(name).MinArguments - 1).Should().Throw<CalculationException>().WithMessage($"{name}() expects*");
    }

    [Theory]
    [MemberData(nameof(BuiltIns))]
    public void A_call_with_more_arguments_than_the_catalog_allows_is_refused(string name)
    {
        var function = Describe(name);
        var tooMany = (function.MaxArguments ?? 5) + 1;

        var act = Call(name, tooMany);

        if (function.MaxArguments is null)
        {
            PassesTheCountCheck(name, act);
        }
        else
        {
            act.Should().Throw<CalculationException>().WithMessage($"{name}() expects*");
        }
    }

    [Theory]
    [MemberData(nameof(BuiltIns))]
    public void A_call_with_the_arguments_the_catalog_requires_passes_the_argument_count_check(string name)
    {
        PassesTheCountCheck(name, Call(name, Describe(name).MinArguments));
    }

    [Theory]
    [MemberData(nameof(BuiltIns))]
    public void The_language_guide_shipped_in_the_package_documents_every_built_in_function(string name)
    {
        CalculationLanguageGuide.Markdown.Should().Contain($"`{name}`");
    }

    /// <summary>The values may still be the wrong kind for the function; only the count is under test.</summary>
    private static void PassesTheCountCheck(string name, Action call)
    {
        try
        {
            call();
        }
        catch (CalculationException ex)
        {
            ex.Message.Should().NotContain($"{name}() expects");
        }
    }
}
