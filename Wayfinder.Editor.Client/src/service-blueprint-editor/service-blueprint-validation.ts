import type {
  ActionCatalogEntry,
  ActionDefinition,
  StageDefinition,
  StageKind,
  ServiceBlueprint,
  ComponentDescriptor,
  RouteView,
  SupportSystemCallActionParams,
  SupportSystemDescriptor,
} from './types.js';
import { serviceBlueprintGateways, serviceBlueprintStages } from './types.js';
import { findCatalogEntry, validateAction } from './action-editing.js';
import { flattenRoutes, outgoingRouteViews, inboundRouteViews } from './route-model.js';
import { collectStageInputFields } from './component-property-references.js';
import { inScopeInputFieldKeys, tryParseExpression } from './calculation-runtime.js';
import { computeCalculationDiagnostics, type CalculationDiagnostic } from './calculation-diagnostics.js';

const TERMINAL_STAGE_KINDS = new Set<StageKind>(['Confirmation']);

export type ServiceBlueprintValidationSeverity = 'error' | 'warning';

export type ServiceBlueprintValidationLocation =
  | { kind: 'stage'; stageKey: string }
  | { kind: 'route'; routeId: string }
  | {
      kind: 'action';
      target: 'stage' | 'route';
      stageKey?: string;
      routeId?: string;
      actionIndex: number;
      fieldKey?: string;
      formFieldIndex?: number;
    }
  | { kind: 'calculation'; field?: string; series?: string }
  // A server diagnostic whose document path names nothing the rail can navigate to (e.g.
  // `definitionKey`). Still listed; just not clickable.
  | { kind: 'document' };

export interface ServiceBlueprintValidationIssue {
  id: string;
  code:
    | 'initial-stage-missing'
    | 'stage-orphaned'
    | 'stage-unreachable'
    | 'stage-dead-end'
    | 'route-missing-stage'
    | 'route-duplicate'
    | 'action-configuration'
    | 'action-support-system'
    | 'action-bulk-dataset'
    | 'calculation-parse-error'
    | 'calculation-unknown-reference'
    | 'calculation-unknown-table'
    | 'calculation-name-collision'
    | 'calculation-cycle'
    | 'calculation-order'
    | 'calculation-loop-variable-collision'
    | 'calculation-value-kind-without-service'
    | 'calculation-invalid-value-kind'
    | 'calculation-default-without-value-kind'
    | 'calculation-default-unparseable'
    | 'stage-validation-parse-error'
    // A diagnostic that came verbatim from the host's authoritative validator
    // (ServiceBlueprintSource.validate) rather than these in-browser checks.
    | 'server';
  severity: ServiceBlueprintValidationSeverity;
  message: string;
  blocking: boolean;
  location: ServiceBlueprintValidationLocation;
}

export function isTerminalStage(stage: StageDefinition): boolean {
  return TERMINAL_STAGE_KINDS.has(stage.stageType ?? 'Question');
}

export function serviceBlueprintOutgoingRoutes(serviceBlueprint: ServiceBlueprint, stageKey: string): RouteView[] {
  return outgoingRouteViews(serviceBlueprint, stageKey);
}

export function serviceBlueprintInboundRoutes(serviceBlueprint: ServiceBlueprint, stageKey: string): RouteView[] {
  return inboundRouteViews(serviceBlueprint, stageKey);
}

export function serviceBlueprintReachableStageKeys(serviceBlueprint: ServiceBlueprint): Set<string> {
  const stageKeys = new Set(serviceBlueprintStages(serviceBlueprint).map((stage) => stage.stageKey));
  const gatewayKeys = new Set(serviceBlueprintGateways(serviceBlueprint).map((gateway) => gateway.key));
  if (stageKeys.size === 0) {
    return new Set<string>();
  }

  const startStageKey = stageKeys.has(serviceBlueprint.initialStage) ? serviceBlueprint.initialStage : serviceBlueprint.stages[0]?.stageKey;

  if (!startStageKey) {
    return new Set<string>();
  }

  const reachable = new Set<string>();
  const visitedNodes = new Set<string>();
  const pending = [startStageKey];
  const routes = flattenRoutes(serviceBlueprint);

  while (pending.length > 0) {
    const current = pending.shift();
    if (!current || visitedNodes.has(current)) {
      continue;
    }

    visitedNodes.add(current);

    if (stageKeys.has(current)) {
      reachable.add(current);
    }

    routes.forEach((route) => {
      if (route.fromStage !== current) {
        return;
      }

      if ((stageKeys.has(route.toStage) || gatewayKeys.has(route.toStage)) && !visitedNodes.has(route.toStage)) {
        pending.push(route.toStage);
      }
    });
  }

  return reachable;
}

