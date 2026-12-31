/** The errors by the meaning, against the tables of the specification, and what must never be one. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createEngine } from 'diceglot';
import { applyRepair, check, diceranto, DicerantoError, ERROR_CODES, FUNCTIONS, parse, roll, textOf } from '../src/index.ts';
import type { ProgramNames } from '../src/index.ts';
// @ts-expect-error A module of plain JavaScript.
import { all, formulasOf, inColumn } from './tables.mjs';

/** What the examples of the specification use and do not declare. */
const names: ProgramNames = {
  values: ['strength', 'str', 'level', 'n', 'damage', 'hp.max'],
  formulas: ['attack', 'hero.attack', 'my attack'],
  tables: ['Encounters', 'Weapons', 'Treasure'],
  functions: [{ name: 'bless', aliases: [], kind: 'places', stage: 'core', gives: 'unknown', lines: false, parameters: [{ name: 'x', takes: 'value' }] }],
};
const codesOf = (formula: string): string[] => check(formula, names).map(({ code }) => code);

test('no formula of the specification or of the README has an error', () => {
  const readme = /```text\n([\s\S]*?)```/.exec(readFileSync(new URL('../README.md', import.meta.url), 'utf8'))![1]!;
  const formulas: string[] = [
    ...inColumn('Formula', 'Write', 'It is the same as').map(({ formula }: { formula: string }) => formula),
    ...readme.trim().split('\n').map((line) => line.split(/ {3,}/)[0]!),
  ];
  assert.ok(formulas.length > 300);
  for (const formula of formulas) assert.deepEqual(codesOf(formula), [], formula);
});

test('what the meaning refuses has the code of the table, and its repairs are in the column "Write"', () => {
  const rows = all.filter(({ page, heading }: Record<string, string>) => page === 'errors.md' && heading === 'Refused by the meaning');
  let repaired = 0;
  for (const { cells } of rows) {
    const [code] = formulasOf(cells.Code);
    const write = formulasOf(cells.Write);
    for (const formula of formulasOf(cells.Refused)) {
      const errors = check(formula, names);
      assert.deepEqual(errors.map((error) => error.code), [code], `the errors of \`${formula}\``);
      for (const repair of errors[0]!.repairs) {
        const fixed = applyRepair(formula, repair);
        assert.ok(write.includes(fixed), `\`${formula}\` becomes \`${fixed}\`, that is not in the table`);
        repaired++;
      }
    }
  }
  assert.ok(repaired > 45, `only ${repaired} repairs`);
});

test('the list of codes is the one of the tables, in their order', () => {
  const codes: string[] = inColumn('Code').map(({ formula }: { formula: string }) => formula);
  assert.deepEqual(ERROR_CODES.filter((code) => code !== 'functionNotHere'), codes);
});

test('the list of functions is the one of the specification', () => {
  const rows = all.filter(({ page, cells }: { page: string; cells: Record<string, string> }) => page === 'functions.md' && cells.Function && cells['What it does']);
  const signatures: string[] = rows.flatMap(({ cells }: { cells: Record<string, string> }) => formulasOf(cells.Function)).filter((text: string) => !text.includes(', ...'));
  assert.ok(signatures.length > 80);
  for (const signature of signatures) {
    const [, name, inside] = /^(\w+)\((.*)\)$/.exec(signature)!;
    const info = FUNCTIONS.find((one) => one.name === name);
    assert.ok(info, `${name} is not in the list`);
    const written = info.parameters.map(({ name: parameter, takes, standard }) => {
      const base = { set: `[${parameter}]`, values: `${parameter}...`, rolled: `${parameter}()` }[takes as string] ?? parameter;
      // Only the first set has brackets in the tables.
      const first = takes === 'set' && parameter !== 'dice' ? parameter : base;
      return standard === undefined ? first : standard === '' ? `${first}?` : `${first}: ${standard}`;
    });
    assert.equal(written.join(', '), inside, name);
  }
  const kinds: Record<string, string> = { 'of dice': 'dice', 'that sums up': 'sums', 'of one value': 'one', 'with places': 'places' };
  for (const { cells } of all.filter(({ page, heading }: Record<string, string>) => page === 'functions.md' && heading === 'Kinds')) {
    for (const name of formulasOf(cells.Functions)) assert.equal(FUNCTIONS.find((one) => one.name === name)?.kind, kinds[cells.Kind], name);
  }
});

