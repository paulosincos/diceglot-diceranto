/** The roller, with dice that are given: the examples of the specification, and results worked out by hand. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DicerantoError, FUNCTIONS, roll } from '../src/index.ts';
import type { Roll, RolledLine, RollOptions } from '../src/index.ts';
// @ts-expect-error A module of plain JavaScript.
import { all, formulasOf, inColumn } from './tables.mjs';

/** Rolls with these dice, that have to be all used. */
function rollWith(formula: string, dice: readonly number[], options: RollOptions = {}): Roll {
  let at = 0;
  const result = roll(formula, { ...options, throwDice: (sides) => sides.map(() => dice[at++]!) });
  assert.equal(at, dice.length, `\`${formula}\` used ${at} dice`);
  assert.equal(result.thrown, dice.length);
  return result;
}
const keptOf = ({ lines }: Roll): RolledLine[] => lines.filter(({ kept }) => kept);
const totalsOf = (result: Roll): (number | null)[] => keptOf(result).map(({ total }) => total);
const only = (result: Roll): RolledLine => {
  assert.equal(result.lines.length, 1);
  return result.lines[0]!;
};
function codeOf(formula: string, dice: readonly number[] = [], options: RollOptions = {}): string {
  let at = 0;
  try {
    roll(formula, { ...options, throwDice: (sides) => sides.map(() => dice[at++] ?? 1) });
  } catch (error) {
    assert.ok(error instanceof DicerantoError, `\`${formula}\`: ${String(error)}`);
    const { start, end } = error.errors[0]!;
    assert.ok(start >= 0 && start <= end && end <= formula.length);
    return error.code;
  }
  return 'none';
}

test('the examples of the specification give their results', () => {
  const rows = all.filter(({ cells }: { cells: Record<string, string> }) => cells.Dice !== undefined && cells.Result !== undefined);
  assert.ok(rows.length >= 25);
  for (const { cells } of rows) {
    const [formula] = formulasOf(cells.Formula);
    const dice = cells.Dice === 'none' ? [] : cells.Dice.split(',').map(Number);
    const wanted = /^-?[\d.]+(?:, -?[\d.]+)*/.exec(cells.Result)![0].split(',').map(Number);
    const result = rollWith(formula, dice);
    assert.deepEqual(totalsOf(result), wanted, formula);
    const note = /with the note "(.+)"/.exec(cells.Result);
    if (note) assert.deepEqual(only(result).notes, [note[1]]);
  }
});

