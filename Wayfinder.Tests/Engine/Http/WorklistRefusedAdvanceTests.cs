using System.Net;
using FluentAssertions;
using Microsoft.Extensions.DependencyInjection;
using Wayfinder.Engine.Abstractions;
using Wayfinder.Engine.Services;
using Wayfinder.Engine.Stores;
using Wayfinder.Engine.Worklist;
using Wayfinder.Models.ServiceDesign;
using Wayfinder.Rendering.GovUk;
using Wayfinder.Services.Sanitization;

namespace Wayfinder.Tests.Engine.Http;

/// <summary>
/// When the engine refuses an advance outright (a stale state version, an action no longer offered) it
/// returns problems with no page of its own. The worklist used to fall through to its redirect, so the
/// person's click was silently dropped; it now shows the item again with the problem.
/// </summary>
public class WorklistRefusedAdvanceTests
{
    private const string BlueprintYaml = """
        definitionKey: refused-advance
        displayName: Refused advance
        version: 1
        initialStage: start
        requestPolicy: multiple
        queues:
          - key: caseworker
            displayName: Caseworker
            actor: caseworker
            assignmentPolicy: assign-to-initiator
        stages:
          - stageKey: start
            displayName: Start
            queueKey: caseworker
            components:
              - type: text
                fieldKey: note
                label: Note
            routes:
              - { id: start--submit--done, target: done, trigger: submit }
          - stageKey: done
            displayName: Done
            queueKey: caseworker
            components:
              - type: panel
                heading: Done
        """;

    private static readonly ActorProfile Caseworker = new()
    {
        VisibleQueues = ["caseworker"],
        StartableQueues = ["caseworker"],
        ActionableQueues = ["caseworker"],
        RestrictToInstanceOwner = false,
    };

    [Fact]
    public async Task A_refused_advance_shows_the_item_again_with_the_problem_instead_of_silently_redirecting()
    {
        var engine = new ProcessManagerEngine(
            Microsoft.Extensions.Logging.Abstractions.NullLogger.Instance,
            new SingleDefinitionServiceBlueprintStore(ServiceBlueprintYaml.Deserialize(BlueprintYaml)),
            new PassthroughContentSanitizer());
        var (client, _) = AuthTestHost.Build(
            s =>
            {
                s.AddSingleton<IProcessManager>(engine);
                s.AddSingleton<IServiceRequestFileStorage, InMemoryServiceRequestFileStorage>();
                s.AddSingleton<GovUkComponentRenderer>();
                s.AddWorklist(o =>
                {
                    o.ResolveTenantId = _ => "tenant";
                    o.ResolveUserId = _ => "user";
                    o.ResolveAccessProfile = _ => Caseworker;
                    o.RenderPage = (_, body, _) => body;
                });
            },
            e => e.MapWorklist("/queue", allowAnonymous: true));
        var started = engine.GetCurrent("refused-advance", "tenant", "user", Caseworker);

        var response = await client.PostAsync(
            $"/queue/refused-advance/{started.InstanceId}/advance",
            new FormUrlEncodedContent(new Dictionary<string, string> { ["action"] = "submit", ["stateVersion"] = "999", ["field:note"] = "x" }));

        response.StatusCode.Should().Be(HttpStatusCode.OK, "a refused click must not be swallowed by a redirect");
        var html = await response.Content.ReadAsStringAsync();
        html.Should().Contain("govuk-error-summary").And.Contain("Start");
    }
}