export function serviceBlueprintOrphanedStages(serviceBlueprint: ServiceBlueprint): StageDefinition[] {
  return serviceBlueprint.stages.filter(
    (stage) =>
      stage.stageKey !== serviceBlueprint.initialStage &&
      serviceBlueprintInboundRoutes(serviceBlueprint, stage.stageKey).length === 0 &&
      serviceBlueprintOutgoingRoutes(serviceBlueprint, stage.stageKey).length === 0
  );
}

export function serviceBlueprintUnreachableStages(serviceBlueprint: ServiceBlueprint): StageDefinition[] {
  const reachable = serviceBlueprintReachableStageKeys(serviceBlueprint);
  const orphanedKeys = new Set(serviceBlueprintOrphanedStages(serviceBlueprint).map((stage) => stage.stageKey));
  return serviceBlueprint.stages.filter((stage) => !reachable.has(stage.stageKey) && !orphanedKeys.has(stage.stageKey));
}

export function serviceBlueprintDeadEndStages(serviceBlueprint: ServiceBlueprint): StageDefinition[] {
  const orphanedKeys = new Set(serviceBlueprintOrphanedStages(serviceBlueprint).map((stage) => stage.stageKey));
  return serviceBlueprint.stages.filter(
    (stage) =>
      !orphanedKeys.has(stage.stageKey) &&
      !isTerminalStage(stage) &&
      serviceBlueprintOutgoingRoutes(serviceBlueprint, stage.stageKey).length === 0
  );
}

export function serviceBlueprintRoutesWithMissingStages(serviceBlueprint: ServiceBlueprint): RouteView[] {
  const stageKeys = new Set(serviceBlueprint.stages.map((stage) => stage.stageKey));
  const gatewayKeys = new Set(serviceBlueprintGateways(serviceBlueprint).map((gateway) => gateway.key));
  return flattenRoutes(serviceBlueprint).filter(
    (route) =>
      (!stageKeys.has(route.fromStage) && !gatewayKeys.has(route.fromStage)) ||
      (!stageKeys.has(route.toStage) && !gatewayKeys.has(route.toStage))
  );
}

function stageLabel(serviceBlueprint: ServiceBlueprint, stageKey: string) {
  return (
    serviceBlueprint.stages.find((stage) => stage.stageKey === stageKey)?.displayName ??
    serviceBlueprintGateways(serviceBlueprint).find((gateway) => gateway.key === stageKey)?.displayName ??
    stageKey
  );
}

function actionLabel(entry: ActionCatalogEntry | null, action: ActionDefinition) {
  return entry?.label ?? action.summary?.trim() ?? action.type;
}

function routeLabel(serviceBlueprint: ServiceBlueprint, view: RouteView) {
  return `${stageLabel(serviceBlueprint, view.fromStage)} → ${stageLabel(serviceBlueprint, view.toStage)}`;
}

function normaliseValidationMessage(message: string) {
  return message.endsWith('.') ? message : `${message}.`;
}

function actionValidationIssues(
  serviceBlueprint: ServiceBlueprint,
  actionCatalog: ActionCatalogEntry[],
  action: ActionDefinition,
  location: Extract<ServiceBlueprintValidationLocation, { kind: 'action' }>,
  routeView?: RouteView
): ServiceBlueprintValidationIssue[] {
  const entry = findCatalogEntry(actionCatalog, action.type);
  const validation = validateAction(entry, action);
  const baseLabel = actionLabel(entry, action);
  const parentLabel =
    location.target === 'stage'
      ? stageLabel(serviceBlueprint, location.stageKey ?? '')
      : routeView
        ? routeLabel(serviceBlueprint, routeView)
        : (location.routeId ?? '');

  const propertyIssues = Object.entries(validation.propertyErrors).map(([fieldKey, message]) => ({
    id: `${location.target}-${location.stageKey ?? location.routeId}-action-${location.actionIndex}-${fieldKey}`,
    code: 'action-configuration' as const,
    severity: 'warning' as const,
    blocking: false,
    location: { ...location, fieldKey },
    message:
      location.target === 'stage'
        ? `Stage “${parentLabel}” has an action that needs attention: “${baseLabel}” — ${normaliseValidationMessage(message)}`
        : `Route “${parentLabel}” has an action that needs attention: “${baseLabel}” — ${normaliseValidationMessage(message)}`,
  }));

  const formFieldIssues = Object.entries(validation.formFieldErrors).flatMap(([fieldIndex, fieldErrors]) =>
    Object.entries(fieldErrors).flatMap(([fieldKey, message]) => {
      if (!message) {
        return [];
      }

      return [
        {
          id: `${location.target}-${location.stageKey ?? location.routeId}-action-${location.actionIndex}-form-${fieldIndex}-${fieldKey}`,
          code: 'action-configuration' as const,
          severity: 'warning' as const,
          blocking: false,
          location: {
            ...location,
            fieldKey: 'fields',
            formFieldIndex: Number(fieldIndex),
          },
          message:
            location.target === 'stage'
              ? `Stage “${parentLabel}” has a form action that needs attention: “${baseLabel}” — ${normaliseValidationMessage(message)}`
              : `Route “${parentLabel}” has a form action that needs attention: “${baseLabel}” — ${normaliseValidationMessage(message)}`,
        },
      ];
    })
  );

  return [...propertyIssues, ...formFieldIssues];
}

