/** The notation in the engine of diceglot: what the engine gives for what the roller rolled. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEngine, DiceError, random, rpgdiceroller } from 'diceglot';
import type { DiceConfig, Outcome, RollPart } from 'diceglot';
import { diceranto, ERROR_CODES, roll as rollAlone } from '../src/index.ts';
// @ts-expect-error A module of plain JavaScript.
import { inColumn } from './tables.mjs';

const own = (formula: string) => ({ formula, notation: 'diceranto' });
const NAMES: Record<string, number | { formula: string; notation: string }> = {
  str: 3,
  atk: own('1d20 + str'),
  'hero.atk': own('1d20 + 1'),
  turn: own('(hit: 1d20 + str, damage: 2d6)'),
  loot: own('atk() + [[Loot]]'),
  chest: own('loot + 1'),
  pair: own('(a: [[Loot]], b: 1d4)'),
  other: { formula: '2d6+1', notation: 'rpgdiceroller' },
  mixed: own('other * 2'),
  loop: own('loop + 1'),
  lost: own('1d6 + nobody'),
};
const TABLES: Record<string, string> = { Loot: '1d4 + str', Text: 'gold', Words: '2d6 goblins', Lines: '(a: 1d4, b: 2)' };

const engineWith = (options: Partial<DiceConfig> = {}) =>
  createEngine({
    notation: [diceranto, rpgdiceroller],
    resolve: (name) => NAMES[name],
    table: (name) => (name in TABLES ? { pick: () => ({ text: TABLES[name]! }) } : undefined),
    ...options,
  });
const engine = engineWith();

/** Rolls with these faces, that have to be all used. */
function rollWith(formula: string | readonly RollPart[], faces: readonly number[], options: Partial<DiceConfig> = {}): Outcome {
  let at = 0;
  const result = engineWith(options).roll(formula as string, { rollDice: (dice) => dice.map(() => faces[at++]!) });
  assert.equal(at, faces.length, `\`${JSON.stringify(formula)}\` used ${at} dice`);
  return result;
}
const plain = (value: Outcome['value']): unknown => (value.kind === 'number' ? value.value : value.kind === 'text' ? value.text : value.items);
const valuesOf = ({ value }: Outcome): unknown[] => (value.kind === 'list' ? value.items.map((item) => plain(item.value)) : [plain(value)]);
const labelsOf = ({ value }: Outcome): unknown[] => (value.kind === 'list' ? value.items.map(({ label }) => label) : []);
const shown = ({ dice }: Outcome): string[] => dice.map(({ value, kept }) => `${value}${kept ? '' : 'd'}`);
function errorOf(formula: string, options: Partial<DiceConfig> = {}): DiceError {
  const result = engineWith(options).tryRoll(formula, { random: () => 0.5 });
  assert.ok(!result.ok, `\`${formula}\` has no error`);
  return new DiceError(result.error);
}
const codeOf = (formula: string): string => errorOf(formula).code;

test('a total, with the dice that are kept and the ones that are not', () => {
  const result = rollWith('4d6kh3 + str', [4, 1, 6, 2]);
  assert.equal(result.total, 15);
  assert.deepEqual(shown(result), ['4', '1d', '6', '2']);
  assert.equal(rollWith('3d6r<3', [2, 5, 1, 4, 6]).total, 15);
  assert.deepEqual(shown(rollWith('3d6r<3', [2, 5, 1, 4, 6])), ['2d', '5', '1d', '4', '6']);
  assert.deepEqual(shown(rollWith('x = 1d6; x + x', [4])), ['4']);
  assert.deepEqual(shown(rollWith('atk() > 10 ? 1d6 : 0', [9, 5])), ['9d', '5']);
});

test('the dice that fall together are asked together, with their faces', () => {
  const asked: unknown[] = [];
  createEngine({ notation: diceranto }).roll('2d6! + 1d[1, 3, 5]', {
    rollDice: (dice) => {
      asked.push(dice.map(({ sides, faces }) => faces ?? sides));
      return dice.map(() => (asked.length === 1 ? 6 : 2));
    },
  });
  assert.deepEqual(asked, [[6, 6], [6, 6], [[1, 3, 5]]]);
  assert.equal(rollWith('4dF', [1, 2, 3, 3]).total, 1);
});

