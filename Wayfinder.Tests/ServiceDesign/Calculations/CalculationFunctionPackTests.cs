using FluentAssertions;
using Wayfinder.Models.ServiceDesign.Calculations;
using Wayfinder.Services.Calculations;
using Wayfinder.Tests.Support;

namespace Wayfinder.Tests.ServiceDesign.Calculations;

/// <summary>A host's function pack: called by namespaced name, only when declared, and never able to fail more than one expression.</summary>
public class CalculationFunctionPackTests
{
    private static readonly CalculationEvaluator Evaluator = new(CalculationFunctionRegistry.Create([new TestFunctionPack()]));

    private static ServiceBlueprintCalculationSet Requiring(string pack = "test", int version = 1) =>
        new() { Requires = [new ServiceBlueprintCalculationRequirement { Pack = pack, Version = version }] };

    private static object? Evaluate(string expression, ServiceBlueprintCalculationSet? set = null) =>
        Evaluator.EvaluateExpression(expression, new Dictionary<string, object?>(), set ?? Requiring());

    [Fact]
    public void A_declared_pack_function_is_called_by_its_namespaced_name()
    {
        Evaluate("test.initials('Ada Lovelace')").Should().Be("AL");
    }

    [Fact]
    public void A_pack_function_is_refused_unless_the_blueprint_declares_its_pack()
    {
        var act = () => Evaluate("test.initials('Ada')", new ServiceBlueprintCalculationSet());

        act.Should().Throw<CalculationException>().WithMessage("*'test' pack declared in calculations.requires*");
    }

    [Fact]
    public void A_pack_function_is_refused_when_the_blueprint_wants_another_version()
    {
        var act = () => Evaluate("test.initials('Ada')", Requiring(version: 2));

        act.Should().Throw<CalculationException>().WithMessage("*version 1 of the 'test' pack*asks for version 2*");
    }

    [Theory]
    [InlineData("test.nosuch(1)", "Unknown function 'test.nosuch'*")]
    [InlineData("other.initials('Ada')", "Unknown function 'other.initials'*")]
    [InlineData("test.initials()", "test.initials() expects 1 to 2 argument(s), got 0*")]
    public void An_unknown_pack_function_or_wrong_argument_count_is_an_error(string expression, string message)
    {
        var act = () => Evaluate(expression);

        act.Should().Throw<CalculationException>().WithMessage(message);
    }

    [Fact]
    public void A_function_that_throws_the_wrong_exception_fails_only_its_expression_without_leaking_detail()
    {
        var act = () => Evaluate("test.crash()");

        act.Should().Throw<CalculationException>().Which.Message.Should().Contain("failed unexpectedly").And.NotContain("secret detail");
    }

    [Fact]
    public void A_function_that_returns_a_value_the_language_does_not_have_is_an_error()
    {
        var act = () => Evaluate("test.plainInt()");

        act.Should().Throw<CalculationException>().WithMessage("*returned a value the language does not have (Int32)*");
    }

    [Fact]
    public void A_function_refusing_bad_input_names_itself_in_the_error()
    {
        var act = () => Evaluate("test.strict(1)");

        act.Should().Throw<CalculationException>().WithMessage("test.strict() in *needs text.");
    }

    [Fact]
    public void A_pack_function_is_not_available_without_the_registry_that_has_it()
    {
        var act = () => new CalculationEvaluator().EvaluateExpression("test.initials('Ada')", new Dictionary<string, object?>(), Requiring());

        act.Should().Throw<CalculationException>().WithMessage("Unknown function 'test.initials'*");
    }

    [Theory]
    [InlineData("uk-gov")]
    [InlineData("1uk")]
    [InlineData("")]
    public void A_pack_needs_a_plain_name(string name)
    {
        var act = () => CalculationFunctionRegistry.Create([new TestFunctionPack(name)]);

        act.Should().Throw<ArgumentException>();
    }

    [Fact]
    public void Two_packs_may_not_share_a_name()
    {
        var act = () => CalculationFunctionRegistry.Create([new TestFunctionPack(), new TestFunctionPack()]);

        act.Should().Throw<ArgumentException>().WithMessage("*more than one pack called 'test'*");
    }

    [Fact]
    public void The_catalog_lists_built_in_and_pack_functions_by_the_name_an_expression_uses()
    {
        var catalog = CalculationFunctionRegistry.Create([new TestFunctionPack()]).Catalog();

        catalog.Select(entry => entry.Name).Should().Contain(["round", "lookup", "wholeYearsBetween", "test.initials"]);
        catalog.Single(entry => entry.Name == "test.initials").Should().BeEquivalentTo(
            new { Pack = "test", PackVersion = 1, MinArguments = 1, MaxArguments = 2, Description = "The initials of a name." });
    }
}