/**
 * Mirrors ServiceBlueprint.ValidateSupportSystemActions (Wayfinder/Models/ServiceDesign/
 * ServiceBlueprint.cs) client-side — same checks, same diagnostic codes, using the live catalog
 * fetched from GET .../support-systems instead of the process-wide SupportSystemRegistry.
 * Server-side only ever walks a *stage's own* `actions` (ProcessManagerEngine's onEnter-action
 * execution is stage-entry scoped, not route-level), so this is only ever called for
 * `location.target === 'stage'` — see the one call site below.
 */
function supportSystemActionValidationIssues(
  supportSystemCatalog: SupportSystemDescriptor[],
  blueprintFieldKeys: Set<string>,
  action: ActionDefinition,
  stage: StageDefinition,
  actionIndex: number
): ServiceBlueprintValidationIssue[] {
  const params = (action.params ?? {}) as SupportSystemCallActionParams;
  const idPrefix = `stage-${stage.stageKey}-action-${actionIndex}`;
  const stageLabelText = stage.displayName || stage.stageKey;

  const issue = (suffix: string, message: string): ServiceBlueprintValidationIssue => ({
    id: `${idPrefix}-${suffix}`,
    code: 'action-support-system' as const,
    severity: 'error' as const,
    blocking: true,
    location: { kind: 'action', target: 'stage', stageKey: stage.stageKey, actionIndex } as const,
    message: `Stage “${stageLabelText}”: ${message}`,
  });

  if (!params.supportSystemKey || !params.capabilityKey) {
    return [issue('missing-keys', 'a support-system-call action must set both a support system and a capability.')];
  }

  const supportSystem = supportSystemCatalog.find((candidate) => candidate.key === params.supportSystemKey);
  if (!supportSystem) {
    return [issue('unknown-support-system', `“${params.supportSystemKey}” is not a registered support system.`)];
  }

  const capability = supportSystem.capabilities.find((candidate) => candidate.key === params.capabilityKey);
  if (!capability) {
    return [issue('unknown-capability', `“${params.capabilityKey}” is not a capability of “${supportSystem.displayName}”.`)];
  }

  const issues: ServiceBlueprintValidationIssue[] = [];
  const mappedInputKeys = new Set(Object.keys(params.inputs ?? {}));
  const declaredInputKeys = new Set(capability.inputs.map((input) => input.key));

  for (const input of capability.inputs) {
    if (input.required && !mappedInputKeys.has(input.key)) {
      issues.push(
        issue(
          `missing-input-${input.key}`,
          `capability “${capability.displayName}” requires “${input.title || input.key}”, which this action doesn't bind to a field.`
        )
      );
    }
  }

  for (const [mappedKey, fieldKey] of Object.entries(params.inputs ?? {})) {
    if (!declaredInputKeys.has(mappedKey)) {
      issues.push(issue(`unknown-input-${mappedKey}`, `“${mappedKey}” is not a declared input of capability “${capability.displayName}”.`));
      continue;
    }

    if (!fieldKey || !blueprintFieldKeys.has(fieldKey)) {
      issues.push(
        issue(
          `input-unknown-field-${mappedKey}`,
          `input “${mappedKey}” is bound to field “${fieldKey || ''}”, which is not a captured input field anywhere in this blueprint.`
        )
      );
    }
  }

  const declaredOutcomeKeys = new Set(capability.outcomes.map((outcome) => outcome.key));
  for (const route of stage.routes ?? []) {
    if (route.trigger && !declaredOutcomeKeys.has(route.trigger)) {
      issues.push(
        issue(
          `route-trigger-${route.trigger}`,
          `route trigger “${route.trigger}” is not one of capability “${capability.displayName}”'s declared outcomes (${[...declaredOutcomeKeys].join(', ') || 'none'}) — it can never fire.`
        )
      );
    }
  }

  return issues;
}

