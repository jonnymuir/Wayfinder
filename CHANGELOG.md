# Changelog

Notable changes to the Wayfinder packages. The five lockstep packages (`Wayfinder.Calculations`,
`Wayfinder`, `Wayfinder.Engine`, `Wayfinder.Engine.Api`, `Wayfinder.Engine.Mcp`) share the version in
each heading; a change to an independently versioned package names its own version. This project
follows [semantic versioning](https://semver.org/); before 1.0, a breaking change bumps the minor
version.

Releases up to and including v0.19.0 are listed on
[GitHub Releases](https://github.com/jonnymuir/Wayfinder/releases).

## [0.32.2] - 2026-12-29

### Fixed

- `Wayfinder.Engine.Mcp` depends on `ModelContextProtocol.AspNetCore` 2.4.0 again. 0.32.1 took 2.5.0,
  which brings in the .NET 11 `Microsoft.Extensions` packages, so a .NET 10 app that installed it and
  used `[LoggerMessage]` failed to build with CS0757. Use 0.32.2 in place of 0.32.1.

## [0.32.1] - 2026-12-29

Also releases `Wayfinder.Editor` 0.16.1.

### Security

- `YamlDotNet` is 18.1.2 (was 18.1.0). Earlier versions carry
  [GHSA-r5w3-c3gf-w53h](https://github.com/advisories/GHSA-r5w3-c3gf-w53h), a stack overflow that a
  crafted YAML document can trigger. A site that treats NuGet audit warnings as errors could not
  restore Wayfinder until this release.
- `System.Security.Cryptography.Xml` is 10.0.16 (was 10.0.14), for the December .NET advisories.

### Changed

- `Wayfinder.Engine.Mcp` depends on `ModelContextProtocol.AspNetCore` 2.5.0 (was 2.4.0), and
  `Wayfinder.Engine` on `CsvHelper` 34.1.0 (was 34.0.0) and the 10.0.16 `Microsoft.Extensions`
  packages.
- `Wayfinder.Editor`: the graph canvas is built on React Flow 13 (was 12).

## [0.32.0] - 2026-12-10

Releases `Wayfinder.Editor` 0.16.0 and `Wayfinder.Rendering.GovUk` 0.15.0 with it.

### Added

- `formatDate(date, format)`: a date as text in the formats `parseDate` reads, so each undoes the other.
- `replaceMatches(text, pattern, with)`: every match of a regular expression replaced with literal text,
  under the same limits as `matches`. A pattern that matches nothing at all is an error.

## [0.31.4] - 2026-12-10

Releases `Wayfinder.Editor` 0.15.1; the lockstep packages are unchanged.

### Added

- `Wayfinder.Editor`: `<wayfinder-definition-editor>` has `revealLine(line)`, which puts the cursor at the
  start of a line, scrolls it into the middle of the editor and focuses it, so a host can take a person to
  what they chose.

## [0.31.3] - 2026-12-09

Releases `Wayfinder.Editor` 0.15.0; the lockstep packages are unchanged.

### Added

- `Wayfinder.Editor`: `wayfinder-yaml-editor.js` registers `<wayfinder-definition-editor>` on its own, for
  a host whose people edit YAML files. The element is now public API, with a `label-text` attribute for
  its accessible name.

## [0.31.2] - 2026-12-07

Releases `Wayfinder.Editor` 0.14.1; the lockstep packages are unchanged.

### Added

- `Wayfinder.Editor`: `<wayfinder-calculation-expression-editor>` exposes its hint as `::part(hint)`, so
  a host showing many expressions can show it only on the one being edited.

## [0.31.1] - 2026-12-07

### Fixed

- An expression ending in an open call, such as `round(`, threw `ArgumentOutOfRangeException` instead
  of the parse error `Missing ')' for function 'round'`, so a host checking expressions as they are
  typed saw an unexpected exception.

## [0.31.0] - 2026-12-07

Also releases `Wayfinder.Editor` 0.14.0.

### Added

- `CalculationFunctionRegistry.Catalog()` describes every built-in function, not only pack functions:
  a name for each argument, how many it takes and what it does. Each built-in is declared once, beside
  the code that runs it, and tests hold it to the argument counts the catalog states. Pack functions
  may name their arguments too, with `ICalculationFunction.Parameters`.
- The calculation language guide ships inside `Wayfinder.Calculations` as
  `CalculationLanguageGuide.Markdown`, for hosts that give it to agents or people.
- `Wayfinder.Editor`: `wayfinder-expression-editor.js`, a bundle of its own registering
  `<wayfinder-calculation-expression-editor>`, now public API: highlighting, an exact error mark and
  completions for the whole language plus the host's own names, for a host outside the blueprint editor
  such as Wayfinder Exchange's mapping workbench.

### Changed

- `CalculationFunctionDescriptor` gains `Parameters`, and `MinArguments` is no longer nullable.
- The blueprint editor's function completions and their help come from the catalog, generated into its
  TypeScript model by `Wayfinder.TypeGen`, instead of a hand-written list.

## [0.30.0] - 2026-12-07

### Added

- `Wayfinder.Calculations`: the calculation language as a package of its own (parser, evaluator,
  text and date functions, code tables, function packs and their conformance kit), for tools that use
  it outside service design, such as Wayfinder Exchange. It releases in lockstep with `Wayfinder`.

### Changed

- `Wayfinder` now depends on `Wayfinder.Calculations` for the language. Namespaces and behaviour are
  unchanged, so code using it compiles as before; the service-blueprint glue (`CalculationScopeBuilder`,
  value kinds) stays in `Wayfinder`.

## [0.29.4] - 2026-12-06

### Fixed

- Two updates to the same request at nearly the same time, such as two bulk-data corrections, could
  roll the request back to the older one, losing the newer update and refusing the person's next
  action as out of date. Rendering a request no longer overwrites a newer copy of it.

## [0.29.3] - 2026-12-06

Also releases `Wayfinder.Engine.Worklist` 0.6.1.

### Fixed

- The worklist shows a refused action, such as one made from an out-of-date page, with the reason,
  instead of reloading the page as if nothing had been clicked.

## [0.29.2] - 2026-12-06

Also releases `Wayfinder.Rendering.GovUk` 0.14.1.

### Fixed

- In bulk data review, corrections to several rows saved at the same time could leave the page
  holding an older state version, so the next button click (such as resubmitting) was refused and
  the page reloaded without the action. The page now keeps the newest version and route buttons.

## [0.29.1] - 2026-12-06

### Fixed

- A `support-system-call` input can be bound to a field an action writes, such as another support
  system's output or the id of a bulk dataset a person corrected, not only to a field a form
  captures. Validation used to reject these with `SUPPORT_SYSTEM_ACTION_INPUT_UNKNOWN_FIELD`.

## [0.29.0] - 2026-12-06

Also releases `Wayfinder.Rendering.GovUk` 0.14.0 (the browser runtime gains the same functions) and
`Wayfinder.Editor` 0.13.0 (completions, code tables and pack previews).

### Added

- Text functions in the calculation language: `trim`, `upper`, `lower`, `len`, `left`, `right`,
  `mid`, `concat`, `replace`, `padLeft`, `startsWith`, `endsWith`, `contains`, `isBlank`,
  `coalesce`, `number` and `text`. They give the same result on every machine and in the browser.
  See [Text functions](docs/guides/calculation-language.md#text-functions).
- Dates in the calculation language. A date is its own kind of value that compares with `<`, `=`
  and the rest, with `date`, `parseDate`, `year`, `month`, `day`, `addDays`, `addMonths`,
  `addYears`, `daysBetween`, `wholeMonthsBetween` and `wholeYearsBetween`. `wholeYearsBetween`
  gives an age the way UK law counts it. A host passes the date a calculation is worked out on as a
  service field (`valueKind: date`); there is no `today()`. A date shows on a page as
  "5 December 2024", and crosses JSON as `{ "$date": "2024-12-05" }`. See
  [Date functions](docs/guides/calculation-language.md#date-functions).
- Code tables: a calculation table can hold `codes`, translating a code to text with
  `lookup(table, 'M')`. A code not in the table is an error, never a blank. See
  [Code tables](docs/guides/calculation-language.md#code-tables).
- Function packs. A host installs domain functions with `services.AddCalculationFunctionPacks(...)`
  (`ICalculationFunctionPack`), and a blueprint calls them by namespaced name, such as
  `uk.isNino(nino)`, after declaring the pack in `calculations.requires`. Validation reports a
  required pack the host doesn't have (`CALC_PACK_UNAVAILABLE`), and warns where a page can't
  preview a pack function (`CALC_SERVER_ONLY_FUNCTION`). `CalculationPackConformance` tests a pack,
  and the `service-blueprint-docs://calculation-functions` MCP resource lists every function on the
  host. See [Function packs](docs/guides/calculation-language.md#function-packs).

### Changed

- Error messages show numbers and dates the same way on every machine.

### Fixed

- `clamp(value, lo, hi)` with `lo` above `hi` gave `hi` on the server but `lo` in the browser. Both
  now give `hi`.
- A whole-number argument too large for the language, such as a series `from` of 100000000000,
  failed with an `OverflowException` instead of a calculation error.

## [0.28.0] - 2026-11-17

### Added

- A support-system call can give an input as a fixed value. A capability input declared with
  `Format: "fixed"` (`SupportSystemInputFormats.Fixed`) takes the text the blueprint writes in its
  mapping, the same for every request, such as which template or which queue; nothing is looked
  up in the request. Inputs with no format are bound to fields exactly as before. See
  [Support systems](docs/guides/support-systems.md#an-input-the-blueprint-writes-itself).

### Changed

- A required support-system input given a blank value is reported as
  `SUPPORT_SYSTEM_ACTION_MISSING_REQUIRED_INPUT` when the blueprint is validated, instead of as an
  unknown field.

## [0.27.1] - 2026-11-15

### Changed

- `Wayfinder.Engine` uses CsvHelper 34. A bulk dataset upload is read, and a corrected file is
  written, exactly as before: comma separated, header names matched exactly, values kept as
  written. A host that also uses CsvHelper directly now gets CsvHelper 34, which has a new API, so
  its own CSV code needs updating.
- `Wayfinder.Engine.Mcp` uses ModelContextProtocol.AspNetCore 2.4.0.

## [0.27.0] - 2026-10-31

### Added

- A support system can be a mock: mark its `Wayfinder:SupportSystems` entry `mock: true` and give
  each capability a `mock` answer (a default outcome and outputs, plus `cases` that answer
  differently for particular input values). Nothing leaves the host, the journey carries on at
  once, and swapping in the real system is a configuration change. Startup fails when an answer
  names an outcome, output or input the capability does not declare.
- A new guide, [Building a service with Wayfinder](docs/guides/building-with-wayfinder.md): which
  parts of a site belong in a blueprint and which in host content, styling or code, the signs a
  build has gone the wrong way, a checklist for rebuilding an existing design, and how
  business-system data reaches a journey. It is also the MCP resource
  `service-blueprint-docs://building-with-wayfinder`.
- The authoring MCP endpoint tells every connecting agent how to work with it (build services as
  blueprints, read the building guide first, validate and simulate before saving, mock what is not
  ready, report gaps), and offers three prompts: `design-a-service`, `convert-an-existing-design`
  and `work-through-design-notes`.

### Changed

- Instructions passed to `AddServiceBlueprintAuthoringMcp(instructions)` are added after the
  default instructions, under "About this host", instead of being the only instructions.
- The `authoring-guide` MCP resource describes the blueprint contract as YAML.

## [0.26.0] - 2026-10-31

Also releases `Wayfinder.Editor` 0.12.0, `Wayfinder.Editor.Http` 0.4.0, `Wayfinder.Engine.Http`
0.6.0, `Wayfinder.Engine.Journey` 0.4.0, `Wayfinder.Engine.Worklist` 0.6.0 and
`Wayfinder.Rendering.GovUk` 0.13.0, all built against the changed model.

### Added

- A Join gateway says when the answer it waits for usually comes back, with `waitingPace`:
  `WhileTheyWait` (seconds or minutes) or `Later` (hours or days). The waiting page then tells the
  person what to expect in plain words: "Still working on it" and how long it usually takes, then
  that it is taking longer than usual, for an answer that comes back while they wait; that they can
  leave and come back, with no time claim, for one that comes back later. It moves between those
  messages on its own as time passes, says when it cannot reach the service, and announces each
  change once to screen readers. The editor asks the question in the same words.
- An optional `waitingIcon` on a Join gateway (`Hourglass`, `Search`, `Document`, `Butterfly`,
  `Hedgehog`) shows a small line drawing beside "Still working on it". None by default.
- `wayfinder-waiting.js` in `Wayfinder.Rendering.GovUk` keeps the waiting page's message current.
  A host that renders the waiting component itself should load it alongside `wayfinder-poll.js`.

### Changed

- A Join gateway with no `waitingPace` shows a neutral waiting page with no time claim, where it
  used to say a default "usually takes about 30 seconds". Validation warns
  (`GATEWAY_WAITING_PACE_UNSET`) so authors choose a pace. `waitingExpectedSeconds` now only
  applies to `WhileTheyWait`.
- `wayfinder-poll.js` no longer announces "Checking for updates" to screen readers on every check,
  and prefers a host's `data-wayfinder-poll-url` element when a page also carries a waiting
  component's own interval.

## [0.25.0] - 2026-10-24

Also releases `Wayfinder.Editor` 0.11.0, `Wayfinder.Editor.Http` 0.3.0, `Wayfinder.Engine.Http`
0.5.0, `Wayfinder.Engine.Journey` 0.3.0, `Wayfinder.Engine.Worklist` 0.5.0 and
`Wayfinder.Rendering.GovUk` 0.12.0, all built against the changed model.

### Changed (breaking)

- A service blueprint is written in YAML everywhere it is stored or travels: seed files
  (`service-blueprints/*.yaml`), the filesystem stores, the REST authoring API and the editor's
  host routes (a whole blueprint is an `application/yaml` body, both ways), the MCP tools
  (`validate_service_blueprint`, `save_service_blueprint` and `simulate_service_blueprint` take
  `blueprintYaml`; `read_service_blueprint` returns YAML), and the editor's Definition tab.
  Catalogs, diagnostics and outcomes are still JSON. To upgrade, convert each JSON blueprint to
  YAML (JSON is valid YAML, so `ServiceBlueprintYaml.Deserialize` reads one, and
  `ServiceBlueprintYaml.Serialize` writes the YAML) and reseed.
- `ServiceBlueprintYaml` replaces `ServiceBlueprintJson` as the one blueprint serializer, and the
  model carries no `System.Text.Json` attributes. Reading is strict: an unknown key or component
  type is an error naming its line and column, not silently dropped. Anchors and aliases are
  refused.
- `AddServiceBlueprintAuthoringApi()` is removed; the REST API needs no registration of its own.
- The simulate route takes the blueprint as a YAML string in its JSON body.
- `ActionDefinition.Parameters` (`params`) is a plain `IReadOnlyDictionary<string, object?>`, read
  with `GetString`, `GetInt`, `GetBool`, `GetMap` and `GetList`.
- `ServiceBlueprintStageValidationRule` has init properties instead of a positional constructor.
- `Wayfinder.Editor`: the Definition tab edits YAML; "Copy stage JSON" is "Copy stage YAML"; the
  graph's declarative attribute is `service-blueprint-yaml`; `parseServiceBlueprintYaml` is exported
  for hosts reading a blueprint from their own routes.

## [0.24.2] - 2026-10-24

Releases `Wayfinder.Editor` 0.10.2. The four lockstep packages have no changes.

### Changed

- `Wayfinder.Editor`: the notes under the Properties panel fold away. They start closed, the heading
  says how many notes are open on what is selected, and once opened they stay open as the selection
  changes.

## [0.24.1] - 2026-10-24

Releases `Wayfinder.Editor` 0.10.1. The four lockstep packages have no changes.

### Fixed

- `Wayfinder.Editor`: the way to add a note to the selected stage, gateway or route is pinned under
  the Properties panel, which scrolls on its own. It was below the panel's visible area and could
  not be reached.

## [0.24.0] - 2026-10-22

Also releases `Wayfinder.Editor` 0.10.0 (design notes, and following changes saved elsewhere).

### Added

- Design notes: feedback pinned to a stage, gateway, route, field or the whole blueprint, kept
  beside the blueprint rather than in it. `Wayfinder.Engine` adds the `DesignNote` model, the
  `IDesignNoteStore` contract with `InMemoryDesignNoteStore` as the default, and `DesignNoteService`,
  registered by `AddServiceBlueprintAuthoring()`. A host keeps notes across restarts by registering
  its own `IDesignNoteStore`.
- `Wayfinder.Engine.Mcp`: `list_design_notes`, `add_design_note`, `resolve_design_note` and
  `reply_to_design_note`, so an AI design partner can work through the designer's notes and pin its
  own questions. The authoring guide resource teaches the cycle.
- `Wayfinder.Engine.Api`: design-note routes under `/blueprints/{definitionKey}/notes`, inside the
  authoring API's authorization requirement, with notes attributed to the signed-in user.
- `Wayfinder.Editor`: a Notes tab listing every note, with reply, resolve, reopen and delete; an
  **Add a note** form under the Properties panel for the selected stage, gateway or route; and a
  marker with the open-note count on each stage and gateway. Notes refresh every 5 seconds. A
  `ServiceBlueprintSource` offers notes through an optional `designNotes` (`DesignNoteSource`);
  `HttpDesignNoteSource` talks to the routes above and `InMemoryDesignNoteSource` keeps them in the
  page. `<wayfinder-service-blueprint-graph>` takes a `noteCounts` property.

### Changed

- `Wayfinder.Editor`: when someone else saves the open blueprint, such as an AI design partner over
  MCP, and the author has nothing unsaved, the editor moves to the new version in place instead of
  going read-only. It keeps the zoom, position and selection, marks new and changed stages and
  gateways on the canvas, draws changed routes in green, and shows a notice summarising what changed
  since the author last dismissed it. It checks every 3 seconds for ten minutes after an outside
  save, then every 15 again. With unsaved work, including Definition text not yet applied, the
  editor goes read-only as before.
- `ServiceBlueprintAuthoringService.DeleteAsync` also deletes the blueprint's design notes.
- `InMemoryServiceBlueprintSource` versions blueprints as a real store does: a save must be made at
  the stored version, or it fails with a conflict, and moves the version on by one. It also
  implements `checkVersion`.

## [0.23.0] - 2026-10-19

Also releases `Wayfinder.Rendering.GovUk` 0.11.0 (wait screens name who they wait for; conversation
times keep their offset).

### Changed

- An advance that is saved but takes the request out of everything the actor can see now answers
  `responseState` `moved_on`, with no problems, instead of an `ACCESS_DENIED` error. A team's reply
  that hands a conversation back to the person who wrote in is a success; reporting it as access
  denied made hosts treat a saved reply as a failed one. **Upgrade:** a host that treated
  `ACCESS_DENIED` after its own advance as "done" checks for `moved_on` instead. A refused advance
  (someone else's request, say) is still an `ACCESS_DENIED` error.
- A join's wait screen no longer appends "Waiting for: " and the internal keys of the queues it is
  waiting on to the authored `waitingContent`. The `waiting` component carries them separately, by
  display name, in `WaitingFor`, and `Wayfinder.Rendering.GovUk` shows them on their own line.
- `Wayfinder.Rendering.GovUk` shows a conversation message's time in the offset it carries, without
  converting it to UTC or adding "UTC", so a host shows times in its visitors' time zone by
  converting them before rendering.

## [0.22.0] - 2026-10-18

Also releases `Wayfinder.Rendering.GovUk` 0.10.0 (the conversation rendering) and `Wayfinder.Editor`
0.9.0 (the conversation component in the editor).

### Added

- A `conversation` component for a running conversation between the person a request belongs to and
  the team handling it. Each submitted message is added to the end of the thread with which queue
  wrote it and when, instead of replacing the last one, so a "reply, ask for more, reply again" loop
  keeps its whole history. Each side sees its own messages as "You". Messages are capped at
  `maxLength` (5,000 characters by default).

### Fixed

- A plain stage-to-stage hop into a different queue now clears the pickup, as a gateway crossing
  already did. Before, the work stayed assigned to whoever had picked it up in the queue it left, so
  nobody in the new queue could see it: a request a team sent back to the citizen without a gateway
  vanished from the citizen's view, and work handed to another team never reached its worklist. If
  your blueprint relied on the same person acting again in the new queue, they now pick it up there.

### Changed

- `ClaimInstances` claims every anonymous request of a blueprint that lets a person have several
  (`requestPolicy` `"multiple"` or `"prompt"`), even if the member already has some. Only a
  one-per-person (`"single"`) blueprint still leaves the anonymous request behind.

## [0.21.0] - 2026-10-18

### Added

- `ServiceRequest.HandedOverAt` records when a request first reached a queue other than its starting
  stage's, such as a submitted contact message landing in a team's worklist. It is set once and
  never cleared. A store that expires anonymous requests with the visitor's session must keep
  handed-over ones, or a submission is lost before anyone picks it up. Wayfinder.Umbraco's store
  uses it.

## [0.20.0] - 2026-10-16

### Changed

- A `source: "service"` calculation field the host doesn't supply is now read from the request's
  stored values, where the engine's own actions (such as a bulk-dataset ingest's counts) write
  theirs. A host's `serviceInputsResolver` or `ResolveServiceInputs` override only needs to supply
  what it looks up, and a pass-through resolver that copied stored values can be deleted. A value
  the host supplies still wins.

## [0.19.1] - 2026-10-16

### Bug fixes

- `AddProcessManager` now registers the logger `ProcessManagerEngine` needs, so a host that calls
  only `AddProcessManager` (and registers a sanitizer) no longer fails with "Unable to resolve
  service for type ILogger".

### Documentation

- The README quickstart runs as written, and a test keeps it that way.
- A guides index, a glossary, and validated example blueprints in `docs/examples/`.