const ROLLS: Record<string, [formula: string, dice: number[], ...totals: (number | null)[]][]> = {
  'choosing dice': [
    ['2d20kl', [5, 3], 3], ['3d20km', [5, 9, 1], 5], ['4d20km', [1, 2, 3, 4], 2], ['4d20km2', [1, 2, 3, 4], 5], ['4d6k>3', [3, 4, 5, 1], 9],
    ['4d6dh', [3, 6, 1, 4], 8], ['4d6.drop(< 2)', [1, 2, 3, 1], 5], ['2d6kh5', [2, 3], 5], ['2d6dl5', [2, 3], 0], ['keepHighest(4d6, amount: 3)', [3, 6, 1, 4], 13],
    ['4d6.keep(== 3)', [3, 3, 1, 4], 6], ['4d6k3', [3, 6, 1, 4], 13], ['4d6kh(1d4)', [3, 6, 1, 4, 2], 10], ['0d6', [], 0],
  ],
  'explosions': [
    ['3d6!>=5', [5, 1, 6, 2, 3], 17], ['2d8.explode(8, limit: 1)', [8, 8, 3], 19], ['2d6.explode(times: 1)', [6, 6, 6, 1], 19], ['1d6.explode(into: d8)', [6, 8, 2], 16],
    ['1d6!!', [6, 6, 1], 13], ['1d6!p', [6, 6, 1], 11], ['1d6!!p', [6, 6, 1], 11], ['1d6!o', [6, 6], 12], ['3d6!(3, 6)', [3, 1, 6, 6, 2, 3, 4], 25], ['3d6!4..6', [3, 4, 1, 2], 10],
    ['2d6!(highest)', [4, 2, 4, 1], 11], ['1d6.explode(penetrate: 2)', [6, 6, 5], 13], ['4dF!(-1)', [1, 2, 2, 3, 3], 1], ['3d6!>=(1d6)', [2, 5, 1, 5, 3], 11],
  ],
  'new rolls': [
    ['2d6r1', [1, 4, 1, 3], 7], ['4d6r(1, 2)', [1, 2, 3, 4, 2, 5, 6], 18], ['2d6ro<3', [1, 2, 1, 2], 3], ['reroll(4d6, 2d8, on: 1, times: 2)', [1, 2, 3, 4, 1, 5, 1, 6, 1], 21],
    ['4d6u', [3, 3, 3, 1, 1, 3, 2, 4], 10], ['4d6uo', [3, 3, 3, 1, 1, 3, 5], 12], ['4d6.rerollRepeated(1..3)', [2, 2, 5, 5, 4], 16], ['2d[2, 4]r', [1, 2, 2], 8],
    ['3d6.reroll(first, times: 1)', [2, 3, 4, 5, 6, 1], 12],
  ],
  'changing dice': [
    ['4d6mi2', [1, 1, 3, 6], 13], ['4d6ma5', [6, 6, 1, 2], 13], ['5d6.add(1)', [1, 2, 3, 4, 5], 20], ['add(5d6, value: -1)', [1, 2, 3, 4, 5], 10], ['2d6.add(1d4)', [1, 2, 3], 9],
    ['4d6.replace(1, to: 6)', [1, 1, 2, 3], 17], ['4d6.map(x => min(x + 1, 6))', [6, 5, 1, 1], 16], ['4d6.map(x => x == x.faces ? x * 2 : x)', [6, 1, 6, 2], 27],
    ['3d6.map(x => x.index)', [6, 6, 6], 6], ['up(x) = x + 1; 2d6.map(up)', [1, 2], 5], ['4d6kh2.map(x => x * 10)', [1, 2, 3, 4], 70], ['(3 # 1d6).map(x => x * 2)', [1, 2, 3], 2, 4, 6],
  ],
  'counting': [
    ['6d10.count(8, 10)', [8, 10, 9, 1, 8, 2], 3], ['(4d6k>3).size', [4, 5, 1, 2], 2], ['4d6.all(>= 3)', [3, 3, 3, 2], 0], ['4d6.any(6)', [1, 6, 1, 1], 1],
    ['3d[a, b]c("a")', [1, 2, 1], 2], ['3d[a, a+b]c("b")', [1, 2, 2], 2], ['count(6d6, highest)', [5, 5, 1, 2, 3, 4], 2], ['count(5d6, even, fail: odd)', [1, 2, 3, 4, 6], 1],
    ['3d10c(1, 2)f(1)', [1, 2, 5], 1], ['0d6.all(1)', [], 1], ['0d6.any(1)', [], 0], ['(3 # 1d20 + 5)c>=15', [10, 9, 20], 2], ['r = (2, 5); 4d6.count(r)', [2, 5, 5, 1], 3],
  ],
  'marks': [
    ['atk = 1d20crit20 + 5; atk.isCritical ? 4d6 : 2d6', [20, 1, 2, 3, 4], 10], ['atk = 1d20crit20 + 5; atk.isCritical ? 4d6 : 2d6', [19, 1, 2], 3],
    ['2d20crit20kl.isCritical', [20, 3], 0], ['2d20fumble1.isFumble', [20, 1], 1], ['atk = max(1d20crit20, 1d20crit20); atk.isCritical', [20, 20], 1], ['sum(1d20crit20).isCritical', [20], 0],
    ['x = 1d20crit20 + 1; adv(1d6) + x.isCritical', [20, 1, 2], 3],
  ],
  'summing up': [
    ['sum(4d6, 3d8)', [1, 2, 3, 4, 5, 6, 7], 28], ['max(1d6, 1d8, 3)', [2, 1], 3], ['max([4d6, 2d8])', [1, 2, 3, 4, 8, 5], 8], ['max((4d6, 2d8))', [1, 2, 3, 4, 8, 5], 13],
    ['median(3 # 1d6)', [5, 1, 3], 3], ['median(1, 4)', [], 2.5], ['min(4, 2)', [], 2], ['hypot(3, 4)', [], 5], ['sum(2 # (1d6, 1d8))', [1, 2, 3, 4], 10], ['max(2d6kh, 3)', [2, 5], 5],
  ],
  'rolling again': [
    ['repeat(2, 4d6kh3)', [1, 2, 3, 4, 5, 6, 1, 2], 9, 13], ['until(2d6, > 4)', [1, 1, 2, 1, 3, 4], 7], ['until(1d6, on: 6).tries', [1, 2, 6], 3], ['adv(1d20) + 5', [3, 12], 17], ['dis(1d20)', [3, 12], 3],
    ['adv(1d20 + 5, 1d20 + 3)', [1, 2, 3, 4], 7, 7], ['until(1d[yes, no], on: "no").tries', [1, 1, 2], 3], ['0 # 1d6', []],
  ],
  'lists': [
    ['each(3d6)', [1, 2, 3], 1, 2, 3], ['p = 4d6sd; p.at(1) + p.at(-1)', [2, 5, 3, 1], 6], ['p = 4d6; p.at(9) ?? 7', [1, 1, 1, 1], 7], ['p = [d6, d8, d10]sd; p.at(3).faces', [6, 7, 1], 10],
    ['r = 3 # 1d6; r.first + r.last', [1, 2, 4], 5], ['(5 # 1d6).slice(2..4)', [1, 2, 3, 4, 5], 2, 3, 4], ['(5 # 1d6).slice(-2..-1)', [1, 2, 3, 4, 5], 4, 5], ['5d6.slice((1, -1))', [1, 2, 3, 4, 5], 6],
    ['(5 # 1d6).reverse', [1, 2, 3, 4, 5], 5, 4, 3, 2, 1], ['a = 4d6; a.except(6)', [6, 1, 2, 6], 3], ['(1..4).reduce((a, b) => a * b)', [], 24], ['(3 # 1d6)sa', [3, 1, 2], 1, 2, 3], ['(0 # 1d6).first ?? 9', [], 9],
    ['keepHighest(3 # 2d6)', [1, 1, 6, 6, 2, 2], 12], ['keepHighest([3 # 2d6])', [1, 1, 6, 5, 2, 2], 6],
  ],
  'mathematics': [
    ['round(2.5)', [], 3], ['round(-2.5)', [], -2], ['round(7 / 3, digits: 1)', [], 2.3], ['round(1.005, digits: 2)', [], 1.01], ['floor(7 / 2, 9 / 2)', [], 3, 4], ['-7 % 3', [], 2], ['0.3 % 0.1', [], 0],
    ['floor(0.3 / 0.1)', [], 3], ['trunc(-7 / 2)', [], -3], ['0.1 + 0.2 == 0.3', [], 1], ['pow(2, 10)', [], 1024], ['2^3^2', [], 512], ['-2^2', [], -4], ['sign(-3) + abs(-3)', [], 2], ['7 / 2', [], 3.5],
    ['1 > 2 or 3', [], 1], ['not 0', [], 1], ['2.5 in 2..5', [], 1], ['3 in (1, 3)', [], 1], ['"A" == "a"', [], 1], ['1.5..4', [], 2, 3, 4],
  ],
  'parallel lines': [
    ['r = 2 # (attack: 1d20 + 5, damage: 2d6 + 3); r.attack', [10, 1, 2, 15, 3, 4], 15, 20], ['r = (attack: 1d20 + 5, damage: 2d6 + 3); r.attack', [10, 1, 2], 15], ['(2 # (1d6, 1d8)) + 1', [1, 2, 3, 4], 2, 3, 4, 5],
    ['x = 3 # 1d20; y = x >= 10 ? x : 0; sum(y)', [12, 4, 10], 22], ['a = 3 # 1d20; a == max(a)', [3, 9, 9], 0, 1, 1], ['b = { r = (1, 2); r + 1 }; b', [], 2, 3], ['h = 1d6 > 3; h ? (1, 2) : 3', [5], 1, 2],
    ['(1..3)d6', [1, 2, 3, 4, 5, 6], 1, 5, 15], ['(4d6, 3d8)kh1 + 1d4', [1, 1, 1, 1, 8, 8, 8, 2], 26], ['atk = 2 # 1d20 + 5 vs 15; sum(atk.passed)', [10, 9], 1], ['x() = (1d6, 1d8); x + 1', [1, 2], 2, 3],
    ['hit = (1, 0); hit and 1d6 > 3', [5], 1, 0], ['f(n) = (n, n + 1); f((1, 5))', [], 1, 2, 5, 6], ['r = 2 # 1d6; r.floor', [1, 2], 1, 2], ['(1, 2)[fire]', [], 1, 2],
  ],
  'definitions': [
    ['f(n) = n < 1 ? 0 : 1d6 + f(n - 1); f(3)', [1, 2, 3], 6], ['best([s], n: 1) = s.kh(n); best(2d6, 1d8, n: 2)', [1, 5, 7], 12], ['twice(b()) = b() + b(); twice(1d6)', [2, 3], 5], ['f(n) = n + 1; f(1, 2)', [], 2, 3],
    ['x = 1; f() = x; { x = 2; f() + x }', [], 3], ['f(a, b: a + 1) = a * b; f(2)', [], 6], ['x() = 1d6; 3 # x', [1, 2, 3], 1, 2, 3], ['adv(n) = n; adv(4)', [], 4],
    ['x() = 2d6 - 1d4 * 2; (x.max, x.min, x.avg)', [], 10, -6, 2], ['x() = 4d6kh3; (x.max, x.min)', [], 18, 3], ['x() = d[1, 5:3] + 2d8; x.avg', [], 13], ['x() = [2d6, 1d8]mi2; x.min', [], 6], ['n = 3; x() = (n)d6; x.max', [], 18],
  ],
  'checks': [
    ['c = 1d20 + 5 vs 15; c.margin', [12], 2], ['c = 1d100 vs <= 50; c.margin', [30], 20], ['(1d20 + 5 vs 10 step 5).steps', [17], 2], ['(1d20 vs 10 step 5).steps', [3], -1], ['1d20 vs 10 ? 1 : 0', [10], 1],
    ['kh((1d20 vs 15, 1d20 vs 5))', [10, 12], 12], ['adv(1d20 + 5 vs 15).passed', [3, 10], 1],
  ],
  'faces': [
    ['d[1, 2, 3:2]', [4], 3], ['d[3..5]', [2], 4], ['d[1..3:2, 9]', [7], 9], ['4dF', [1, 2, 3, 3], 1], ['1d%', [100], 100], ['(1d4)d(2 * 3)', [2, 6, 5], 11], ['n = 4; d[(n), 6]', [1], 4], ['d[1:0, 2]', [1], 2], ['1d1', [1], 1],
    ['3d[heads, tails]', [1, 2, 1], null], ['2d[star, 3]', [1, 2], 3], ['3d[heads, tails] + 1', [1, 2, 1], 1],
  ],
  'cases': [
    ['1d[yes, no] switch { "yes": 1, else: 0 }', [1], 1], ['1d6 switch { even: 10, else: 20 }', [3], 20], ['x = 1d6; x switch { > 3: 1d4, else: 1d8 }', [5, 2], 2], ['3 switch { 1..2: 1, 3..4: 2, else: 3 }', [], 2],
  ],
};