const BULK_DATASET_COLUMN_ROLE_ROW_KEY = 'RowKey';

/**
 * Mirrors ServiceBlueprint.ValidateBulkDatasetActions (Wayfinder/Models/ServiceDesign/
 * ServiceBlueprint.cs) client-side — same two-pass shape for the same reason (a
 * bulk-dataset-materialize action's datasetIdField is validated against the *complete* set of
 * ingest-declared ones, regardless of which stage/action happens to iterate first), same
 * diagnostic intent. Whole-blueprint, not per-action like supportSystemActionValidationIssues
 * above, since the materialize cross-check genuinely needs every stage's actions up front.
 */
function bulkDatasetActionValidationIssues(
  serviceBlueprint: ServiceBlueprint,
  supportSystemCatalog: SupportSystemDescriptor[],
  blueprintFieldKeys: Set<string>
): ServiceBlueprintValidationIssue[] {
  const knownFieldKeys = new Set(blueprintFieldKeys);
  for (const stage of serviceBlueprintStages(serviceBlueprint)) {
    for (const action of stage.actions ?? []) {
      if (action.type !== 'support-system-call') {
        continue;
      }
      const params = (action.params ?? {}) as SupportSystemCallActionParams;
      const supportSystem = supportSystemCatalog.find((candidate) => candidate.key === params.supportSystemKey);
      const capability = supportSystem?.capabilities.find((candidate) => candidate.key === params.capabilityKey);
      for (const output of capability?.outputs ?? []) {
        knownFieldKeys.add(output.key);
      }
    }
  }

  const issue = (stage: StageDefinition, actionIndex: number, suffix: string, message: string): ServiceBlueprintValidationIssue => ({
    id: `stage-${stage.stageKey}-action-${actionIndex}-${suffix}`,
    code: 'action-bulk-dataset' as const,
    severity: 'error' as const,
    blocking: true,
    location: { kind: 'action', target: 'stage', stageKey: stage.stageKey, actionIndex } as const,
    message: `Stage “${stage.displayName || stage.stageKey}”: ${message}`,
  });

  const issues: ServiceBlueprintValidationIssue[] = [];
  const ingestDatasetIdFields = new Set<string>();

  // Pass 1: bulk-dataset-ingest actions — collect every declared datasetIdField first, so pass 2
  // validates a materialize action against the complete set regardless of iteration order.
  for (const stage of serviceBlueprintStages(serviceBlueprint)) {
    (stage.actions ?? []).forEach((action, actionIndex) => {
      if (action.type !== 'bulk-dataset-ingest') {
        return;
      }

      const params = action.params as
        | { sourceFileField?: string; datasetIdField?: string; columns?: Array<Record<string, unknown>> }
        | undefined;
      if (!params?.datasetIdField) {
        issues.push(issue(stage, actionIndex, 'missing-dataset-id-field', 'a bulk-dataset-ingest action must set datasetIdField.'));
        return;
      }

      ingestDatasetIdFields.add(params.datasetIdField);

      if (!params.sourceFileField) {
        issues.push(issue(stage, actionIndex, 'missing-source-field', 'a bulk-dataset-ingest action must set sourceFileField.'));
      } else if (!knownFieldKeys.has(params.sourceFileField)) {
        issues.push(
          issue(
            stage,
            actionIndex,
            'invalid-source-field',
            `sourceFileField “${params.sourceFileField}” is neither a captured input field nor a support system capability's declared output anywhere in this blueprint.`
          )
        );
      }

      const columns = Array.isArray(params.columns) ? params.columns : [];
      if (columns.length === 0) {
        issues.push(issue(stage, actionIndex, 'missing-columns', 'a bulk-dataset-ingest action must declare at least one column.'));
      } else {
        const rowKeyCount = columns.filter((column) => column.role === BULK_DATASET_COLUMN_ROLE_ROW_KEY).length;
        if (rowKeyCount === 0) {
          issues.push(
            issue(stage, actionIndex, 'missing-row-key', 'exactly one column must declare role RowKey — none of this action’s columns do.')
          );
        } else if (rowKeyCount > 1) {
          issues.push(issue(stage, actionIndex, 'duplicate-row-key', `${rowKeyCount} columns declare role RowKey — exactly one must.`));
        }
      }
    });
  }

  // Pass 2: bulk-dataset-materialize actions, validated against the complete set pass 1 collected.
  for (const stage of serviceBlueprintStages(serviceBlueprint)) {
    (stage.actions ?? []).forEach((action, actionIndex) => {
      if (action.type !== 'bulk-dataset-materialize') {
        return;
      }

      const params = action.params as { datasetIdField?: string; targetFileField?: string } | undefined;
      if (!params?.datasetIdField) {
        issues.push(issue(stage, actionIndex, 'missing-dataset-id-field', 'a bulk-dataset-materialize action must set datasetIdField.'));
      } else if (!ingestDatasetIdFields.has(params.datasetIdField)) {
        issues.push(
          issue(
            stage,
            actionIndex,
            'unknown-dataset',
            `datasetIdField “${params.datasetIdField}” doesn't match any bulk-dataset-ingest action's own datasetIdField in this blueprint — there's no dataset for this action to materialize.`
          )
        );
      }

      if (!params?.targetFileField) {
        issues.push(issue(stage, actionIndex, 'missing-target-field', 'a bulk-dataset-materialize action must set targetFileField.'));
      }
    });
  }

  return issues;
}

