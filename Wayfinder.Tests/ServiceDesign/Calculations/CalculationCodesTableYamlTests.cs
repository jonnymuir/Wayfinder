using FluentAssertions;
using Wayfinder.Models.ServiceDesign;

namespace Wayfinder.Tests.ServiceDesign.Calculations;

/// <summary>A codes table is written as codes alone, and a numeric table exactly as before.</summary>
public class CalculationCodesTableYamlTests
{
    private const string Yaml = """
        definitionKey: codes-table
        displayName: Codes table
        version: 1
        initialStage: start
        requestPolicy: single
        stages:
          - stageKey: start
            displayName: Start
            queueKey: citizen
        calculations:
          tables:
            gender:
              codes:
                M: Male
                F: Female
            band:
              interpolate: step
              values:
                0: 1
                10: 2
          fields:
            label:
              expr: lookup(gender, 'F')
        """;

    [Fact]
    public void A_codes_table_round_trips_without_gaining_empty_values()
    {
        var written = ServiceBlueprintYaml.Serialize(ServiceBlueprintYaml.Deserialize(Yaml));
        var tables = ServiceBlueprintYaml.Deserialize(written).Calculations!.Tables!;

        tables["gender"].Codes.Should().Equal(new Dictionary<string, string> { ["M"] = "Male", ["F"] = "Female" });
        written.Should().NotContain("values: {}");
        tables["band"].Values.Should().Equal(new Dictionary<string, decimal> { ["0"] = 1m, ["10"] = 2m });
        tables["band"].Codes.Should().BeNull();
    }
}
