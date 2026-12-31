/** What a roll gives to a program, from the value of a formula. */
import { diceBehind, notesOf, rounded, sameText, totalOf } from './values.ts';
import type { Fall, NumberValue, PieceBehind, ResultsValue, SingleValue, Symbols, Value } from './values.ts';
import type { Place } from './tree.ts';

/** A die of a result. */
export interface RolledDie extends Place {
  /** The same in all the lines where the die is, from 1, in the order in which they fell. `start` and `end` are the place of the dice in the formula. */
  readonly id: number;
  /** How many faces it has. */
  readonly faces: number;
  /** What it is worth, after the operations. */
  readonly value: number;
  readonly symbols: readonly Symbols[];
  /** Each time that it fell. `counts` is false when another roll took its place. */
  readonly falls: readonly Fall[];
  readonly kept: boolean;
  readonly critical: boolean;
  readonly fumble: boolean;
  /** It passed the condition of an explosion. */
  readonly exploded: boolean;
  /** The die whose explosion added it. */
  readonly from: number | null;
  readonly labels: readonly string[];
}

export interface RolledCheck {
  readonly operator: '>' | '>=' | '<' | '<=';
  readonly target: number;
  readonly passed: boolean;
  readonly margin: number;
  /** Null when the check has no `step`. */
  readonly steps: number | null;
}

/** One value of a result. */
export interface RolledLine {
  /** Its place in the results, and then in the line that it is in: `[2, 1]` is the first of the second. Empty when the result is one value. */
  readonly place: readonly number[];
  /** The names of the line, and of the ones that it is in, from the outside. */
  readonly names: readonly string[];
  /** The number, or the total of a check. Null for a text, for nothing, and when only symbols could fall. */
  readonly total: number | null;
  readonly text: string | null;
  readonly check: RolledCheck | null;
  readonly symbols: readonly Symbols[];
  readonly dice: readonly RolledDie[];
  readonly labels: readonly string[];
  readonly notes: readonly string[];
  /** False when an operation, as `kh`, left the line out. */
  readonly kept: boolean;
}

export interface Roll {
  readonly title: string | null;
  /** One, or the ones of the results, also when they are in other lines. */
  readonly lines: readonly RolledLine[];
  /** How many dice fell, with the ones that are in no line. */
  readonly thrown: number;
}

const NO_NUMBER = { total: null, text: null, check: null, symbols: [], dice: [], labels: [], notes: [] } as const;

/** How many there are of each symbol, in the dice that are kept. */
export function countSymbols(dice: readonly { readonly symbols: readonly Symbols[]; readonly out: boolean }[]): Symbols[] {
  const all: { symbol: string; times: number }[] = [];
  for (const { symbols, out } of dice) {
    if (out) continue;
    for (const { symbol, times } of symbols) {
      const known = all.find((one) => sameText(one.symbol, symbol));
      if (known) known.times += times;
      else if (times > 0) all.push({ symbol, times });
    }
  }
  return all;
}

const dieOf = ({ die, value, symbols, falls, out, critical, fumble, exploded, labels }: PieceBehind): RolledDie => ({
  id: die!.id, faces: die!.faces.count, value: rounded(value), symbols, falls, kept: !out, critical, fumble, exploded, from: die!.from, labels,
  start: die!.place.start, end: die!.place.end,
});

function numberLine(total: NumberValue): Omit<RolledLine, 'place' | 'names' | 'kept'> {
  const dice = diceBehind(total.dice);
  return {
    total: total.numeric ? rounded(total.value) : null, text: null, check: null,
    symbols: countSymbols(dice), dice: dice.map(dieOf), labels: total.labels, notes: notesOf(total.notes),
  };
}

function lineOf(value: SingleValue): Omit<RolledLine, 'place' | 'names' | 'kept'> {
  switch (value.is) {
    case 'nothing': return NO_NUMBER;
    case 'text': return { ...NO_NUMBER, text: value.text };
    case 'set': return numberLine(totalOf(value));
    case 'number': return numberLine(value);
    default: {
      const { total, target, operator, passed, margin, steps, notes, labels } = value;
      return {
        ...numberLine(total), notes: notesOf(notes), labels,
        check: { operator, target: rounded(target.value), passed, margin: rounded(margin.value), steps },
      };
    }
  }
}

export function linesOf(value: Value): RolledLine[] {
  if (value.is !== 'results') return [{ place: [], names: [], ...lineOf(value), kept: true }];
  const lines: RolledLine[] = [];
  const add = (results: ResultsValue, place: readonly number[], names: readonly string[], isKept: boolean): void => {
    results.lines.forEach(({ name, value: inside, out }, i) => {
      const at = [...place, i + 1];
      const named = name === null ? names : [...names, name];
      if (inside.is === 'results') add(inside, at, named, isKept && !out);
      else lines.push({ place: at, names: named, ...lineOf(inside), kept: isKept && !out });
    });
  };
  add(value, [], [], true);
  return lines;
}

/** A value inside of a text. */
export function shown(value: SingleValue): string {
  if (value.is === 'nothing') return '';
  if (value.is === 'text') return value.text;
  const { value: total, numeric, dice } = value.is === 'set' ? totalOf(value) : value.is === 'check' ? value.total : value;
  return [...(numeric ? [String(rounded(total))] : []), ...countSymbols(diceBehind(dice)).map(({ symbol, times }) => `${times} ${symbol}`)].join(', ');
}