/**
 * Every diagnostic computeCalculationDiagnostics produces corresponds to something
 * CalculationEvaluator.cs/CalculationScopeBuilder.cs genuinely rejects at Save time (see
 * calculation-diagnostics.ts's own doc comment), so every one is reported here as a blocking
 * error — proactively surfacing, before Save is even attempted, exactly what SaveAsync's own
 * server-side Validate() call would otherwise reject it for. Shared with the Definition tab's
 * lint (service-blueprint-lint.ts) and the Calculations tab (wayfinder-calculations-editor.ts)
 * so none of the three re-derives its own subset of the same rules.
 */
function calculationValidationIssues(
  serviceBlueprint: ServiceBlueprint,
  componentCatalog: ComponentDescriptor[]
): ServiceBlueprintValidationIssue[] {
  const calculations = serviceBlueprint.calculations;
  if (!calculations) {
    return [];
  }

  const allComponents = serviceBlueprint.stages.flatMap((stage) => stage.components ?? []);
  const allInputFields = collectStageInputFields(allComponents, componentCatalog);
  const scopedInputFieldKeys = inScopeInputFieldKeys(allInputFields);

  const diagnostics = computeCalculationDiagnostics({
    fields: calculations.fields,
    series: calculations.series ?? {},
    tableNames: new Set(Object.keys(calculations.tables ?? {})),
    inScopeInputFieldKeys: scopedInputFieldKeys,
  });

  return diagnostics.map((diagnostic, index) => calculationDiagnosticToIssue(diagnostic, index));
}