for (const [name, rolls] of Object.entries(ROLLS)) {
  test(name, () => {
    for (const [formula, dice, ...totals] of rolls) assert.deepEqual(totalsOf(rollWith(formula, dice)), totals, `\`${formula}\` with ${dice.join(', ')}`);
  });
}

test('every function of the core has a result here, and the others say that they are not here', () => {
  const formulas = [...Object.values(ROLLS).flat().map(([formula]) => formula), ...inColumn('Formula').map(({ formula }: { formula: string }) => formula)].join('\n');
  const aliases: Record<string, RegExp> = {
    explodeOnce: /!o/, compound: /!!/, penetrate: /!p/, compoundPenetrate: /!!p/, rerollOnce: /ro/, rerollRepeatedOnce: /uo/, dropHighest: /dh/, dropLowest: /dl/, keepLowest: /kl/, keepMiddle: /km/,
    atMost: /ma5/, atLeast: /mi2/, critical: /crit/, fumble: /fumble1/, sortUp: /sa/, sortDown: /sd/,
  };
  // The three that are another one with `times: 1`, and what only calls JavaScript.
  const same = /^(compoundOnce|penetrateOnce|compoundPenetrateOnce|sqrt|cbrt|exp|log2?|log10|sin|cos|tan|asin|acos|atan2?|ceil)$/;
  for (const { name, stage } of FUNCTIONS) {
    if (stage === 'core') assert.ok(same.test(name) || aliases[name]?.test(formulas) || formulas.includes(`${name}(`) || formulas.includes(`.${name}`), name);
    else assert.equal(codeOf(`${name}(1d6)`), 'functionNotHere', name);
  }
  for (const [formula, total] of [['compoundOnce(1d6)', 12], ['penetrateOnce(1d6)', 11], ['compoundPenetrateOnce(1d6)', 11]] as const) assert.deepEqual(totalsOf(rollWith(formula, [6, 6])), [total]);
  for (const [formula, value] of [['sqrt(16)', 4], ['cbrt(27)', 3], ['exp(0)', 1], ['log(1)', 0], ['log2(8)', 3], ['log10(100)', 2], ['sin(0)', 0], ['cos(0)', 1], ['tan(0)', 0], ['asin(0)', 0], ['acos(1)', 0], ['atan(0)', 0], ['atan2(0, 1)', 0], ['ceil(1.2)', 2]] as const) {
    assert.deepEqual(totalsOf(rollWith(formula, [])), [value], formula);
  }
});