test('what is right is never refused', () => {
  for (const formula of [
    'atk = 3 # 1d20crit20 + 5; dmg = 3 # 2d6; atk >= 15 ? (atk.isCritical ? dmg * 2 : dmg) : 0',
    'atk = 3 # 1d20; atk >= 10 and atk <= 15',
    'x() = 1d6; (3 # x) + 1', 'x() = 1d6; 1d20 > 10 ? x : x + 5', 'x() = 1d6; y() = x + 1; adv(y)', 'x() = 1d6; x() + x()',
    'f(n) = n < 1 ? 0 : (1)d6 + f(n - 1); f(3)', 'best([dice], n: 1) = dice.kh(n); best(2d6, 1d8, n: 2)',
    'twice(b()) = b() + b(); twice(1d6)', 'kh(2d20)', 'p = 4d6; p.kh(3) + p.kl', 'p = 4d6; p.dice',
    'max(1d6, 1d8, 3)', 'max(6 # 4d6kh3)', 'max([4d6, 2d8])', 'min(1d20 + 5, 10)',
    '(attack: 1d20 + 5, damage: 2d6 + 3)', 'r = 2 # (attack: 1d20 + 5, damage: 2d6 + 3); r.attack', 'r = (1d6, 1d8); r.at(1) + r.last',
    '6d6.sets(3).first ?? 0', '6d6.runs.first', '4dF!(-1)', '4dF! - 1', '6d10c8-1', '4d6!-1', '3d6!5-1', '2d20kh1-1',
    '4d[S, F, 0]c("S")', '4d[S, F, 0]c("S")f("F")', 'fire = 2d6; fire + 1d6[fire]', 'a = 2d6; a // the total',
    '1d6 in (1, 3)', 'x = (1, 3); 1d6 in x', '1d6 in 1..3', '(2 + 1)d6', '(1d4)d(2 * 3)', '4d6.map(x => min(x + 1, 6))',
    '3 # 5', '@level + 1d20', 'hp.max / 2', '@bless(3)', '[[Weapons#Damage]] + 1', 'round((7 / 3, 5 / 2))', 'round(7 / 3, digits: 1)',
    '(1..4).reduce((a, b) => a * b)', 'repeat(6, 4d6kh3)', 'r = 1d20 > 10 ? (1, 2) : 3; r + 1d4', '1d20 + 5 vs 15 ? 2d6 : 0', 'kh((1d20 + 5 vs 15, 1d20 + 3 vs 15))',
  ]) {
    assert.deepEqual(codesOf(formula), [], formula);
  }
});

test('a name of the formula comes first, then one of the program, and then one of the notation', () => {
  const adv: ProgramNames = { functions: [{ name: 'adv', aliases: [], kind: 'places', stage: 'core', gives: 'unknown', lines: false, parameters: [{ name: 'a', takes: 'value' }, { name: 'b', takes: 'value' }] }] };
  assert.deepEqual(check('adv(1, 2)', adv), []);
  assert.deepEqual(check('adv(1d20)', adv).map(({ code }) => code), ['missingArgument']);
  assert.deepEqual(check('adv(n) = n; adv(1)', adv), []);
  assert.deepEqual(check('attack = 3; attack + attack', { formulas: ['attack'] }), []);
  assert.deepEqual(check('@adv(1)').map(({ code }) => code), ['unknownFunction']);
});