function calculationDiagnosticToIssue(diagnostic: CalculationDiagnostic, index: number): ServiceBlueprintValidationIssue {
  const base = { severity: 'error' as const, blocking: true };

  switch (diagnostic.kind) {
    case 'field-parse-error':
      return {
        ...base,
        id: `calculation-field-parse-error-${diagnostic.field}`,
        code: 'calculation-parse-error',
        location: { kind: 'calculation', field: diagnostic.field },
        message: `Calculation field “${diagnostic.field}” has an invalid expression: ${diagnostic.message}`,
      };
    case 'field-unknown-reference':
      return {
        ...base,
        id: `calculation-field-unknown-reference-${diagnostic.field}-${diagnostic.name}`,
        code: 'calculation-unknown-reference',
        location: { kind: 'calculation', field: diagnostic.field },
        message: `Calculation field “${diagnostic.field}” references “${diagnostic.name}”, which is not a known input field or calculation field.`,
      };
    case 'field-unknown-table':
      return {
        ...base,
        id: `calculation-field-unknown-table-${diagnostic.field}-${diagnostic.table}`,
        code: 'calculation-unknown-table',
        location: { kind: 'calculation', field: diagnostic.field },
        message: `Calculation field “${diagnostic.field}” calls lookup() against unknown table “${diagnostic.table}”.`,
      };
    case 'field-name-collision':
      return {
        ...base,
        id: `calculation-field-name-collision-${diagnostic.field}`,
        code: 'calculation-name-collision',
        location: { kind: 'calculation', field: diagnostic.field },
        message: `Calculation field “${diagnostic.field}” collides with an input field's own fieldKey.`,
      };
    case 'field-cycle':
      return {
        ...base,
        id: `calculation-field-cycle-${diagnostic.fields.join('-')}`,
        code: 'calculation-cycle',
        location: { kind: 'calculation' },
        message: `Calculation fields ${diagnostic.fields.join(' → ')} → ${diagnostic.fields[0]} form a circular dependency and can never be evaluated.`,
      };
    case 'field-order':
      return {
        ...base,
        id: `calculation-field-order-${diagnostic.field}`,
        code: 'calculation-order',
        location: { kind: 'calculation', field: diagnostic.field },
        message: `Calculation field “${diagnostic.field}” must be declared after “${diagnostic.mustFollow}” — a field must be declared before anything that references it.`,
      };
    case 'series-parse-error':
      return {
        ...base,
        id: `calculation-series-parse-error-${diagnostic.series}-${diagnostic.part}-${diagnostic.column ?? index}`,
        code: 'calculation-parse-error',
        location: { kind: 'calculation', series: diagnostic.series },
        message: `Calculation series “${diagnostic.series}” (${diagnostic.column ?? diagnostic.part}) has an invalid expression: ${diagnostic.message}`,
      };
    case 'series-unknown-reference':
      return {
        ...base,
        id: `calculation-series-unknown-reference-${diagnostic.series}-${diagnostic.part}-${diagnostic.column ?? index}-${diagnostic.name}`,
        code: 'calculation-unknown-reference',
        location: { kind: 'calculation', series: diagnostic.series },
        message: `Calculation series “${diagnostic.series}” (${diagnostic.column ?? diagnostic.part}) references “${diagnostic.name}”, which is not a known input field or calculation field.`,
      };
    case 'series-unknown-table':
      return {
        ...base,
        id: `calculation-series-unknown-table-${diagnostic.series}-${diagnostic.part}-${diagnostic.column ?? index}-${diagnostic.table}`,
        code: 'calculation-unknown-table',
        location: { kind: 'calculation', series: diagnostic.series },
        message: `Calculation series “${diagnostic.series}” (${diagnostic.column ?? diagnostic.part}) calls lookup() against unknown table “${diagnostic.table}”.`,
      };
    case 'series-loop-variable-collision':
      return {
        ...base,
        id: `calculation-series-loop-variable-collision-${diagnostic.series}`,
        code: 'calculation-loop-variable-collision',
        location: { kind: 'calculation', series: diagnostic.series },
        message: `Calculation series “${diagnostic.series}”'s loop variable “${diagnostic.variable}” collides with an existing field or input name.`,
      };
    case 'field-value-kind-without-service':
      return {
        ...base,
        id: `calculation-field-value-kind-without-service-${diagnostic.field}`,
        code: 'calculation-value-kind-without-service',
        location: { kind: 'calculation', field: diagnostic.field },
        message: `Calculation field “${diagnostic.field}” declares ${diagnostic.property}, which is only meaningful with source: "service". Remove it, or add "source": "service".`,
      };
    case 'field-invalid-value-kind':
      return {
        ...base,
        id: `calculation-field-invalid-value-kind-${diagnostic.field}`,
        code: 'calculation-invalid-value-kind',
        location: { kind: 'calculation', field: diagnostic.field },
        message: `Calculation field “${diagnostic.field}” declares valueKind “${diagnostic.valueKind}” — expected "number", "string", "boolean" or "date", or omit it.`,
      };
    case 'field-default-without-value-kind':
      return {
        ...base,
        id: `calculation-field-default-without-value-kind-${diagnostic.field}`,
        code: 'calculation-default-without-value-kind',
        location: { kind: 'calculation', field: diagnostic.field },
        message: `Calculation field “${diagnostic.field}” declares a default but no valueKind — validation can't parse the default without knowing its kind.`,
      };
    case 'field-default-unparseable':
      return {
        ...base,
        id: `calculation-field-default-unparseable-${diagnostic.field}`,
        code: 'calculation-default-unparseable',
        location: { kind: 'calculation', field: diagnostic.field },
        message: `Calculation field “${diagnostic.field}” declares valueKind "${diagnostic.valueKind}" but its default is not a valid ${diagnostic.valueKind}.`,
      };
  }
}

