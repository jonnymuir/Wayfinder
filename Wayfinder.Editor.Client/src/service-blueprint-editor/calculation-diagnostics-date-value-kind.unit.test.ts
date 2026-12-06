import { computeCalculationDiagnostics } from './calculation-diagnostics.js';

let failures = 0;

function check(name: string, condition: boolean, detail?: string) {
  if (condition) {
    console.log(`  ok  ${name}`);
  } else {
    failures += 1;
    console.error(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function diagnosticsFor(defaultValue: string) {
  return computeCalculationDiagnostics({
    fields: { a: { source: 'service', valueKind: 'date', default: defaultValue } },
    series: {},
    tableNames: new Set(),
    inScopeInputFieldKeys: new Set(),
  });
}

// valueKind "date": an ISO default is accepted and anything else is flagged, as ServiceValueKinds does in C#.
const iso = diagnosticsFor('2024-04-05');
check(
  'valueKind "date" with an ISO default is accepted',
  !iso.some((d) => d.kind === 'field-invalid-value-kind' || d.kind === 'field-default-unparseable'),
  JSON.stringify(iso)
);

for (const bad of ['05/04/2024', '2025-02-29', '2024-4-5']) {
  const diagnostics = diagnosticsFor(bad);
  check(
    `a "date" default of '${bad}' is flagged`,
    diagnostics.some((d) => d.kind === 'field-default-unparseable' && d.field === 'a' && d.valueKind === 'date'),
    JSON.stringify(diagnostics)
  );
}

export function run(): number {
  return failures;
}