test('a definition with an error is refused before anything rolls', () => {
  let rolled = false;
  const throwDice = (sides: readonly number[]): number[] => sides.map(() => {
    rolled = true;
    return 1;
  });
  for (const formula of ['1d6 + nothere', '1d6; 1d6', 'x = 1d6; 5d6.pick(2)', '1d6 + [[nothere]]', '1d6 + saved']) {
    assert.throws(() => roll(formula, { throwDice, value: (name) => (name === 'saved' ? { formula: '1d6 +' } : undefined) }), DicerantoError);
  }
  assert.equal(rolled, false);
});

test('what only the roll shows has its code', () => {
  for (const [formula, dice, code] of [
    ['x = 1d6; (x - 3)d6', [1], 'negativeAmount'], ['x = 1d6; (x / 2)d6', [1], 'notWhole'], ['x = 1d6; 1d(x - 1)', [1], 'noFaces'], ['x = 1d6; 1 / (x - 1)', [1], 'divisionByZero'], ['x = 1d6; 1 % (x - 1)', [1], 'divisionByZero'],
    ['x = 1d6; sqrt(x - 2)', [1], 'notANumber'], ['x = 1d6; r = 1..x; (1, 2, 3) + r', [2], 'differentSizes'], ['x = 1d6; 3..x', [1], 'rangeBackwards'], ['f(n) = n.kh; f(3)', [], 'calculationAsDice'],
    ['f(n) = max(n); f(4d6)', [], 'looseOrTotal'], ['f(n) = n + 1; f("a")', [], 'textAsNumber'], ['f(n) = n + 1; f(1d20 vs 3)', [], 'checkAsNumber'], ['f(n) = n ? 1 : 2; f("a")', [], 'notACondition'],
    ['p = 1d6; p.at(2) + 1', [], 'nothingThere'], ['f(n) = adv(n); f(1d20)', [], 'alreadyRolled'], ['f(n) = 5 in n; f(4d6)', [], 'listAfterIn'], ['f([s]) = (s)!; f(1d6 + 1, 1d6)', [], 'onlyForDice'],
    ['f(b()) = b.max; f(3d6!)', [], 'cannotAsk'], ['f(n) = n.max; f(3d6)', [], 'questionToRolled'], ['(3 # 1d6).count(first)', [], 'onlyForDice'], ['until(1d6, highest)', [], 'onlyForDice'],
    ['f(n) = n.nothere; f(1)', [], 'unknownMember'], ['3 # 1d6 + ((1d6 > 0) ? (1, 2) : 3)', [], 'lateResults'], ['1d6.explode(into: 1d6 + 1)', [6], 'onlyForDice'], ['explode(3 # 1d6)', [6, 6, 6], 'onlyForDice'],
    ['1d[a, b]r', [], 'impossibleCondition'], ['4d6.add(>= 3)', [], 'unexpected'], ['1d6 in ((2..5)..5)', [], 'lineWithLines'], ['4d6.map(3)', [], 'unexpected'], ['f(n) = n; f(x => x)', [], 'unexpected'], ['x = 3; 4d6.map(x)', [], 'unknownFunction'],
  ] as const) {
    assert.equal(codeOf(formula, dice), code, `\`${formula}\``);
  }
});