/**
 * `when`/`rule` are expressions in the same calculation language as `expr`/`showWhen` (see
 * ServiceBlueprintStageValidationRule's doc comment in types.ts) and CheckStageValidationExpression
 * (ServiceBlueprintAuthoringService.cs) rejects a malformed one at Save time exactly like
 * CalculationEvaluator does for a calculation field — so this mirrors calculationValidationIssues
 * above rather than leaving these fields checked only by the CodeMirror lint's red squiggle, which
 * warns but never blocks Save.
 */
function stageValidationRuleIssues(serviceBlueprint: ServiceBlueprint): ServiceBlueprintValidationIssue[] {
  return serviceBlueprint.stages.flatMap((stage) =>
    (stage.validations ?? []).flatMap((validation, index) => {
      const fields: Array<{ key: 'when' | 'rule'; expression: string | undefined }> = [
        { key: 'when', expression: validation.when },
        { key: 'rule', expression: validation.rule },
      ];

      return fields.flatMap(({ key, expression }) => {
        if (!expression) {
          return [];
        }

        const result = tryParseExpression(expression);
        if (result.ok) {
          return [];
        }

        return [
          {
            id: `stage-validation-parse-error-${stage.stageKey}-${index}-${key}`,
            code: 'stage-validation-parse-error' as const,
            severity: 'error' as const,
            blocking: true,
            location: { kind: 'stage', stageKey: stage.stageKey } as const,
            message: `Stage “${stage.displayName}” validation rule “${validation.code}” has an invalid ${key} expression: ${result.message}`,
          },
        ];
      });
    })
  );
}

/**
 * The editor's **fallback** validator, used only when the host's `ServiceBlueprintSource` does
 * not implement `validate`. It is a best-effort in-browser re-derivation of the C# rules in
 * `ServiceBlueprintAuthoringService.Validate` — kept in genuine parity only for the calculation
 * expression evaluator (via `Wayfinder/calculation-fixtures/`); the rest, and its dependence on
 * a separately-loaded component catalog to know which components are inputs, can drift. Any host
 * with a server (`ServiceBlueprintSource.validate`) bypasses this entirely and the rail shows
 * the authoritative result — see `server-diagnostic-location.ts` and
 * `wayfinder-service-blueprint-editor.ts`'s `_revalidate`.
 */
