import { functionNames } from '../../../Wayfinder.Rendering.GovUk/wwwroot/js/wayfinder-calculations.js';
import { functionCompletionLabels } from './calculation-expression-editor-codemirror.js';

let failures = 0;

function check(name: string, condition: boolean, detail?: string) {
  if (condition) {
    console.log(`  ok  ${name}`);
  } else {
    failures += 1;
    console.error(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

const labels = functionCompletionLabels();
const missing = functionNames.filter((name) => !labels.includes(name));
const unknown = labels.filter((label) => !functionNames.includes(label));

check('every function the runtime can call has a completion', missing.length === 0, `missing: ${missing.join(', ')}`);
check('every function completion is one the runtime can call', unknown.length === 0, `unknown: ${unknown.join(', ')}`);
check('no function is offered twice', new Set(labels).size === labels.length);

export function run(): number {
  return failures;
}