test('a saved formula is as a definition: it is used once with no parentheses, and with them it rolls at each use', () => {
  for (const formula of [
    'attack() + attack()', 'y = attack; y + y', 'attack.max + attack', '1d6 > 3 ? attack : attack + 1', 'adv(attack, attack)', '(1..2).map(attack => attack + attack)',
    '@attack() + attack()', 'hero.attack() + @hero.attack()', 'hero.attack.max + hero.attack', 'x() = hero.attack + 1; x.max', 'x() = attack() + 1; x.min', 'hp.max + hp.max', 'attack = 1; attack + @attack',
  ]) {
    assert.deepEqual(codesOf(formula), [], formula);
  }
  const repairsOf = (formula: string): string[] => check(formula, names).flatMap((error) => {
    assert.equal(error.code, 'definitionUsedTwice', formula);
    return error.repairs.map((repair) => applyRepair(formula, repair));
  });
  for (const [formula, ...repairs] of [
    ['attack + @attack', 'attack() + @attack()', 'y = attack; y + y'],
    ['attack() + attack', 'attack() + attack()'],
    ['attack > 10 ? attack : 0', 'attack() > 10 ? attack() : 0', 'y = attack; y > 10 ? y : 0'],
    ['f(n) = attack + attack; f(1)', 'f(n) = attack() + attack(); f(1)', 'f(n) = { y = attack; y + y }; f(1)'],
    ['@"my attack" + @"my attack"', 'y() = @"my attack"; y() + y()', 'y = @"my attack"; y + y'],
    // One value would be the same in all the rolls.
    ['adv(attack + attack)', 'adv(attack() + attack())'],
  ]) {
    assert.deepEqual(repairsOf(formula), repairs);
    for (const repair of repairs) assert.deepEqual(codesOf(repair), [], repair);
  }
  assert.deepEqual(codesOf('attack(1)'), ['tooManyArguments']);
});

test('several errors come in the order of the text, and what is under one of the text has no other', () => {
  assert.deepEqual(codesOf('4d6 kh3 + stregth + 1 / 0'), ['spaceBeforeAlias', 'unknownName', 'divisionByZero']);
  assert.deepEqual(codesOf('nothere d6'), ['amountInParentheses']);
});

test('parse gives the tree, or throws the first error with its code', () => {
  assert.equal(parse('2d6 + 3').result.type, 'binary');
  assert.throws(() => parse('4d6 kh3 +'), (error) => {
    assert.ok(error instanceof DicerantoError);
    assert.equal(error.code, 'spaceBeforeAlias');
    assert.equal(error.errors.length, 2);
    assert.equal(error.message, '"kh3" goes right after the dice, with no space.');
    return true;
  });
});

test('every message has all of its values', () => {
  for (const { formula } of inColumn('Refused') as { formula: string }[]) {
    for (const error of check(formula, names)) {
      assert.doesNotMatch(textOf(error), /(?<!")""(?!")|\{\w+\}|undefined| ,|by {2}/, `${error.code}: ${textOf(error)}`);
    }
  }
});

test('the code of the README and of the page of the engine runs, and gives the values it says', () => {
  const pages = ['../README.md', '../docs/engine.md'].map((page) => readFileSync(new URL(page, import.meta.url), 'utf8')).join('\n');
  const blocks = [...pages.matchAll(/```ts\n([\s\S]*?)```/g)].map(([, block]) => block!);
  let checked = 0;
  const equal = (actual: unknown, expected: unknown): void => {
    checked++;
    assert.deepEqual(actual, expected);
  };
  for (const block of blocks) {
    const body = block.replace(/^import .*$/gm, '').replace(/^(.+?); \/\/ → (.+)$/gm, 'equal($1, $2);');
    new Function('applyRepair', 'check', 'createEngine', 'diceranto', 'parse', 'roll', 'textOf', 'equal', body)(applyRepair, check, createEngine, diceranto, parse, roll, textOf, equal);
  }
  assert.equal(checked, 10);
});