test('a number that was calculated can be too high for the dice, and then nothing passes', () => {
  assert.deepEqual(totalsOf(rollWith('x = 1d8; 3d6!>=(x)', [8, 6, 6, 6])), [18]);
});

test('a result has the dice, with what happened to them', () => {
  const { dice } = only(rollWith('2d6!dl1 + 1d4r1 - 5', [6, 2, 1, 1, 3]));
  assert.deepEqual(dice.map(({ id, faces, value, kept, exploded, from }) => [id, faces, value, kept, exploded, from]), [
    [1, 6, 6, true, true, null], [2, 6, 2, true, false, null], [3, 6, 1, false, false, 1], [4, 4, 3, true, false, null],
  ]);
  assert.deepEqual(dice[3]!.falls.map(({ value, counts }) => [value, counts]), [[1, false], [3, true]]);
  assert.deepEqual([dice[3]!.start, dice[3]!.end], [10, 13]);
  assert.deepEqual(only(rollWith('1d6!!', [6, 2])).dice.map(({ value, falls }) => [value, falls.length]), [[8, 2]]);
});

test('a die is there once, and is kept when one of its uses keeps it', () => {
  const twice = only(rollWith('p = 3d6; p.kh + p.kl', [1, 3, 6]));
  assert.deepEqual(twice.dice.map(({ value, kept }) => [value, kept]), [[1, true], [3, false], [6, true]]);
  assert.equal(only(rollWith('x = 1d6; x + x', [4])).dice.length, 1);
  assert.deepEqual(only(rollWith('max(1d20, 1d8)', [3, 7])).dice.map(({ faces }) => faces), [8]);
  assert.equal(only(rollWith('1d20 > 3', [4])).dice.length, 0);
  assert.equal(only(rollWith('sum(3d6)', [1, 2, 3])).dice.length, 3);
});