test('the same random numbers give the same roll as the roller alone', () => {
  const formulas = ['4d6kh3 + 2', '6d10c>=8', '5d6!', '(2d6, 1d8)kh', '3 # 1d20 + 5', '4dF', '3d[1, 3, 5]', '2d[0..9]', '2d[2..5, 9:3]', 'a = 1d6; a * a'];
  for (const formula of formulas) {
    for (let seed = 0; seed < 20; seed++) {
      const alone = rollAlone(formula, { random: random.seeded(seed).next }).lines.filter(({ kept }) => kept).map(({ total }) => total);
      assert.deepEqual(valuesOf(createEngine({ notation: diceranto }).roll(formula, { random: random.seeded(seed) })), alone, formula);
    }
  }
});

test('each line is an item, with its name', () => {
  const result = rollWith('turn', [12, 3, 4]);
  assert.deepEqual(valuesOf(result), [15, 7]);
  assert.deepEqual(labelsOf(result), ['hit', 'damage']);
  assert.deepEqual(valuesOf(rollWith('3 # 1d6', [1, 2, 3])), [1, 2, 3]);
  assert.deepEqual(valuesOf(rollWith('0 # 1d6', [])), ['']);
});

test('a check, symbols and notes', () => {
  const [passed] = rollWith('1d20 + 5 vs 15 step 5', [18]).notes;
  assert.deepEqual(passed, { code: 'diceranto/checkPassed', vars: { total: 23, operator: '>=', target: 15, margin: 8, steps: 1 }, text: '23 >= 15: passed, margin: 8, steps: 1' });
  assert.equal(rollWith('1d20 vs 15', [3]).notes[0]!.code, 'diceranto/checkFailed');
  const both = rollWith('2d[star, 1]', [1, 2]);
  assert.equal(both.total, 1);
  assert.deepEqual(both.notes.map(({ code, text }) => [code, text]), [['diceranto/symbols', '1 star']]);
  assert.deepEqual(valuesOf(rollWith('2d[star, moon]', [1, 1])), [[{ symbol: 'star', count: 2 }]]);
  assert.deepEqual(valuesOf(rollWith('$"{1d6} gold"', [4])), ['4 gold']);
});

test('a comment is the free text of the roll', () => {
  const result = rollWith('1d6 // for the door', [4]);
  assert.equal(result.comment, 'for the door');
  assert.equal(result.total, 4);
  assert.equal(rollWith('1d6 /* a door */', [4]).comment, null);
  assert.equal(rollWith('1d6 /* a door */ // or a wall', [4]).comment, 'or a wall');
});

test('saved formulas, of this notation and of others', () => {
  assert.equal(rollWith('atk() + atk()', [5, 6]).total, 17);
  assert.equal(rollWith('hero.atk + 1', [5]).total, 7);
  assert.equal(rollWith('turn.damage', [5, 3, 4]).total, 7);
  assert.equal(engine.roll('atk.max').total, 23);
  assert.equal(rollWith('other + 1', [2, 3]).total, 7);
  assert.equal(rollWith('mixed + other', [2, 3, 1, 1]).total, 15);
  assert.equal(codeOf('atk + atk'), 'diceranto/definitionUsedTwice');
  assert.equal(codeOf('loop'), 'diceranto/limit');
  assert.equal(codeOf('lost'), 'diceranto/unknownName');
  assert.equal(codeOf('nobody'), 'diceranto/unknownName');
});

