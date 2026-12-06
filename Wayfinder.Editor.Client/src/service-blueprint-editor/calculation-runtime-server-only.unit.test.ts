import { tryEvaluateFieldsForPreview } from './calculation-runtime.js';

let failures = 0;

function check(name: string, condition: boolean, detail?: string) {
  if (condition) {
    console.log(`  ok  ${name}`);
  } else {
    failures += 1;
    console.error(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

// A function pack runs only on the server: the browser preview says so rather than showing an error.
const { results } = tryEvaluateFieldsForPreview(
  {
    requires: [{ pack: 'uk', version: 1 }],
    fields: {
      validNino: { expr: "uk.isNino('QQ123456A')" },
      message: { expr: "if(validNino, 'ok', 'check it')" },
      unrelated: { expr: '2 + 2' },
    },
  },
  {}
);

check('a field calling a pack function is worked out on the server', results.validNino?.status === 'server', JSON.stringify(results));
check('a field that depends on it is worked out on the server too', results.message?.status === 'server', JSON.stringify(results));
check('an unrelated field still previews', results.unrelated?.status === 'ok', JSON.stringify(results));

export function run(): number {
  return failures;
}