test('a result has its title, names, labels, notes, symbols and checks', () => {
  const named = rollWith('Attack: (hit: 1d20 + 5, damage: 2d6[fire])', [10, 1, 2]);
  assert.equal(named.title, 'Attack');
  assert.deepEqual(named.lines.map(({ place, names, total }) => [place, names, total]), [[[1], ['hit'], 15], [[2], ['damage'], 3]]);
  assert.deepEqual(named.lines[1]!.dice.map(({ labels }) => labels), [['fire'], ['fire']]);
  assert.deepEqual(rollWith('2 # (a: 1, b: 2)', []).lines.map(({ place, names }) => [place, names]), [[[1, 1], ['a']], [[1, 2], ['b']], [[2, 1], ['a']], [[2, 2], ['b']]]);
  assert.deepEqual(rollWith('(2d6, 1d8)kh', [1, 2, 8]).lines.map(({ total, kept }) => [total, kept]), [[3, false], [8, true]]);
  assert.deepEqual(only(rollWith('x = (1d6).note("a"); x + (1d6).note("b") + x', [1, 2])).notes, ['a', 'b']);
  assert.equal(only(rollWith('x = (1d6).note("a"); $"{x.note}: {x} of {1 / 4}"', [3])).text, 'a: 3 of 0.25');
  assert.equal(only(rollWith('$"{3d[star, 1]}"', [1, 1, 2])).text, '1, 2 star');
  assert.deepEqual(only(rollWith('3d[star*2, Star + moon, 0]', [1, 2, 3])).symbols, [{ symbol: 'star', times: 3 }, { symbol: 'moon', times: 1 }]);
  assert.deepEqual(only(rollWith('1d20 + 5 vs 15 step 5', [20])).check, { operator: '>=', target: 15, passed: true, margin: 10, steps: 2 });
  assert.deepEqual([only(rollWith('(1, 2).at(9)', [])).total, only(rollWith('"a"', [])).text], [null, 'a']);
});