test('tables, of the formula and of the saved formulas inside it', () => {
  assert.equal(rollWith('[[Loot]] + 1', [2]).total, 6);
  assert.deepEqual(valuesOf(rollWith('2 # [[Loot]]', [1, 4])), [4, 7]);
  assert.equal(rollWith('loot', [10, 2]).total, 18);
  assert.equal(rollWith('chest * 2', [10, 2]).total, 38);
  assert.deepEqual(valuesOf(rollWith('x = pair; x', [2, 1])), [5, 1]);
  assert.equal(codeOf('pair.a'), 'diceranto/savedInPath');
  assert.deepEqual(valuesOf(rollWith('[[Text]]', [])), ['gold']);
  assert.deepEqual(valuesOf(rollWith('[[Words]]', [])), ['2d6 goblins']);
  assert.deepEqual(valuesOf(rollWith('[[Lines]]', [3])), [3, 2]);
  assert.equal(codeOf('[[Text]] + 1'), 'diceranto/textAsNumber');
  assert.equal(codeOf('[[Nothing]]'), 'tableNotLoaded');
});

test('the program can give its names and tables later', async () => {
  const later = createEngine({ notation: [diceranto, rpgdiceroller] });
  const options = { random: () => 0.5, resolve: async (name: string) => NAMES[name], table: async (name: string) => ({ pick: () => ({ text: TABLES[name]! }) }) };
  for (const formula of ['chest + other + str', 'x = pair; x', 'turn.damage', 'mixed']) {
    assert.deepEqual(valuesOf(await later.rollAsync(formula, options)), valuesOf(engine.roll(formula, { random: () => 0.5 })), formula);
  }
});

test('a number of the program that changes keeps the dice', () => {
  const values = (str: number) => ({ resolve: () => str });
  const first = engine.roll('3d6! + str', { ...values(1), random: random.sequence([0.99, 0.2, 0.3, 0.5]) });
  const again = engine.roll(engine.edit(first), { ...values(4), random: () => assert.fail('a die was thrown') });
  assert.equal(again.total, first.total! + 3);
  assert.deepEqual(shown(again), shown(first));
});

test('a part that is added keeps the dice before it, and is never a piece of the other part', () => {
  const add = (formula: string, part: string, faces: readonly number[]): Outcome => {
    const first = engine.roll(formula, { random: () => 0.5 });
    return rollWith([...engine.edit(first), { op: '+', text: part }], faces);
  };
  const more = add('4d6kh3 + str', '1d4', [3]);
  assert.equal(more.total, 12 + 3 + 3);
  assert.deepEqual(more.dice.map(({ reused }) => reused), [true, true, true, true, false]);
  assert.deepEqual(add('other', '1d4', [3]).dice.map(({ reused }) => reused), [true, true, false]);
  // With a table, all of it is thrown again. The row takes a random number.
  const tables = engineWith({ table: () => ({ pick: (next) => (next(), { text: '1d4' }) }) });
  const loot = tables.edit(tables.roll('2d6 + [[Loot]]'));
  assert.deepEqual(tables.roll([...loot, { op: '+', text: '1d4' }]).dice.map(({ reused }) => reused), [false, false, false, false]);
  assert.deepEqual(tables.roll(loot).dice.map(({ reused }) => reused), [true, true, true]);
  const lines = add('3 # 1d6', '1d4', [1, 2, 3]);
  assert.equal(lines.formula, '(3 # 1d6)+1d4');
  assert.deepEqual(valuesOf(lines), [5, 6, 7]);
  const joined = (...texts: string[]): string => engine.roll(texts.map((text) => ({ op: '+' as const, text }))).formula;
  assert.equal(joined('1d4', '3 # 1d6'), '1d4+(3 # 1d6)');
  for (const closed of ['1d20 > 10', '1 > 0 ? 5 : 1', 'str ?? 1', 'not 1', '1 or 0', '1d6 in 2..5', '1..3', '1d6 switch { 1: 1, else: 5 }', '-2 + 1d6 > 3']) {
    assert.equal(joined(closed, '1'), `(${closed})+1`);
    assert.equal(joined('1', closed), `1+(${closed})`);
  }
  for (const open of ['2 * 3 - 1', '2 ^ 2 / 4 % 3', '-1d6', 'atk', '[1d6, 2d6]', 'x = 1d6; x']) assert.equal(joined(open, '1'), `${open}+1`);
  const check = engine.tryRoll([{ op: '+', text: '1d20 + 5 vs 15' }, { op: '+', text: '1d4' }]);
  assert.ok(!check.ok && check.error.code === 'diceranto/checkAsNumber');
  // Alone, it is as it was written.
  const [part] = engine.edit(rollWith('-2 + 1d20 vs 15', [18]));
  const again = engine.roll([part!], { random: () => assert.fail('a die was thrown') });
  assert.deepEqual([again.total, again.notes[0]!.code], [16, 'diceranto/checkPassed']);
});

