using System.Globalization;
using System.Text.Json.Nodes;
using FluentAssertions;
using Microsoft.Extensions.Logging.Abstractions;
using Wayfinder.Engine.Services;
using Wayfinder.Engine.Stores;
using Wayfinder.Models.ServiceDesign;
using Wayfinder.Services.Sanitization;

namespace Wayfinder.Tests.Engine;

/// <summary>
/// A host supplies a date (here the "as at" date a calculation is worked out on) as a service
/// value. A calculated date then shows on the page in GOV.UK style, and reaches the browser's live
/// model tagged as a date, so the client-side preview reads it as a date too, not as text.
/// </summary>
public class ProcessManagerEngineDateValueTests
{
    private const string BlueprintYaml = """
        definitionKey: date-value-test
        displayName: Date Value Test
        version: 1
        initialStage: start
        requestPolicy: single
        queues:
          - key: citizen
            displayName: Applicant
            actor: citizen
        stages:
          - stageKey: start
            displayName: Start
            queueKey: citizen
            components:
              - type: stat-group
                title: Review
                items:
                  - label: Next review
                    fieldKey: nextReview
            routes: []
        gateways: []
        calculations:
          fields:
            asAt:
              source: service
            nextReview:
              expr: addMonths(asAt, 6)
        """;

    private static ServiceRequestResponseEnvelope Current()
    {
        var engine = new ProcessManagerEngine(
            NullLogger.Instance,
            new SingleDefinitionServiceBlueprintStore(ServiceBlueprintYaml.Deserialize(BlueprintYaml)),
            new PassthroughContentSanitizer(),
            (_, _, _) => new Dictionary<string, object?> { ["asAt"] = new DateOnly(2024, 6, 5) });
        return engine.GetCurrent("date-value-test", "tenant", "user");
    }

    [Fact]
    public void A_calculated_date_shows_in_govuk_style_whatever_the_machine_culture()
    {
        var original = CultureInfo.CurrentCulture;
        try
        {
            CultureInfo.CurrentCulture = new CultureInfo("ar-SA");

            var tile = Current().Render!.Components.Single(c => c.Stats is not null).Stats!.Single();

            tile.Value.Should().Be("5 December 2024");
        }
        finally
        {
            CultureInfo.CurrentCulture = original;
        }
    }

    [Fact]
    public void A_service_date_reaches_the_live_model_tagged_as_a_date()
    {
        var live = (JsonObject)Current().Render!.Data!["live"]!;

        live["service"]!["asAt"]!.ToJsonString().Should().Be("""{"$date":"2024-06-05"}""");
    }
}
