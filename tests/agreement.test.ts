/** The reader against the grammar of the specification: the same formulas are read, with the same tree. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyRepair, read } from '../src/index.ts';
import type { FormulaError } from '../src/index.ts';
// @ts-expect-error A module of plain JavaScript.
import { parse } from './peg.mjs';
// @ts-expect-error A module of plain JavaScript.
import { all, formulasOf, inColumn, rules } from './tables.mjs';
// @ts-expect-error A module of plain JavaScript.
import { treeOf } from './tree-of.mjs';

const examples = [...new Set<string>(inColumn('Formula', 'Write', 'It is the same as', 'Refused').map(({ formula }: { formula: string }) => formula))];

function agree(formula: string): boolean {
  const { tree } = parse(rules, formula);
  const reading = read(formula);
  assert.equal(reading.errors.length === 0, tree !== null, `\`${formula}\`: the grammar ${tree ? 'reads' : 'refuses'} it, and the reader has ${reading.errors.length} errors`);
  if (tree) assert.deepEqual(reading.formula, treeOf(tree), `\`${formula}\` has two trees`);
  for (const error of reading.errors) checkError(formula, error);
  return tree !== null;
}

function checkError(formula: string, { code, start, end, repairs }: FormulaError): void {
  const where = `${code} in \`${formula}\``;
  assert.ok(start >= 0 && start <= end && end <= formula.length, `${where} is at ${start}..${end}`);
  for (const { changes } of repairs) {
    let at = 0;
    for (const change of changes) {
      assert.ok(change.start >= at && change.end >= change.start && change.end <= formula.length, `${where} has changes that touch each other`);
      at = change.end;
    }
  }
}

test('every example has the same tree in the reader and in the grammar', () => {
  assert.ok(examples.filter(agree).length > 250);
});

/** Always the same numbers, so that a failure can be repeated. */
function numbersFrom(seed: number): (below: number) => number {
  let state = seed;
  return (below) => {
    state = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % below;
  };
}

const PIECES = [
  ' ', '(', ')', '[', ']', '{', '}', ',', ';', ':', '.', '..', '+', '-', '*', '/', '%', '^', '=', '!', '<', '>', '>=', '?', '??', '#', '@', '"', '$"',
  '//', '/*', '*/', 'd', 'd6', '2', '10', '1.5', 'k', 'kh', 'c', 'f', 'r', 'ro', 'x', 'n', ' and ', ' or ', ' not ', ' in ', ' vs ', ' step ', ' switch ',
  'even', 'first', 'first(', '=>', '.score', '.kh(', "'", '~', '“', '−', '_', '\n', 'on:', 'if', 'let ', ' mod ',
];

test('damaged formulas are read, or refused, as the grammar does', () => {
  const next = numbersFrom(20261231);
  const pick = <T>(list: readonly T[]): T => list[next(list.length)]!;
  let valid = 0;
  for (let i = 0; i < 20000; i++) {
    let formula = pick(examples);
    for (let changes = 1 + next(2); changes > 0; changes--) {
      const at = next(formula.length + 1);
      const before = formula.slice(0, at);
      const kind = next(4);
      if (kind === 0) formula = before + formula.slice(at + 1 + next(2));
      else if (kind === 1) formula = before + pick(PIECES) + formula.slice(at);
      else if (kind === 2) formula = before + pick(PIECES) + formula.slice(at + 1);
      else {
        const other = pick(examples);
        const from = next(other.length);
        formula = before + other.slice(from, from + 1 + next(8)) + formula.slice(at);
      }
    }
    if (agree(formula)) valid++;
  }
  assert.ok(valid > 2000 && valid < 18000, `${valid} were valid`);
});

test('every start of a formula, as someone types it, has a tree and never throws', () => {
  for (const example of examples) {
    for (let end = 0; end < example.length; end++) {
      const { formula } = read(example.slice(0, end));
      assert.equal(formula.type, 'formula');
    }
  }
});

test('what the grammar refuses has the code of the table, and its first repair is in the column "Write"', () => {
  const rows = all.filter(({ page, heading }: Record<string, string>) => page === 'errors.md' && heading === 'Refused by the grammar');
  let repaired = 0;
  for (const { cells } of rows) {
    const [code] = formulasOf(cells.Code);
    const write = formulasOf(cells.Write);
    for (const formula of formulasOf(cells.Refused)) {
      const { errors } = read(formula);
      assert.equal(errors[0]?.code, code, `the code of \`${formula}\``);
      for (const repair of errors[0].repairs) {
        const fixed = applyRepair(formula, repair);
        assert.ok(write.includes(fixed), `\`${formula}\` becomes \`${fixed}\`, that is not in the table`);
        repaired++;
      }
    }
  }
  assert.ok(repaired > 70, `only ${repaired} repairs`);
});

test('the limits stop the reading', () => {
  assert.equal(read('1'.repeat(1001)).errors[0]?.code, 'limit');
  assert.equal(read(`${'('.repeat(50)}1${')'.repeat(50)}`).errors.length, 0);
  assert.equal(read(`${'('.repeat(51)}1${')'.repeat(51)}`).errors[0]?.code, 'limit');
  assert.equal(read('f(a: ('.repeat(25)).formula.type, 'formula');
  for (const sign of ['-', 'not ', '1^', '1?1:', '{', '[', '$"{', '4d6!(', 'x=>', 'a.b(c:(']) read(sign.repeat(Math.floor(1000 / sign.length)));
});
