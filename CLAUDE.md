# Wayfinder: Project Guide for Claude Code

## What this is

Wayfinder is a service blueprint / service-design engine: framework-agnostic domain
model, a total-expression calculation engine, a state-machine process engine (queues, gateways,
instance persistence), and a compiled visual editor web component. No Umbraco, no ASP.NET Core
MVC, no hosting assumptions. A host layers its own tenancy, auth, and rendering on top.

The domain model *is* the [Nielsen Norman Group service blueprint](https://www.nngroup.com/articles/service-blueprints-definition/)
(Sarah Gibbons, 2017) made executable: customer actions, frontstage, backstage and support
processes, separated by the lines of interaction, visibility and internal interaction. NN/g's
horizontal lanes are Wayfinder's `queues` (the editor draws them as vertical columns).
A `stage` is a step in the journey and belongs to a queue, which is what puts it in a lane.
A `gateway` is the route from one stage to the next, any lane to any lane, and it also carries
that route's declarative rules: split or join, waiting information, conditions. "Support
Systems" is NN/g's support-processes lane. Use that vocabulary in code, API and docs, and cite
NN/g and GDS/GOV.UK (never other workflow products) when explaining why the model looks the way
it does.

Extracted from [Umbraco Prism](https://github.com/jonnymuir/Umbraco.Prism), which is now a
consumer. [`Wayfinder.Umbraco`](https://github.com/jonnymuir/Wayfinder.Umbraco) is the
Umbraco-hosted implementation. All three repos publish to nuget.org only, with no GitHub
Packages feed.

Solo developer project, but every change reaches `main` through a pull request. `main` is
protected (required status checks, no admin bypass) and stays green at all times. No direct
pushes.

## Projects

| Project | Ships as | Purpose |
|---|---|---|
| `Wayfinder.Calculations` | `Wayfinder.Calculations` | The calculation language on its own (parser, evaluator, functions, code tables, function packs). Zero framework dependency. |
| `Wayfinder` | `Wayfinder` | Domain model (`ServiceBlueprint`, envelopes), the sanitizer interface, and the service-blueprint glue to the calculation language (`CalculationScopeBuilder`, value kinds). Zero framework dependency. |
| `Wayfinder.Engine` | `Wayfinder.Engine` | The authoritative in-process `IProcessManager`: queue routing, gateway evaluation, instance persistence, support-systems, bulk data. |
| `Wayfinder.Engine.Api` | `Wayfinder.Engine.Api` | `MapServiceBlueprintAuthoringApi()`: REST authoring surface over `ServiceBlueprintAuthoringService`. |
| `Wayfinder.Engine.Mcp` | `Wayfinder.Engine.Mcp` | `MapServiceBlueprintAuthoringMcp()`: the same authoring operations as MCP-over-HTTP. Uses `ModelContextProtocol.AspNetCore`. |
| `Wayfinder.Engine.Http` / `.Journey` / `.Worklist` | `Wayfinder.Engine.Http` / `.Journey` / `.Worklist` (each packed and published individually) | HTTP glue (`StageFileUploads`), single-actor journey surface, caseworker worklist surface. |
| `Wayfinder.Rendering.GovUk` | `Wayfinder.Rendering.GovUk` | Real GOV.UK Design System rendering (vendored `govuk-frontend`), the component/field catalog, calc-driven live components. |
| `Wayfinder.Editor` / `Wayfinder.Editor.Http` | `Wayfinder.Editor` | The compiled service-blueprint editor web component + its host-side REST glue. TS source in `Wayfinder.Editor.Client`. |
| `Wayfinder.ReferenceApp` + `Wayfinder.AppHost` | *(never ships)* | Self-contained Aspire host wiring every package, the reference for how little a real host needs. |
| `Wayfinder.Tests` | *(never ships)* | xUnit suite for the engine + domain + rendering. |
| `Wayfinder.ReferenceApp.Tests` | *(never ships)* | Playwright specs against the reference app (`playwright.config.ts`, `.live.config.ts`, `.demo.config.ts`). |

## Build and test

```bash
# The editor bundles pack as static web assets, so they must exist on disk before dotnet build/pack
cd Wayfinder.Editor.Client && npm ci && npm run build && cd ..

dotnet build Wayfinder.slnx -c Release
dotnet test  Wayfinder.slnx -c Release --no-build
dotnet pack  Wayfinder.slnx -c Release --no-build -o ./artifacts

# TypeScript conformance + editor tests (in Wayfinder.Editor.Client)
node Wayfinder.Rendering.GovUk/test/wayfinder-calculations.conformance.mjs   # JS calc runtime against the shared golden fixtures (the C# side is CalculationGoldenTests)
npm run test:component-schema
npx playwright test --reporter=line               # editor Playwright specs

# Performance tripwire (k6) against a running reference app on :8080; nightly in perf.yml
k6 run -e BASE_URL=http://127.0.0.1:8080 tests/perf/smoke.js

# Reference app (Aspire)
dotnet run --project Wayfinder.AppHost
```

There is **no `.sln`**. Everything is `Wayfinder.slnx`.

The build treats every warning as an error (`TreatWarningsAsErrors`, .NET analyzers at `latest-recommended`), so a
new analyzer finding fails the build rather than accumulating. Fix the finding; suppress only with a written
justification (`SuppressMessage(..., Justification = ...)` or a commented, narrowly scoped `.editorconfig` entry).
NuGet versions live once in `Directory.Packages.props` (central package management); projects reference packages by
name only. `.editorconfig` holds formatting. `global.json` pins the SDK major (11, `latestFeature`: every 11.x update is taken,
12 is a deliberate edit), because analyzer rules change between SDK releases and an unpinned SDK turns a green build
red on its own. The packages target `net10.0`, so CI installs the .NET 10 runtime next to the `global.json` SDK, and
`dast.yml` lists both: bump them together.

CI (`.github/workflows/ci.yml`) also runs the reference app's own Playwright journeys (`reference-app-e2e`;
the `-live` specs need Aspire and stay local-only). It runs the editor client build → `dotnet` restore/build/test/pack →
the TS conformance scripts → storybook a11y/interaction → editor Playwright. `Wayfinder.ReferenceApp.Tests`
Playwright specs run via their own configs.

Editor client code is linted and formatted by Biome (`npm run lint` / `npm run format` in `Wayfinder.Editor.Client`); CI
fails on either. Prettier and ESLint are not used (typescript-eslint does not support TypeScript 7).

The editor's TypeScript model (`Wayfinder.Editor.Client/src/service-blueprint-editor/generated/wayfinder-model.ts`)
is **generated from the C# model**: change a C# model type, then run
`dotnet run --project Wayfinder.TypeGen -- write Wayfinder.Editor.Client/src/service-blueprint-editor/generated/wayfinder-model.ts`
and commit the result. CI fails on a stale file. Never hand-edit it, and never hand-mirror a C# type in the editor.

## Keep things small

Small, single-purpose pieces are a rule, not a preference. `node scripts/check-policies.mjs` (CI) enforces it:

- **File budgets:** C# 400 lines, TypeScript/JavaScript 500. **C# method budget:** 60 lines. Complexity budgets: C#
  cyclomatic complexity 15 and class coupling 40/60 (`CodeMetricsConfig.txt`, analyzers CA1502/CA1506); TypeScript
  functions 80 lines and cognitive complexity 15 (Biome).
- **Ratchet, not amnesty.** Code already over a budget is listed in `.policy/size-baseline.json`, the baseline block at
  the end of `.editorconfig`, and the last override in `Wayfinder.Editor.Client/biome.jsonc`. Those lists may only
  shrink: growing a listed file fails CI, and so does a stale entry. When you split something, run
  `node scripts/check-policies.mjs --update` and delete its sections from the other two lists.
- **One concern per class.** If a class needs more than about seven collaborators, or its name needs "And",
  "Manager" or "Helper", split it. A constructor that only wires collaborators (like `ProcessManagerEngine`) is fine.
- **One source of truth.** Never hand-mirror a C# type in TypeScript (it is generated), and never use
  `as unknown as` to get past a mismatch: fix the type. Existing casts are baselined and may only decrease.
- **New code starts within budget.** Do not add to a baselined file; add a new one.

## Releasing

Five packages release **in lockstep**: `Wayfinder.Calculations`, `Wayfinder`, `Wayfinder.Engine`,
`Wayfinder.Engine.Api`, `Wayfinder.Engine.Mcp`. `Wayfinder.Rendering.GovUk`, `Wayfinder.Editor`, `Wayfinder.Editor.Http`
and `Wayfinder.Engine.Http`/`.Journey`/`.Worklist` version independently. Run `/release` (from the
engineering-standards plugin):

- **Version files:** `<Version>` in the five lockstep csproj files, bumped together. An
  independent package's own csproj when it changed.
- **Pre-release checks:** `dotnet test Wayfinder.slnx -c Release`, `node scripts/check-policies.mjs`,
  `node scripts/check-doc-links.mjs`.
- **The `v{version}` tag** triggers `package-release.yml`, which verifies the four csproj
  `<Version>` match the tag, packs, and pushes to nuget.org via Trusted Publishing. NuGet indexing
  lags a few minutes; verify against a local feed if a downstream needs the new version immediately.

Downstream chain: a `Wayfinder` release, then bump `Wayfinder.Umbraco`'s package refs and release
it, then bump `Umbraco.Prism`'s. See `Wayfinder.Umbraco/CLAUDE.md`.

## Key conventions

Engineering standards (security, simplicity, testing, change flow, docs, writing style) are in
[jonnymuir/engineering-standards](https://github.com/jonnymuir/engineering-standards/blob/main/STANDARDS.md).
Follow them. This section adds only what is specific to this repo.

### Testing

- **Real in-memory implementations, no mocking framework.** `Wayfinder.Tests` has no Moq
  dependency by design. Use `InMemoryServiceRequestStore`, `SingleDefinitionServiceBlueprintStore`,
  `PassthroughContentSanitizer`, `NullLogger`, and the `ServiceBlueprintSimulationRunner` for
  scripted journeys.
- **Business maths lives in the blueprint's `calculations` block**, verified by the shared
  `Wayfinder/calculation-fixtures/` golden fixtures, run by both `CalculationGoldenTests` (C#)
  and `node scripts/run-calculation-runtime-tests.mjs` (TS). Change either evaluator only
  alongside those fixtures. Never hand-write domain maths in a host service or component.
- **Coarsest fast test first:** a domain or engine test with real in-memory stores, a rendering
  test asserting the produced HTML, or a `ServiceBlueprintSimulationRunner` trace. Keep
  `Wayfinder.ReferenceApp.Tests` live Playwright runs few.
- For the editor's shadow DOM, target the open shadow root's semantic elements, not host internals.

### Security

- **Auth discovery follows** OAuth 2.0, OIDC, PKCE, RFC 8414, RFC 9207 and RFC 9728 exactly.
- **The framework-agnostic core takes no auth or tenant bypass.** Identity, tenancy and
  authorization enter only through a host-supplied seam (`ResolveServiceInputs`,
  `IServiceRequestStore`, a policy the host registers).
- **A `Wayfinder.Engine.Api` route or a `Wayfinder.Engine.Mcp` tool** ships with an explicit
  authorization requirement documented at the call site.
- **The calculation language stays total and side-effect-free**: no eval, no loops, no host
  callouts. That is a security property (untrusted blueprint input is evaluated), not only a
  design choice.
- **No secrets in golden fixtures** either. Test values that only look like secrets carry a
  `gitleaks:allow` comment.
- **HTML sinks:** `npm run test:no-unsafe-html-sinks` enforces the `html-sink-ok` rule, because
  CodeQL's JS data flow does not catch this class in this codebase.

### Documentation

- `docs/guides/README.md` indexes every guide; add a new guide there. Use the vocabulary in
  `docs/glossary.md`.
- `CHANGELOG.md` is written at release time from the Conventional Commit history (see Releasing),
  so write commit subjects a package user can understand.
- `node scripts/check-doc-links.mjs` (CI) fails on a broken relative link or heading anchor.
- READMEs that ship inside a NuGet package (the root one and each project's) use absolute
  `https://github.com/jonnymuir/Wayfinder/...` links and `raw.githubusercontent.com` images, because
  relative links don't resolve on nuget.org.
- Example blueprints a guide teaches from live in `docs/examples/`, where
  `DocumentedExampleBlueprintTests` validates every one. The README quickstart is executed by
  `ReadmeQuickstartTests`.
- Editor screenshots under `docs/skills/` are generated by tests (`npm run docs:screenshots`), never
  hand-edited. Regenerate them after a visible editor change.

### Code style

- No speculative abstractions. Solve the problem at hand.
- **A blueprint is YAML.** `ServiceBlueprintYaml` is the only blueprint (de)serializer, and every
  surface that stores or carries a whole blueprint (seed files, stores, REST, MCP, the editor's
  host routes, the Definition tab) uses YAML. The model has no `System.Text.Json` attributes; name
  a property differently with `[YamlMember(Alias = ...)]`. The editor writes keys in the generated
  `yamlShapes` order, so it reads like the server's YAML. JSON is for everything that is not a
  blueprint: catalogs, outcomes, runtime data and the browser's live model.
- **No back-compat shims (YAGNI).** There is one blueprint shape, the C# `ServiceBlueprint`'s.
  No aliases, fallback reads, compat getters, `legacy`/`metadata` containers or "also accept the
  old name" branches, in the model, the engine or the editor. Hosts reseed; if a shape changes,
  change it everywhere and migrate the fixtures. `npm run test:no-legacy-shapes` enforces this in
  CI, and the field-table drift test fails if the C# model and the editor disagree.
- Comments only where the *why* is non-obvious; match the density of the surrounding file.
- Framework-agnostic core: `Wayfinder` and `Wayfinder.Engine` take no dependency on ASP.NET Core
  MVC, Umbraco, or a specific host. Host concerns enter via an interface or a callback the host
  supplies (`ResolveServiceInputs`, `IServiceRequestStore`, `IServiceRequestFileStorage`).
- **No duplication across packages**: one set of C# wrappers, one CSS/JS payload, one
  grammar/live-form runtime, one `govuk-frontend` vendoring. Use the real `govuk-frontend`
  toolkit (npm package / CSS / JS / markup), verified from the actual package source, never a
  lookalike.
- The calculation language is total and side-effect-free (no eval, no loops). Keep it that way.
