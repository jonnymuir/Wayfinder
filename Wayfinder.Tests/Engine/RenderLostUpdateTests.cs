using FluentAssertions;
using Microsoft.Extensions.Logging.Abstractions;
using Wayfinder.Engine.Abstractions;
using Wayfinder.Engine.Models;
using Wayfinder.Engine.Services;
using Wayfinder.Engine.Stores;
using Wayfinder.Models.ServiceDesign;
using Wayfinder.Services.Sanitization;

namespace Wayfinder.Tests.Engine;

/// <summary>
/// Rendering a request works out its calculations and keeps the result on the request. It used to save
/// the request unconditionally, so a render that started from an older copy (another request saved in
/// between) overwrote the newer one: its field values and state version rolled back. Found live by
/// Wayfinder.Exchange's Playwright journey, where corrections saving at the same time left the page
/// holding a state version the server had lost, and the next click was refused.
/// </summary>
public class RenderLostUpdateTests
{
    private const string BlueprintYaml = """
        definitionKey: lost-update
        displayName: Lost update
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
              - type: stat-group
                title: Counts
                items:
                  - label: Count
                    fieldKey: doubled
            routes: []
        calculations:
          fields:
            changed:
              source: service
              valueKind: number
              default: "0"
            doubled:
              expr: changed * 2
        """;

    private static readonly ActorProfile Caseworker = new()
    {
        VisibleQueues = ["caseworker"],
        StartableQueues = ["caseworker"],
        ActionableQueues = ["caseworker"],
        RestrictToInstanceOwner = false,
    };

    /// <summary>
    /// A store that lets another write land straight after the next conditional save succeeds, as a
    /// second request saving between the first request's save and its render would.
    /// </summary>
    private sealed class InterleavingStore : IServiceRequestStore
    {
        private readonly InMemoryServiceRequestStore _inner = new();
        private Action? _afterNextConditionalSave;

        public ServiceRequest Stored(string instanceId) => _inner.TryGet(instanceId, out var instance) ? instance : throw new KeyNotFoundException();

        public void AfterNextConditionalSave(Action write) => _afterNextConditionalSave = write;

        public bool TrySaveIfVersionMatches(ServiceRequest instance, int expectedStateVersion)
        {
            var saved = _inner.TrySaveIfVersionMatches(instance, expectedStateVersion);
            if (saved && _afterNextConditionalSave is { } write)
            {
                _afterNextConditionalSave = null;
                write();
            }

            return saved;
        }

        public bool TryGet(string instanceId, out ServiceRequest instance) => _inner.TryGet(instanceId, out instance);

        public void Save(ServiceRequest instance) => _inner.Save(instance);

        public bool Remove(string instanceId) => _inner.Remove(instanceId);

        public void Clear() => _inner.Clear();

        public IEnumerable<ServiceRequest> GetAll() => _inner.GetAll();
    }

    [Fact]
    public void A_render_from_an_older_copy_never_overwrites_the_newer_request()
    {
        var store = new InterleavingStore();
        var engine = new ProcessManagerEngine(
            NullLogger.Instance,
            new SingleDefinitionServiceBlueprintStore(ServiceBlueprintYaml.Deserialize(BlueprintYaml)),
            new PassthroughContentSanitizer(),
            instanceStore: store);
        var started = engine.GetCurrent("lost-update", "tenant", "user", Caseworker);
        var updates = (string value) => new Dictionary<string, object?> { ["changed"] = decimal.Parse(value, System.Globalization.CultureInfo.InvariantCulture) };
        ServiceRequestResponseEnvelope? second = null;

        // The first sync saves, then a second sync saves on top before the first renders its response.
        store.AfterNextConditionalSave(() => second = engine.SyncServiceFields(started.InstanceId, "tenant", "user", Caseworker, updates("7")));
        engine.SyncServiceFields(started.InstanceId, "tenant", "user", Caseworker, updates("3"));

        var stored = store.Stored(started.InstanceId);
        stored.StateVersion.Should().Be(second!.StateVersion, "the first request's render must not roll the request back");
        stored.FieldValues["changed"].Should().Be(7m);
    }
}
