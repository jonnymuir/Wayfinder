using FluentAssertions;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Wayfinder.Engine.Abstractions;
using Wayfinder.Engine.Extensions;
using Wayfinder.Engine.Services;
using Wayfinder.Engine.Stores;
using Wayfinder.Models.ServiceDesign;
using Wayfinder.Services.Calculations;
using Wayfinder.Services.Sanitization;
using Wayfinder.Tests.Support;

namespace Wayfinder.Tests.Engine;

/// <summary>A host installs a function pack; its blueprints declare it and call it, and validation holds them to what the host has.</summary>
public class CalculationFunctionPackEngineTests
{
    private const string BlueprintYaml = """
        definitionKey: pack-test
        displayName: Pack Test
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
                title: Member
                items:
                  - label: Initials
                    fieldKey: initials
            routes: []
        gateways: []
        calculations:
          requires:
            - pack: test
              version: 1
          fields:
            memberName:
              source: service
              valueKind: string
            initials:
              expr: test.initials(memberName)
        """;

    private static ServiceBlueprint Blueprint(string yaml = BlueprintYaml) => ServiceBlueprintYaml.Deserialize(yaml);

    [Fact]
    public void The_engine_calls_a_pack_function_the_host_installed()
    {
        var engine = new ProcessManagerEngine(
            NullLogger.Instance,
            new SingleDefinitionServiceBlueprintStore(Blueprint()),
            new PassthroughContentSanitizer(),
            (_, _, _) => new Dictionary<string, object?> { ["memberName"] = "Ada Lovelace" },
            calculationFunctions: CalculationFunctionRegistry.Create([new TestFunctionPack()]));

        var tile = engine.GetCurrent("pack-test", "tenant", "user").Render!.Components.Single(c => c.Stats is not null).Stats!.Single();

        tile.Value.Should().Be("AL");
    }

    private static ServiceBlueprintAuthoringService AuthoringWith(params ICalculationFunctionPack[] packs)
    {
        var services = new ServiceCollection();
        services.AddSingleton<IServiceBlueprintSourceStore>(new UnusedSourceStore());
        services.AddServiceBlueprintAuthoring();
        if (packs.Length > 0)
        {
            services.AddCalculationFunctionPacks(packs);
        }

        return services.BuildServiceProvider().GetRequiredService<ServiceBlueprintAuthoringService>();
    }

    [Fact]
    public void A_blueprint_using_an_installed_pack_validates_with_a_warning_that_it_runs_only_on_the_server()
    {
        var outcome = AuthoringWith(new TestFunctionPack()).Validate(Blueprint());

        outcome.IsValid.Should().BeTrue(string.Join("; ", outcome.Diagnostics.Select(d => $"{d.Code}: {d.Message}")));
        outcome.Diagnostics.Should().ContainSingle(d => d.Code == "CALC_SERVER_ONLY_FUNCTION")
            .Which.Path.Should().Be("calculations.fields.initials.expr");
    }

    [Fact]
    public void A_blueprint_requiring_a_pack_the_host_does_not_have_is_invalid()
    {
        var outcome = AuthoringWith().Validate(Blueprint());

        outcome.IsValid.Should().BeFalse();
        outcome.Diagnostics.Should().Contain(d => d.Code == "CALC_PACK_UNAVAILABLE" && d.Path == "calculations.requires[0]");
    }

    [Fact]
    public void A_blueprint_requiring_another_version_of_an_installed_pack_is_invalid()
    {
        var outcome = AuthoringWith(new TestFunctionPack(version: 2)).Validate(Blueprint());

        outcome.Diagnostics.Should().Contain(d => d.Code == "CALC_PACK_UNAVAILABLE" && d.Message.Contains("this host has version 2"));
    }

    [Fact]
    public void A_pack_function_called_without_declaring_its_pack_is_an_error()
    {
        var outcome = AuthoringWith(new TestFunctionPack()).Validate(Blueprint(BlueprintYaml.Replace("""
              requires:
                - pack: test
                  version: 1

            """, "", StringComparison.Ordinal)));

        outcome.IsValid.Should().BeFalse();
        outcome.Diagnostics.Should().Contain(d => d.Message.Contains("'test' pack declared in calculations.requires"));
    }

    /// <summary>Validation never touches the store; these tests only validate.</summary>
    private sealed class UnusedSourceStore : IServiceBlueprintSourceStore
    {
        public Task<IReadOnlyList<ServiceBlueprintSourceSummary>> ListAsync(CancellationToken ct = default) => throw new NotSupportedException();

        public Task<ServiceBlueprint?> LoadAsync(string definitionKey, CancellationToken ct = default) => throw new NotSupportedException();

        public Task<ServiceBlueprintSaveResult> SaveAsync(ServiceBlueprint blueprint, int expectedVersion, CancellationToken ct = default) =>
            throw new NotSupportedException();

        public Task<bool> DeleteAsync(string definitionKey, CancellationToken ct = default) => throw new NotSupportedException();
    }
}
