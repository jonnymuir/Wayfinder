# Support systems

How Wayfinder models Nielsen Norman Group's third service-blueprint lane, the
external/downstream systems a backstage actor calls out to, and how a toolkit integrator
registers one. This is for whoever is *building* a Wayfinder host, not whoever is *authoring* a
service blueprint against one; if that's you, see
[Reference Service Blueprint Contract](./reference-service-blueprint-contract.md) instead.

This document is also exposed as an MCP resource (`service-blueprint-docs://support-systems`)
so an agent can fetch it directly without repo access.

---

## Where this sits in the service-blueprint model

NN/g's article (nngroup.com/articles/service-blueprints-definition) defines **support
processes** as "internal steps, and interactions that support the employees in delivering the
service", credit-card verification, pricing, quality testing are its own examples. Wayfinder's
reference app already models two of the five NN/g layers as queues: a citizen-facing
(frontstage) queue and a caseworker-facing (backstage) queue. A **support system** is the third:
an external, API-driven actor a caseworker's own stage calls out to, and potentially waits on,
before finishing their own decision.

The worked example in this repo (`Wayfinder.ReferenceApp/service-blueprints/juggling-licence.yaml`):
a caseworker reviewing a juggling-event licence application sends the applicant's uploaded risk
assessment to **SafetyNet Underwriting**, a fictional insurer, and waits for its approve/reject
decision before finishing their own review.

## The abstraction: capability-declared completion mode

A support system doesn't get bespoke engine code. It's a **descriptor**: what the system is
called and what it can do, plus a small client the host registers alongside it. Two things stay
deliberately generic rather than baked into any one integration:

- **Inputs** a capability needs are declared using `ComponentPropertyDescriptor`, the exact
  same recursive shape already shared with action parameters and component properties (see
  [Extending the component catalog](./extending-the-component-catalog.md)). An input tagged
  `Format: "field-ref"` gets the existing reference-aware field-ref editor machinery for free,
  no bespoke input-authoring UI. A capability can declare more than one input.
- **How the outcome comes back**: poll or webhook, is declared per capability, not assumed by
  the engine. The engine always offers *both* mechanisms as generic, always-on plumbing: a
  poll-check hook (invoked whenever a client re-polls a waiting stage, reusing the exact
  defer/poll envelope a join gateway already returns) and a generic webhook receiver (resolving
  an opaque invocation id back to the pending cursor). A capability's
  `SupportedCompletionModes` tells the engine which of those two it should actually use for that
  capability, the engine only calls the client's status-check method if `Poll` is declared, and
  only hands the client a callback URL if `Webhook` is declared. A capability can declare both,
  as SafetyNet Underwriting's does, to demonstrate both paths genuinely resolving the same call.

This means adding a new support system with a different completion strategy, synchronous-only,
webhook-only, poll-only, needs no engine change, only a new descriptor and a new client.

## `SupportSystemDescriptor` reference

| Field | Meaning |
|---|---|
| `Key` | Unique across the whole process, a duplicate throws at registration time. |
| `DisplayName` | Human-readable name, e.g. "SafetyNet Underwriting". |
| `Description` | Longer help text, editor tooltip / AI-agent-readable prose. |
| `Capabilities` | `IReadOnlyList<SupportSystemCapabilityDescriptor>`, see below. Must be registered with at least the capabilities a blueprint will reference. |

## `SupportSystemCapabilityDescriptor` reference

| Field | Meaning |
|---|---|
| `Key` | Unique within the support system, e.g. `"validate-risk-assessment"`. |
| `DisplayName` | Human-readable name for editor UI. |
| `Inputs` | `IReadOnlyList<ComponentPropertyDescriptor>`, what this capability needs, reusing the exact same property-descriptor shape as a component's own properties. |
| `Outputs` | `IReadOnlyList<ComponentPropertyDescriptor>`, blueprint field keys this capability's resolution writes directly into instance state once it resolves (e.g. a decision note). A `summary-list`/`stat-group` elsewhere in the blueprint may legitimately bind to one of these even though no stage ever captures it as an input, see [Validation](#validation) below. Unlike `Inputs`, there's no per-blueprint remapping: the `Key` declared here is exactly the field key a host's `ISupportSystemClient` is expected to write. |
| `SupportedCompletionModes` | `Poll` and/or `Webhook`, must declare at least one, or an invocation could never resolve. |
| `Outcomes` | The closed set of decisions this capability can resolve to, e.g. `approved`/`rejected`, must declare at least one. A blueprint's outgoing routes from the calling stage are validated against this vocabulary. |