test('a random number gives the face of the specification, one for each die', () => {
  const numbers = [0, 0.5, 0.999999, 0.3, 0.75];
  let at = 0;
  const result = roll('3d6 + 1d1 + d[1, 2, 3:2]', { random: () => numbers[at++]! });
  assert.deepEqual(result.lines[0]!.dice.map(({ value }) => value), [1, 4, 6, 1, 3]);
  assert.equal(at, 5);
});

test('dice that fall at the same time are asked together', () => {
  const asked: number[][] = [];
  const dice = [6, 1, 6, 6, 2, 3, 4];
  roll('3d6! + 1d4', { throwDice: (sides) => sides.map((_, i) => (i === 0 ? asked.push([...sides]) : 0, dice.shift()!)) });
  assert.deepEqual(asked, [[6, 6, 6], [6, 6], [6], [4]]);
  assert.throws(() => roll('1d6', { throwDice: () => [7] }), RangeError);
});

test('a program gives values, saved formulas and tables', () => {
  const options: RollOptions = {
    value: (name) => ({ str: 3, 'hp.max': 20, attack: { formula: '1d20 + str' }, 'hero.attack': { formula: '1d8 + 1' }, pair: { formula: '(a: 1, b: 2)' }, itself: { formula: 'itself + 1' }, wrong: { formula: '1d6 / 0' }, late: { formula: 'x = 1d6; 1 / (x - 1)' } })[name.toLowerCase()],
    table: (name) => (name === 'Loot' ? { sides: 3, cell: (side) => ['gold', 7, { formula: '1d4 + str' }][side - 1]! } : undefined),
  };
  assert.deepEqual(totalsOf(rollWith('1d6 + Str + hp.max', [2], options)), [25]);
  assert.equal(codeOf('attack + attack', [], options), 'definitionUsedTwice');
  assert.deepEqual(totalsOf(rollWith('attack() + attack()', [1, 2], options)), [9]);
  assert.deepEqual(totalsOf(rollWith('hero.attack() + hero.attack()', [1, 2], options)), [5]);
  assert.deepEqual(totalsOf(rollWith('x() = hero.attack + str; (hero.attack.max, x.min, attack())', [4], options)), [9, 5, 7]);
  assert.deepEqual(totalsOf(rollWith('2 # hero.attack', [1, 2], options)), [2, 3]);
  assert.deepEqual(totalsOf(rollWith('attack()', [1], options)), [4]);
  assert.deepEqual(totalsOf(rollWith('attack.max', [], options)), [23]);
  assert.deepEqual(totalsOf(rollWith('str = 1; str + @str', [], options)), [4]);
  assert.deepEqual(totalsOf(rollWith('hp = (max: 1, b: 2); hp.max', [], options)), [1]);
  assert.deepEqual(totalsOf(rollWith('pair + 1', [], options)), [2, 3]);
  assert.deepEqual(totalsOf(rollWith('pair.b', [], options)), [2]);
  assert.equal(only(rollWith('[[Loot]]', [1], options)).text, 'gold');
  assert.deepEqual(totalsOf(rollWith('[[Loot]] + 1', [3, 4], options)), [8]);
  assert.equal(codeOf('itself', [], options), 'limit');
  assert.equal(codeOf('1 + nothere', [], options), 'unknownName');
  for (const formula of ['2 + wrong', '2 + late']) {
    assert.throws(() => roll(formula, { ...options, throwDice: () => [1] }), (error) => error instanceof DicerantoError && error.code === 'divisionByZero' && error.errors[0]!.start === 4);
  }
});