export function validateServiceBlueprint(
  serviceBlueprint: ServiceBlueprint,
  actionCatalog: ActionCatalogEntry[] = [],
  componentCatalog: ComponentDescriptor[] = [],
  supportSystemCatalog: SupportSystemDescriptor[] = []
): ServiceBlueprintValidationIssue[] {
  const initialStageExists = serviceBlueprint.stages.some((stage) => stage.stageKey === serviceBlueprint.initialStage);
  const initialStageIssues =
    initialStageExists || serviceBlueprint.stages.length === 0
      ? []
      : [
          {
            id: 'initial-stage-missing',
            code: 'initial-stage-missing' as const,
            severity: 'error' as const,
            blocking: true,
            location: { kind: 'stage', stageKey: serviceBlueprint.initialStage || serviceBlueprint.stages[0]?.stageKey || '' } as const,
            message: serviceBlueprint.initialStage
              ? `The service blueprint start stage “${serviceBlueprint.initialStage}” is missing. Pick an existing initial stage before you save or simulate this service blueprint.`
              : 'The service blueprint does not have an initial stage yet. Pick one before you save or simulate this service blueprint.',
          },
        ];

  const orphanedIssues = serviceBlueprintOrphanedStages(serviceBlueprint).map((stage) => ({
    id: `stage-orphaned-${stage.stageKey}`,
    code: 'stage-orphaned' as const,
    severity: 'error' as const,
    blocking: true,
    location: { kind: 'stage', stageKey: stage.stageKey } as const,
    message: `Stage “${stage.displayName}” is orphaned. Connect it through a gateway so authors can reach it.`,
  }));

  const unreachableIssues = serviceBlueprintUnreachableStages(serviceBlueprint).map((stage) => ({
    id: `stage-unreachable-${stage.stageKey}`,
    code: 'stage-unreachable' as const,
    severity: 'error' as const,
    blocking: true,
    location: { kind: 'stage', stageKey: stage.stageKey } as const,
    message: `Stage “${stage.displayName}” is unreachable from the service blueprint start. Add or retarget a route through a gateway so authors can get there.`,
  }));

  const deadEndIssues = serviceBlueprintDeadEndStages(serviceBlueprint).map((stage) => ({
    id: `stage-dead-end-${stage.stageKey}`,
    code: 'stage-dead-end' as const,
    severity: 'warning' as const,
    blocking: false,
    location: { kind: 'stage', stageKey: stage.stageKey } as const,
    message: `Stage “${stage.displayName}” has no outgoing route through a gateway yet.`,
  }));

  const duplicateRouteKeys = new Set<string>();
  const duplicateRouteIssues = flattenRoutes(serviceBlueprint).flatMap((view) => {
    const key = `${view.fromStage}::${view.action}::${view.toStage}`;
    if (duplicateRouteKeys.has(key)) {
      return [
        {
          id: `route-duplicate-${view.routeId}`,
          code: 'route-duplicate' as const,
          severity: 'error' as const,
          blocking: true,
          location: { kind: 'route', routeId: view.routeId } as const,
          message: `Route “${view.action}” from “${stageLabel(serviceBlueprint, view.fromStage)}” to “${stageLabel(serviceBlueprint, view.toStage)}” is duplicated. Keep each route unique in the flat contract.`,
        },
      ];
    }

    duplicateRouteKeys.add(key);
    return [];
  });

  const missingStageRouteIssues = serviceBlueprintRoutesWithMissingStages(serviceBlueprint).map((view) => {
    const stageKeys = new Set(serviceBlueprint.stages.map((stage) => stage.stageKey));
    const gatewayKeys = new Set(serviceBlueprintGateways(serviceBlueprint).map((gateway) => gateway.key));
    const missingSource = !stageKeys.has(view.fromStage) && !gatewayKeys.has(view.fromStage);
    const missingTarget = !stageKeys.has(view.toStage) && !gatewayKeys.has(view.toStage);
    const missingLabel = missingTarget ? view.toStage : view.fromStage;
    const direction = missingTarget ? 'target' : 'source';

    return {
      id: `route-missing-stage-${view.routeId}`,
      code: 'route-missing-stage' as const,
      severity: 'error' as const,
      blocking: true,
      location: { kind: 'route', routeId: view.routeId } as const,
      message:
        missingSource && missingTarget
          ? `Route “${view.action}” is disconnected because both ends are missing. Reconnect it to existing stages before you save or simulate this service blueprint.`
          : `Route “${view.action}” points to a missing ${direction} step “${missingLabel}”. Reconnect it to an existing stage or gateway before you save or simulate this service blueprint.`,
    };
  });

  const stageActionIssues = serviceBlueprint.stages.flatMap((stage) =>
    (stage.actions ?? []).flatMap((action, actionIndex) =>
      actionValidationIssues(serviceBlueprint, actionCatalog, action, {
        kind: 'action',
        target: 'stage',
        stageKey: stage.stageKey,
        actionIndex,
      })
    )
  );

  const routeActionIssues = flattenRoutes(serviceBlueprint).flatMap((view) =>
    (view.actions ?? []).flatMap((action, actionIndex) =>
      actionValidationIssues(
        serviceBlueprint,
        actionCatalog,
        action,
        {
          kind: 'action',
          target: 'route',
          routeId: view.routeId,
          actionIndex,
        },
        view
      )
    )
  );

  // Blueprint-wide, matching ServiceBlueprint.ValidateSupportSystemActions' own field-existence
  // scope (not stage-scoped — a capability input is typically bound to a field captured on an
  // earlier stage than the one carrying the action).
  const blueprintFieldKeys = new Set(
    collectStageInputFields(
      serviceBlueprint.stages.flatMap((stage) => stage.components ?? []),
      componentCatalog
    ).map((field) => field.fieldKey)
  );

  const supportSystemActionIssues = serviceBlueprint.stages.flatMap((stage) =>
    (stage.actions ?? []).flatMap((action, actionIndex) =>
      action.type === 'support-system-call'
        ? supportSystemActionValidationIssues(supportSystemCatalog, blueprintFieldKeys, action, stage, actionIndex)
        : []
    )
  );

  const bulkDatasetActionIssues = bulkDatasetActionValidationIssues(serviceBlueprint, supportSystemCatalog, blueprintFieldKeys);

  return [
    ...initialStageIssues,
    ...orphanedIssues,
    ...unreachableIssues,
    ...deadEndIssues,
    ...duplicateRouteIssues,
    ...missingStageRouteIssues,
    ...stageActionIssues,
    ...routeActionIssues,
    ...supportSystemActionIssues,
    ...bulkDatasetActionIssues,
    ...calculationValidationIssues(serviceBlueprint, componentCatalog),
    ...stageValidationRuleIssues(serviceBlueprint),
  ];
}