### An input the blueprint writes itself

Most inputs are bound to a field, so each request sends its own value. Some are the same for
every request: which template a letter uses, which queue a case goes to, a mode. Declare such an
input with `Format: "fixed"` (`SupportSystemInputFormats.Fixed`) and the blueprint writes the
value in the mapping instead of a field key:

```yaml
type: support-system-call
timing: onEnter
params:
  supportSystemKey: heliograph
  capabilityKey: send-correspondence
  inputs:
    correspondence: decision-letter   # a fixed input: this text is the value
    email: applicantEmail             # a field-ref input: this names the field
```

The client receives `decision-letter` as written. The editor shows a fixed input as a text box,
validation does not look it up among the fields, and a required one must not be blank. An input
with no format is bound to a field, as before.

## Validation

Registering a descriptor gets a blueprint referencing it real, comprehensive validation for
free, `ServiceBlueprint.ValidateSupportSystemActions()` (surfaced through
`validate_service_blueprint`/`save_service_blueprint`, the same as
[component property validation](./extending-the-component-catalog.md#validation-comes-for-free)):

- `supportSystemKey`/`capabilityKey` are present and actually registered
  (`SUPPORT_SYSTEM_ACTION_MISSING_KEYS`/`_UNKNOWN_SUPPORT_SYSTEM`/`_UNKNOWN_CAPABILITY`).
- Every input the capability declares `Required` is bound in the action's own `params.inputs`
  (`SUPPORT_SYSTEM_ACTION_MISSING_REQUIRED_INPUT`), and every key in `params.inputs` actually
  names a declared input (`SUPPORT_SYSTEM_ACTION_UNKNOWN_INPUT`, catches a typo).
- Each bound input's blueprint field key is one a form captures or an action writes, such as
  another support system's output or a bulk dataset's id
  (`SUPPORT_SYSTEM_ACTION_INPUT_UNKNOWN_FIELD`).
- The carrying stage's own outgoing route triggers are all outcomes the capability can actually
  resolve to (`SUPPORT_SYSTEM_ACTION_ROUTE_TRIGGER_UNKNOWN_OUTCOME`), a route whose trigger isn't
  a declared outcome can never fire, since `ResolveSupportSystemOutcome` only ever delivers one.

- The optional failure settings below are in range and `onFailure.outcome` is one the capability
  declares (`SUPPORT_SYSTEM_ACTION_INVALID_FAILURE_POLICY`).

### When the call cannot be sent

If the support system is unreachable or answers with an error status, the engine does **not** let
the journey advance into a wait that nothing will ever end. By default the advance is abandoned:
nothing is saved, the visitor stays on the stage they submitted with what they typed, and sees a
`SUPPORT_SYSTEM_UNAVAILABLE` problem ("We could not send this to the service just now. Try again,
and if it keeps happening, contact us."). Pressing Continue again is the retry.

Both of these are opt-in, set in the action's `params`:

```yaml
params:
  supportSystemKey: …
  capabilityKey: …
  inputs: {}   # …
  retries: 2
  retryDelaySeconds: 2
  onFailure:
    outcome: unclear
    outputs:
      habitatNotes: No suggestion was available.
```

- `retries` (0–5, default 0) re-sends the call before giving up, waiting `retryDelaySeconds`
  (1–30, default 2) and doubling the wait each time. The request waits while it does, so keep
  it small, and only use it against a consumer that tolerates the same call twice.
- `onFailure` resolves the call as one of the capability's declared outcomes (with the literal
  `outputs` merged into the instance) instead of failing, so the journey carries on down that
  outcome's normal route. Use it where carrying on without the support system's answer is
  acceptable. The fallback resolves the next time the waiting join gateway is checked.

Separately, `ValidateDataDisplayBindings()` treats every field key declared in a referenced
capability's `Outputs` as a known, legitimate binding for a `summary-list`/`stat-group` anywhere
in the blueprint, the same as a captured input field or a `calculations.fields` entry, so
showing a support system's decision on a later stage doesn't trip `DATA_DISPLAY_UNKNOWN_FIELD`.

## Registering a support system

```csharp
SupportSystemRegistry.Register(new SupportSystemDescriptor
{
    Key = "safetynet-underwriting",
    DisplayName = "SafetyNet Underwriting",
    Capabilities =
    [
        new SupportSystemCapabilityDescriptor
        {
            Key = "validate-risk-assessment",
            DisplayName = "Validate a risk assessment",
            Inputs =
            [
                new() { Key = "file", Title = "Risk assessment file", ValueKind = ComponentPropertyValueKind.String, Format = "field-ref", Required = true },
            ],
            Outputs =
            [
                new() { Key = "insurerDecisionNotes", Title = "Insurer decision notes", ValueKind = ComponentPropertyValueKind.String },
            ],
            SupportedCompletionModes = [SupportSystemCompletionMode.Poll, SupportSystemCompletionMode.Webhook],
            Outcomes =
            [
                new() { Key = "approved", DisplayName = "Approved" },
                new() { Key = "rejected", DisplayName = "Rejected" },
            ],
        },
    ],
});
```

Call this **once, at host startup, before any blueprint referencing it is read, validated, or
run**, `SupportSystemRegistry` freezes the first time anything actually reads it (`.All`,
`.Find`, `.FindCapability`), and `Register` throws after that, loudly, the same registration
discipline `ComponentTypeRegistry` already enforces (see
[Extending the component catalog § Registration timing](./extending-the-component-catalog.md#registration-timing-the-registry-freezes)).

Registering the descriptor alone gets you validation and editor authoring support for
referencing the capability. Actually calling out to the real external system is a separate
`ISupportSystemClient` implementation the host also registers alongside it, see
`Wayfinder.Engine/Abstractions/ISupportSystemClient.cs`. `ProcessManagerEngine`'s constructor
takes an `IEnumerable<ISupportSystemClient>`, keyed internally by
`ISupportSystemClient.SupportSystemKey`.

**`Inputs`/`Outputs` keys must start lowercase.** Unlike a component's
own `ComponentPropertyDescriptor.Key` values (always a real CLR property name passed via
`nameof`, so the wire converter lowercasing the first letter is a deliberate, harmless
PascalCase→camelCase translation), a capability's `Inputs`/`Outputs` keys are arbitrary,
author-chosen identifiers with no backing CLR property, but they reuse the exact same
`ComponentPropertyDescriptor` type, so the exact same converter still runs. A PascalCase key here
(the natural instinct, since `nameof`-style PascalCase is the convention everywhere else in this
toolkit) silently becomes a different string over the wire: the editor's live-fetched catalog and
a blueprint's own `params.inputs`/`params.outputs` mapping keys stop agreeing, and every reference
fails validation. `SupportSystemRegistry.Register` rejects an uppercase-first key at registration
time with a message explaining this; lowercase the key's first letter and nothing else needs to
change.

## Registering one from configuration alone (no C#)

The common case, a support system reached by POSTing an invocation to a URL and getting the
outcome back on a callback, needs no bespoke `ISupportSystemClient` at all. It is a plain
outbound-webhook contract, and an [Umbraco Automate](https://docs.umbraco.com/umbraco-automate)
automation, Zapier, Make, n8n, Power Automate or a small service all satisfy it identically.
`AddConfiguredSupportSystems(IConfiguration)` (`Wayfinder.Engine`) reads a
`Wayfinder:SupportSystems` section and, per entry, registers both the `SupportSystemDescriptor`
and a keyed `WebhookSupportSystemClient`:

```jsonc
"Wayfinder": {
  "SupportSystems": [{
    "key": "njf-coaching-standards",
    "displayName": "NJF Coaching Standards",
    "endpoint": {
      "url": "https://your-host/automate/webhook/<automation-guid>",
      "auth": { "type": "hmac-sha256", "secretRef": "NJF_STANDARDS_SIGNING_KEY" },
      "callbackSecretRef": "NJF_STANDARDS_CALLBACK_SECRET"
    },
    "capabilities": [{
      "key": "check-coaching-standards",
      "displayName": "Check coaching standards",
      "completionModes": [ "Webhook" ],
      "inputs": [
        { "key": "applicantName", "title": "Applicant name", "valueKind": "String", "format": "field-ref", "required": true },
        { "key": "yearsCoaching", "title": "Years coaching", "valueKind": "Integer", "format": "field-ref" }
      ],
      "outputs": [ { "key": "coachingStandardsNote", "title": "Standards note", "valueKind": "String" } ],
      "outcomes": [
        { "key": "accredited",  "displayName": "Accredited"  },
        { "key": "provisional", "displayName": "Provisional" },
        { "key": "referred",    "displayName": "Referred"    }
      ]
    }]
  }]
}
```

- `endpoint.auth.type` is `hmac-sha256` (preferred, header `X-Webhook-Signature: sha256=<hex>`
  of HMAC-SHA256 over the raw body), `header` (a plain shared secret in `X-Webhook-Secret`), or
  `none` (trusted network only, logs a warning). Both header defaults match Umbraco Automate's
  built-in webhook authenticators exactly.
- Every `*SecretRef` is the **name of a configuration key** (env var or user-secret), never the
  secret itself (no secrets in committed config).
- The POSTed envelope is `{ invocationId, instanceId, supportSystemKey, capabilityKey, inputs{…} }`.
  It deliberately carries **no callback URL**. The consumer owns its own callback target as its
  own configuration. A caller-supplied callback URL would let anyone reaching the endpoint (say,
  with a leaked signing key) turn the host into an HTTP client aimed anywhere.
- **File inputs travel as a reference, never as bytes.** An input bound to a `file-upload` field
  is sent as the file reference object (`storageKey`, `originalFileName`, `contentType`,
  `sizeBytes`), the same shape a file-typed output comes back in. The envelope carries no file
  content and no download URL. `storageKey` is whatever the host's `IServiceRequestFileStorage`
  returned, so it is meaningful to a consumer that shares that storage (an automation on the same
  site, with a storage whose key is a media-library key) and opaque to any other. A consumer
  outside the host that needs the bytes requires a bespoke client that reads them via
  `IServiceRequestFileStorage` (see `SafetyNetUnderwritingClient` in `Wayfinder.ReferenceApp`).
- **Webhook completion only.** The outcome always arrives through the callback (see
  [Delivering the outcome](#delivering-the-outcome)). A capability declared with `Poll` in
  configuration never resolves, because the configured client has no status URL to ask. Use a
  bespoke `ISupportSystemClient` for a poll or poll-and-webhook capability.
- The endpoint must answer with a 2xx status. Automate answers `202`. An unreachable endpoint or
  a non-2xx answer means the invocation is never created and the stage never enters its wait.

### Where the endpoint URL comes from

Wayfinder does not discover the URL. `endpoint.url` is the address of the system being called, so
whoever owns that system decides it, and the configuration entry is written to match.

| Receiving system | Where the URL comes from |
|---|---|
| An Umbraco Automate automation on the same site | `https://<host>/automate/webhook/<automationId>`. The `automationId` is the ID of the automation whose trigger is `umbracoAutomate.webhook`. When the host creates that automation in code, it chooses the ID and writes the same value into the URL (the reference app's `AutomateCoachingStandardsSeeder` does exactly this, with a comment that the two must match). When the automation is built in the backoffice, copy the ID from it. |
| Zapier, Make, n8n, Power Automate | The "catch webhook" URL the tool generates for the flow. |
| Your own service | Whatever route you publish for it. It must accept a `POST` of the JSON envelope above and answer 2xx. |

Everything else in the entry is a contract this host defines, not something read from the
receiver:

- **`key`, `displayName`, `description`:** free choices. `key` is what blueprints reference.
- **Capability `key` and `inputs`:** the names the receiver reads from the POSTed
  `inputs` object. A blueprint action maps each input key to a blueprint field
  (`params.inputs`).
- **`outcomes`:** the closed set of answers the receiver may send back. Each outgoing route of
  the calling stage must use one of them as its trigger, and validation rejects a route that does
  not.
- **`auth`:** the receiver must be configured to verify the same credential the host sends. For
  `hmac-sha256` that is the same signing key on both sides, each resolved from its own
  configuration under the name given in `secretRef`.
- **`callbackSecretRef`:** the secret the receiver presents when it calls back into
  `/wayfinder/support-systems/callbacks/{invocationId}`. It is only needed for a receiver that
  calls back over HTTP. An Automate automation on the same host resolves the outcome in-process
  instead (the reference app's `ResolveSupportSystemOutcomeAction`).

The host and port in the URL are part of the configuration. A URL that names `localhost` and a
fixed port works on one machine only, so take the base address from configuration in any
environment that is not a single developer machine.

Call `AddConfiguredSupportSystems` at host startup (it registers descriptors synchronously, so
before the engine reads any blueprint); it is a no-op when the section is absent and idempotent.

## Mocking a support system

A prototype usually needs a business system before that system's API exists. Mark the entry
`mock: true`, leave out `endpoint`, and give every capability a `mock` answer. Nothing leaves the
host: each call answers from configuration, the journey carries on, and the answer's outputs are
written into the request like a real system's would be.

```jsonc
"Wayfinder": {
  "SupportSystems": [{
    "key": "business-system",
    "displayName": "Business system (mock)",
    "mock": true,
    "capabilities": [{
      "key": "get-member",
      "displayName": "Look up a member",
      "inputs":  [ { "key": "memberNumber", "valueKind": "String", "format": "field-ref", "required": true } ],
      "outputs": [
        { "key": "memberName", "valueKind": "String" },
        { "key": "serviceYears", "valueKind": "Integer" }
      ],
      "outcomes": [ { "key": "found" }, { "key": "not-found" } ],
      "mock": {
        "outcome": "found",
        "outputs": { "memberName": "Alex Morgan", "serviceYears": "12" },
        "cases": [
          { "when": { "memberNumber": "00000000" }, "outcome": "not-found" }
        ]
      }
    }]
  }]
}
```

- `mock.outcome` and `mock.outputs` are the default answer. Each entry in `cases` answers
  differently when every input named in its `when` has the given value (compared as text,
  ignoring case); the first matching case wins. Add a case for each route you want to be able to
  walk.
- Outputs are written as text in configuration and converted to the output's declared
  `valueKind`, so an `Integer` output reaches a calculation as a number.
- A mocked capability is listed with `Poll` completion, whatever `completionModes` says. It
  answers on the engine's first check of the waiting join, so the wait is momentary.
- Startup fails when an answer names an outcome, output or input the capability does not declare,
  or when a capability has no `mock` answer, so a mistake shows straight away rather than part way
  through a journey.

**Swapping in the real system** is a configuration change: remove `mock` and the `mock` answers,
add `endpoint`, and build the receiving side to the same inputs, outputs and outcomes. The
capability's declaration is the contract, so record beside it what each input and output means
and any assumptions the mock makes about the real system.

## Delivering the outcome

`ProcessManagerEngine.ResolveSupportSystemOutcome(invocationId, outcomeKey, resultPayload?)` is
the one method that actually advances a waiting automation-queue cursor once a capability's
outcome is known, the single code path both delivery mechanisms end up calling:

- **Poll**: entirely automatic. Every time a client re-polls a waiting join gateway (the normal
  `GetCurrent` a caseworker's own browser already does behind the scenes), the engine checks any
  still-pending invocation blocking that gateway whose capability declared `Poll` support, calls
  the client's `CheckStatusAsync`, and calls `ResolveSupportSystemOutcome` itself if it got an
  answer. Nothing for a host to wire up.
- **Webhook**: a host's own job, the same way `GetCurrent`/`Advance` themselves are, this
  toolkit's authoring surface (`Wayfinder.Engine.Api`) is deliberately scoped to blueprint
  *authoring* only, not runtime request handling, so it doesn't ship a webhook route itself.
  `Wayfinder.Engine.Http` provides the route as a helper, mapped against your
  `ProcessManagerEngine` instance:

  ```csharp
  // sharedSecret is REQUIRED outside the Development environment: mapping the route without one
  // throws, so a deployed host cannot silently expose an unauthenticated callback. The route
  // checks X-Webhook-Secret in fixed time; pass the resolved value of the entry's
  // endpoint.callbackSecretRef. In Development only, omitting it falls back to accepting loopback
  // callers (it logs a warning). Never rely on that behind a same-host reverse proxy, where every
  // request arrives from loopback.
  //
  // Pass an accessor, not an instance, when the engine's own construction reads a database (an
  // Umbraco host loads blueprint definitions in its constructor) — resolving it eagerly in
  // Program.cs runs before the host's schema migrations. A plain `engine` instance is fine for a
  // host that builds the engine after its store is ready.
  app.MapWebhookSupportSystemCallbacks(
      () => app.Services.GetRequiredService<ProcessManagerEngine>(),
      sharedSecret: builder.Configuration["NJF_STANDARDS_CALLBACK_SECRET"]);
  ```

  It maps `POST /wayfinder/support-systems/callbacks/{invocationId}` binding
  `{ outcomeKey, resultPayload? }`, and returns 200 on resolution, 200 `no-op` for an unknown or
  already-resolved invocation (so a retrying caller does not storm the route), 400 for an
  undeclared outcome key, 401 for a missing or invalid secret. To hand-roll it instead, call
  `engine.ResolveSupportSystemOutcome(invocationId, outcomeKey, resultPayload)` directly.

  `invocationId` is an unguessable per-invocation token generated when the capability's onEnter
  action ran (`SupportSystemInvocationContext.InvocationId`, handed to the client's `InvokeAsync`).
  It is defence-in-depth on top of the shared secret, not the gate. It can appear in logs and in
  the consumer's run history.

A capability declaring both modes (SafetyNet Underwriting's does) may have both resolve the same
invocation, `ResolveSupportSystemOutcome` marks an invocation resolved before advancing anything,
so a second delivery for an already-resolved invocation is a safe no-op, not a double-advance.

## Using it in a blueprint

An action of type `support-system-call` on a stage or route is how a blueprint calls out to a
registered capability:

```yaml
type: support-system-call
timing: onEnter
params:
  supportSystemKey: safetynet-underwriting
  capabilityKey: validate-risk-assessment
  inputs:
    file: riskAssessment
```

The stage carrying this action then sits waiting, using the same `waitingContent`/
`waitingPollIntervalMs`/`requiredIncomingQueues` fields a join gateway already uses for the
citizen's "waiting behind the line of visibility" screen, until the capability resolves to one
of its declared `Outcomes`, at which point the matching outgoing route (`approved`/`rejected`, in
the worked example) fires.

An editor or agent authoring this action should look the capability up first,
`GET /wayfinder/service-blueprint-authoring/support-systems` (REST) or `list_support_systems`
(MCP) list every registered support system exactly like `component-types`/`list_component_types`
do for the component catalog, to get the real `supportSystemKey`/`capabilityKey`, which inputs
are required, and which outcome keys the calling stage's outgoing routes must match. The visual
editor's own stage action editor drives this same lookup live, see
[docs/skills/canvas-editor/SKILL.md](../skills/canvas-editor/SKILL.md).

## Making a support-system call *mandatory*

A caseworker who can simply choose not to consult the insurer isn't much of a control. The
juggling-licence blueprint makes it compulsory, and does so declaratively, the review stage's own
routes decide which single action is even *offered*, using
[route visibility](./calculation-language.md#route-visibility-showwhen-on-a-route)
(`ServiceBlueprintRouteDefinition.ShowWhen`):

```yaml
- id: under-review--send-to-insurer--to-insurer-check
  target: to-insurer-check
  trigger: send-to-insurer
  label: Send risk assessment to insurer
  showWhen: riskAssessment <> ''
- id: under-review--continue--to-caseworker-decision
  target: to-caseworker-decision
  trigger: continue
  label: Continue to decision
  showWhen: riskAssessment = ''
```

A caseworker reviewing an application with a risk assessment attached sees exactly one button,
"Send risk assessment to insurer", "Continue to decision" isn't rendered, isn't in
`AvailableActions`, and submitting its trigger anyway is rejected the same as any other action
that was never declared. Reviewing and deciding stay **separate caseworker stages**
(`under-review` → `caseworker-decision`) so there's a real point in the journey where "have we
consulted the insurer?" gates what happens next, rather than three equal buttons on one screen.

Note what is *not* here: no host code, no bespoke C#. It's worth being precise about what this
mechanism *isn't*, too, it isn't conditional routing in the graph-theoretic sense. Wayfinder's
Split gateways still deliberately fan out to every route rather than choosing one; `ShowWhen` only
ever changes which routes a *human* is offered on a stage, evaluated the same way and with the
same fail-open bias as a component's own `showWhen`.

A scoped stage validation rule is the other way to require something before an action, see the
"Route `showWhen` vs. a scoped stage validation rule" callout in the
[calculation-language guide](./calculation-language.md#route-visibility-showwhen-on-a-route). Use
route `showWhen` when the exits are different courses of action, as here, and a validation rule
when one action needs extra data.

## The worked example

`Wayfinder.ReferenceApp/service-blueprints/juggling-licence.yaml`'s `under-review` stage (now
"Review application") offers exactly one of two routes, gated by `ShowWhen` as shown above:
`send-to-insurer`, targeting a `to-insurer-check` Split gateway that forks the caseworker's own
cursor (straight to `insurer-check-complete`, a Join) from a new `automation`-queue cursor
(`insurer-validation`, carrying the `support-system-call` action); or `continue`, when there's
nothing to send, straight to `caseworker-decision`. Once SafetyNet Underwriting resolves,
`insurer-check-complete` releases into `caseworker-decision`, a separate stage from `under-review`,
so the insurer's decision is already on screen by the time the caseworker makes the actual final
call, flowing into the pre-existing, unmodified `post-review` join every application already went
through.

Run `dotnet run --project Wayfinder.AppHost`, sign in as `caseworker@example.test` /
`applicant@example.test` (password `wayfinder-demo`), and the whole path is real: a citizen's
uploaded risk-assessment file genuinely travels server-to-server to SafetyNet Underwriting's own
running app, its staff queue at `/queue` (a separate `Wayfinder.AppHost` resource, a distinct
"Staff queue" dashboard link) shows the real submission, and approving it there resolves the
caseworker's own wait screen via a real webhook call back into
`POST /wayfinder/support-systems/callbacks/{invocationId}`.

This exact path is also a real, automated Playwright spec,
`Wayfinder.ReferenceApp.Tests/tests/support-systems-live.spec.ts`, run with
`npm run test:playwright:live` (not the default `npm run test:playwright`, which boots
`Wayfinder.ReferenceApp` directly and has no Aspire service discovery to resolve
`http://safetynet-underwriting` with). `tests/support/live-app-host.ts` boots the real
`Wayfinder.AppHost` stack and polls both resources' own HTTP endpoints until they're genuinely
answering before any test runs, precedent: Umbraco.Prism's own
`UmbracoPrism.Client/tests/support/live-app-host.ts`, proportionately leaner here (two plain
in-memory apps, nothing to seed). The spec drives three separate browser contexts, applicant,
caseworker, and SafetyNet Underwriting's own staff, through the real UI on both real apps, not
an API shortcut standing in for either.

## Behaviour worth knowing

**A backstage actor waiting on a support system stays on their own worklist.** A caseworker's
cursor parked at a join gateway has no actions, but the item stays in their queue:
`QueueWorkItem.IsWaiting` means "in your queue, nothing to do yet", and the reference app renders
it with a "Waiting" tag and a "View" link. This applies to any actor parked at any join gateway.

**Viewing an uploaded file is not a component.** The engine never sees file bytes or URLs, it
holds an opaque `ServiceRequestFileReference`, and `IServiceRequestFileStorage` leaves both
storage and routing to the host. The host fills in `FieldRenderPayload.FileUrl` on the way to the
renderer, and a `file-upload` field's read-only summary row renders its filename as a link (see
`WithFileDownloadUrls` in `Wayfinder.ReferenceApp/Program.cs`). A host with no download route
leaves it null and gets plain filename text. A support system that received a file serves its own
copy, as SafetyNet Underwriting does from its own `GET /submissions/{id}/file`.

## Related documentation

- [Reference Service Blueprint Contract](./reference-service-blueprint-contract.md), the full
  `ServiceBlueprint` YAML shape.
- [Extending the component catalog](./extending-the-component-catalog.md), the same
  descriptor-driven registration pattern this feature mirrors, including the full
  `ComponentPropertyDescriptor` reference and reference-aware `Format` tags.
- [The Wayfinder Reference App](./reference-app.md), the juggling-licence demo blueprint and
  SafetyNet Underwriting, the worked example this document refers to throughout.