test('each limit stops the roll, and a program can lower it', () => {
  for (const formula of [
    '1d1!', '10000d6 + 1d6', '1d1000000001', '1..101', '10 # 11 # 1', 'until(1d6, > 6)', 'f(n) = f(n + 1); f(1)', 'f(n) = n < 2 ? 1 : f(n - 1) + f(n - 2); f(60)', 'p = 5000d6; p.map(x => p.kh(1))',
    `a = "xxxxxxxxxx"; ${'b'.repeat(1)} = $"{a}{a}{a}{a}{a}{a}{a}{a}{a}{a}"; $"{b}{b}{b}{b}{b}{b}{b}{b}{b}{b}{a}"`, `f(n) = n < 1 ? 0 : ${'{ '.repeat(45)}f(n - 1)${' }'.repeat(45)}; f(98)`,
  ]) {
    assert.equal(codeOf(formula), 'limit', formula);
  }
  const lower = (formula: string, limits: RollOptions['limits']): string => codeOf(formula, [], { limits });
  assert.equal(lower('5d6', { dice: 4 }), 'limit');
  assert.equal(lower('5d6', { dice: 5 }), 'none');
  assert.equal(lower('1d20', { faces: 12 }), 'limit');
  assert.equal(lower('3 # 1', { lines: 2 }), 'limit');
  assert.equal(lower('10001d6', { dice: 99999 }), 'limit');
});

test('a formula never takes long, and never stops the program', () => {
  const times = (text: string, n: number): string => text.repeat(n);
  for (const formula of [
    `a0 = 1d6; ${Array.from({ length: 45 }, (_, i) => `a${i + 1} = a${i} + a${i}; `).join('')}a45`, `f(n) = n < 1 ? 0 : ${times('floor(1 + ', 44)}f(n - 1)${times(')', 44)}; f(99)`,
    `${times('not ', 240)}1`, `${times('1+', 499)}1`, `${times('0?1:', 249)}1`, `x = 3 # 1d6; x${times('.each', 190)}`, `g(b()) = b() + b(); ${times('g(', 45)}1${times(')', 45)}`, `${times('adv(', 45)}1d6${times(')', 45)}`,
    'p = 9000d6; (p.kh(8000)).map(x => p.isCritical)', '9000d6.reduce((a, b) => a + b)', '10d6u', `g(b()) = (b(), 1); ${times('g(', 45)}1${times(')', 45)}`, 'd[a*999999999]',
  ]) {
    const start = performance.now();
    codeOf(formula);
    const time = performance.now() - start;
    assert.ok(time < 2000, `${formula.slice(0, 40)} took ${time} ms`);
  }
});
