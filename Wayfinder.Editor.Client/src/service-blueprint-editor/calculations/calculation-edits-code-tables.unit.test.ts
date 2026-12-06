import { tableEdits } from './calculation-edits.js';

let failures = 0;

function check(name: string, condition: boolean, detail?: string) {
  if (condition) {
    console.log(`  ok  ${name}`);
  } else {
    failures += 1;
    console.error(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

const json = (value: unknown) => JSON.stringify(value);

check('a new code table starts empty, with codes and no values', json(tableEdits.add({}, 'codes').tables.codes1) === '{"codes":{}}');

const added = tableEdits.addRow({ g: { codes: { M: 'Male' } } }, 'g').g;
check(
  'a new row in a code table is a code with blank text',
  added.codes?.['0'] === '' && added.codes?.M === 'Male' && added.values === undefined,
  json(added)
);

check(
  'setting a code row keeps it text',
  json(tableEdits.setRowValue({ g: { codes: { M: '' } } }, 'g', 'M', 'Male').g) === '{"codes":{"M":"Male"}}'
);

const renamedAndRemoved = tableEdits.deleteRow(
  tableEdits.renameRow({ g: { codes: { M: 'Male', F: 'Female' } } }, 'g', 'M', 'm'),
  'g',
  'F'
).g;
check(
  'renaming and removing code rows work on codes, never adding values',
  json(renamedAndRemoved) === '{"codes":{"m":"Male"}}',
  json(renamedAndRemoved)
);

export function run(): number {
  return failures;
}
