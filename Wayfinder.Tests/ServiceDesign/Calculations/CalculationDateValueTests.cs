using System.Globalization;
using FluentAssertions;
using Wayfinder.Services.Calculations;

namespace Wayfinder.Tests.ServiceDesign.Calculations;

/// <summary>
/// Dates crossing the boundaries of the calculation language: in from JSON (MCP mock inputs, REST,
/// the golden fixtures), out to the live model the browser re-evaluates, and onto the page.
/// </summary>
public class CalculationDateValueTests
{
    [Fact]
    public void A_tagged_date_in_json_becomes_a_date()
    {
        var scope = CalculationScopeJson.ToScopeValues("""{ "asAt": { "$date": "2024-06-15" } }""");

        scope["asAt"].Should().Be(new DateOnly(2024, 6, 15));
    }

    [Fact]
    public void An_object_with_other_keys_stays_a_group()
    {
        var scope = CalculationScopeJson.ToScopeValues("""{ "member": { "$date": "2024-06-15", "age": 44 } }""");

        scope["member"].Should().BeAssignableTo<IReadOnlyDictionary<string, object?>>();
    }

    [Theory]
    [InlineData("15/06/2024")]
    [InlineData("2024-02-30")]
    public void A_tagged_date_that_is_not_an_iso_date_is_refused(string text)
    {
        var act = () => CalculationScopeJson.ToScopeValues($$"""{ "asAt": { "$date": "{{text}}" } }""");

        act.Should().Throw<InvalidOperationException>().WithMessage($"*'{text}'*");
    }

    [Fact]
    public void A_date_in_an_error_message_is_iso_whatever_the_machine_culture()
    {
        var original = CultureInfo.CurrentCulture;
        try
        {
            CultureInfo.CurrentCulture = new CultureInfo("ar-SA");
            var scope = new Dictionary<string, object?> { ["d"] = new DateOnly(2024, 6, 5) };

            var act = () => new CalculationEvaluator().EvaluateExpression("d + 1", scope);

            act.Should().Throw<CalculationException>().WithMessage("*'2024-06-05'*");
        }
        finally
        {
            CultureInfo.CurrentCulture = original;
        }
    }
}