test('preview does not say how many dice a name of the program gives', () => {
  const parts = engine.edit(engine.roll('3d6 + str', { random: () => 0.5 }));
  assert.deepEqual(engine.preview(parts).map(({ dice, unknown }) => [dice.map(({ state }) => state), unknown]), [[['kept', 'kept', 'kept'], false]]);
  assert.equal(engine.preview([{ op: '+', text: '(rank)d6' }])[0]!.unknown, true);
});

test('a long chain of saved formulas is not one that is inside itself', () => {
  const chain = (last: string, length: number) => (name: string) => (Number(name.slice(1)) < length ? own(`a${Number(name.slice(1)) + 1} + 1`) : own(last));
  // The roller rolls these, and the engine the ones that end in a table.
  assert.equal(engineWith({ resolve: chain('1d6', 15) }).roll('a1', { random: () => 0.5 }).total, 18);
  assert.equal(engineWith({ resolve: chain('[[Text]]', 15) }).tryRoll('a1').ok, false);
  assert.equal(errorOf('a1', { resolve: chain('[[Text]]', 15) }).code, 'namesTooDeep');
  assert.equal(errorOf('loop', { resolve: () => own('loop + [[Text]]') }).code, 'selfRef');
});

test('the average is the one of `.avg`', () => {
  assert.equal(engine.roll('2d6 + str', { average: true }).total, 10);
  assert.equal(engine.tryRoll('4d6kh3', { average: true }).ok, false);
  assert.equal(rollAlone('2d6 + 3', { average: true, random: () => assert.fail('a die was thrown') }).lines[0]!.total, 10);
});

test('an error has the code, the place and the repairs of this package', () => {
  const error = errorOf('4d6 kh3');
  assert.equal(error.code, 'diceranto/spaceBeforeAlias');
  assert.deepEqual(error.detail.vars, { part: 'kh3', start: 3, end: 7, write: ['4d6kh3'] });
  assert.equal(engine.check('4d6 kh3').ok, false);
  assert.equal(codeOf('1 / 0'), 'diceranto/divisionByZero');
  assert.equal(codeOf(' '), 'empty');
  // What depends on the names is known only in a roll.
  assert.equal(engine.check('atk + atk').ok, true);
});

test('the errors of the program pass as they are', () => {
  const broken = { resolve: () => { throw new RangeError('no sheet'); } };
  assert.throws(() => engineWith(broken).roll('str'), RangeError);
  assert.equal(errorOf('str', { resolve: () => ({ error: 'No sheet.' }) }).code, 'savedFormula');
});

test('the limits of the engine hold', () => {
  assert.equal(codeOf('99999d6'), 'diceranto/limit');
  assert.equal(errorOf('20d6', { limits: { dice: 10 } }).code, 'diceranto/limit');
  assert.equal(errorOf('5 # 1d6', { limits: { results: 4 } }).code, 'diceranto/limit');
});

test('every formula of the specification gives a result or an error with a code', () => {
  const formulas: string[] = inColumn('Formula', 'Write', 'It is the same as', 'Refused').map(({ formula }: { formula: string }) => formula);
  assert.ok(formulas.length > 400);
  const codes = new Set<string>(ERROR_CODES.map((code) => `diceranto/${code}`));
  let rolled = 0;
  for (const formula of formulas) {
    for (const seed of [1, 2, 3]) {
      const result = engine.tryRoll(formula, { random: random.seeded(seed) });
      if (result.ok) rolled++;
      else assert.ok(codes.has(result.error.code) || ['diceranto/savedInPath', 'empty', 'tableNotLoaded', 'tooLong'].includes(result.error.code), `\`${formula}\`: ${result.error.code}`);
    }
  }
  assert.ok(rolled > 300, `only ${rolled} rolls`);
});
