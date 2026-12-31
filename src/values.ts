/** The values of a formula while it rolls. None of them changes: an operation gives a new one. */
import { nameKey } from './functions.ts';
import type { ConditionWord, Place } from './tree.ts';

// Numbers.

/** A number as it is compared, tested or shown: with 10 places after the point. */
export function rounded(value: number): number {
  // `+ 0` makes -0 a plain 0.
  return (Number.isInteger(value) ? value : Number(value.toFixed(10))) + 0;
}

export type Arithmetic = '+' | '-' | '*' | '/' | '%' | '^';

export function calculate(operator: Arithmetic, a: number, b: number): number {
  switch (operator) {
    case '+': return a + b;
    case '-': return a - b;
    case '*': return a * b;
    case '/': return a / b;
    // Rounded first: 0.3 / 0.1 is 2.9999999999999996.
    case '%': return a - b * Math.floor(rounded(a / b));
    default: return a ** b;
  }
}

export function compare(operator: string, one: number, other: number): boolean {
  const [a, b] = [rounded(one), rounded(other)];
  switch (operator) {
    case '==': return a === b;
    case '!=': return a !== b;
    case '>': return a > b;
    case '>=': return a >= b;
    case '<': return a < b;
    default: return a <= b;
  }
}

export const sameText = (a: string, b: string): boolean => nameKey(a) === nameKey(b);

// What goes behind a value.

/**
 * A list made of other lists, that is put together only when someone asks. A sum of a thousand values would copy a thousand
 * times the dice of the ones before it.
 */
export interface Behind<T> {
  readonly own: readonly T[];
  readonly parts: readonly { readonly of: Behind<T>; readonly mark: Mark }[];
}

/** What happened to all of a part: nothing, it is out, or `sum` forgot it. They add up. */
type Mark = 0 | 1 | 2 | 3;
export const OUT: Mark = 1;
export const FORGOTTEN: Mark = 2;

export const behind = <T>(own: readonly T[]): Behind<T> => ({ own, parts: [] });

export function together<T>(...all: readonly (Behind<T> | null)[]): Behind<T> | null {
  const some = all.filter((one) => one !== null);
  return some.length < 2 ? some[0] ?? null : { own: [], parts: some.map((of) => ({ of, mark: 0 })) };
}

export const marked = <T>(of: Behind<T> | null, mark: Mark): Behind<T> | null => (of ? { own: [], parts: [{ of, mark }] } : null);

/** Goes through everything, in order. A list that is there many times is visited once for each mark. */
function walk<T>(list: Behind<T> | null, visit: (item: T, mark: Mark) => Behind<T> | null): void {
  const seen: Set<Behind<T>>[] = [new Set(), new Set(), new Set(), new Set()];
  const waiting: { of: Behind<T>; mark: Mark; at: number }[] = [];
  const enter = (of: Behind<T>, mark: Mark): void => {
    if (seen[mark].has(of)) return;
    seen[mark].add(of);
    waiting.push({ of, mark, at: 0 });
  };
  if (list) enter(list, 0);
  while (waiting.length > 0) {
    const top = waiting[waiting.length - 1];
    const { of, mark } = top;
    const at = top.at++;
    if (at < of.own.length) {
      const more = visit(of.own[at], mark);
      if (more) enter(more, mark);
    } else if (at - of.own.length < of.parts.length) {
      const part = of.parts[at - of.own.length];
      enter(part.of, (mark | part.mark) as Mark);
    } else {
      waiting.pop();
    }
  }
}

export interface Note {
  readonly text: string;
}

/** The notes, each one once. */
export function notesOf(list: Behind<Note> | null): string[] {
  const all = new Set<Note>();
  walk(list, (note) => {
    all.add(note);
    return null;
  });
  return [...all].map(({ text }) => text);
}

// Dice.

export interface Symbols {
  readonly symbol: string;
  readonly times: number;
}

export interface Side {
  readonly value: number;
  readonly symbols: readonly Symbols[];
}

/** The faces of a die, as one with equal sides: a face of weight 3 has three of them. */
export interface DieFaces {
  readonly sides: number;
  /** How many faces there are, with no weights. */
  readonly count: number;
  /** Of the numbers. Null when all the faces are symbols. */
  readonly highest: number | null;
  readonly lowest: number | null;
  readonly mean: number;
  side(number: number): Side;
}

/** One item of a list of faces: the whole numbers of a range, or one face. */
export type FaceItem = ({ readonly from: number; readonly to: number } | { readonly shows: Side; readonly numeric: boolean }) & { readonly weight: number };

const NO_SYMBOLS: readonly Symbols[] = [];

export function facesOf(items: readonly FaceItem[]): DieFaces {
  let sides = 0;
  let count = 0;
  let total = 0;
  let highest: number | null = null;
  let lowest: number | null = null;
  const starts: number[] = [];
  for (const item of items) {
    starts.push(sides);
    const size = 'from' in item ? item.to - item.from + 1 : 1;
    const [low, high] = 'from' in item ? [item.from, item.to] : [item.shows.value, item.shows.value];
    count += size;
    sides += size * item.weight;
    total += ((low + high) / 2) * size * item.weight;
    if (item.weight === 0 || ('numeric' in item && !item.numeric)) continue;
    highest = highest === null ? high : Math.max(highest, high);
    lowest = lowest === null ? low : Math.min(lowest, low);
  }
  return {
    sides, count, highest, lowest, mean: total / sides,
    side(number) {
      let at = items.length - 1;
      while (starts[at] >= number) at--;
      const item = items[at];
      return 'from' in item ? { value: item.from + Math.floor((number - 1 - starts[at]) / item.weight), symbols: NO_SYMBOLS } : item.shows;
    },
  };
}

/** One die on the table. The new rolls of it are the same die. */
export interface Die {
  readonly id: number;
  readonly faces: DieFaces;
  readonly place: Place;
  /** The die whose explosion added it. */
  readonly from: number | null;
}

/** One time that a die fell. */
export interface Fall extends Side {
  /** False when another roll took its place. */
  readonly counts: boolean;
  /** Which one it was of all the dice that fell in the roll, from 1. */
  readonly number: number;
}

/** A piece of a set: a die, or a calculation that went into it. */
export interface Piece {
  readonly value: number;
  readonly die: Die | null;
  /** The dice of a calculation, or the other ones that are in the value of a die. */
  readonly behind: Behind<Piece> | null;
  readonly symbols: readonly Symbols[];
  /** Whether it can show a number. */
  readonly numeric: boolean;
  readonly falls: readonly Fall[];
  /** What the die, or the one that it came from, showed the first time. */
  readonly first: number;
  readonly labels: readonly string[];
  readonly out: boolean;
  readonly critical: boolean;
  readonly fumble: boolean;
  readonly exploded: boolean;
  /** Which one fell before. */
  readonly order: number;
}

/** A piece behind a value, that `sum` can have forgotten. */
export interface PieceBehind extends Piece {
  readonly forgotten: boolean;
}

const known = new WeakMap<Behind<Piece>, readonly PieceBehind[]>();

/** The dice behind a value, each one once. One that is kept in a place is kept. */
export function diceBehind(list: Behind<Piece> | null): readonly PieceBehind[] {
  if (!list) return [];
  let dice = known.get(list);
  if (!dice) known.set(list, dice = findDice(list));
  return dice;
}

function findDice(list: Behind<Piece>): PieceBehind[] {
  const dice = new Map<number, PieceBehind>();
  const rank = (piece: PieceBehind): number => (piece.out ? 1 : 0) + (piece.forgotten ? 2 : 0);
  walk(list, (piece, mark) => {
    if (piece.die) {
      const one: PieceBehind = { ...piece, out: piece.out || (mark & OUT) !== 0, forgotten: (mark & FORGOTTEN) !== 0 };
      const before = dice.get(piece.die.id);
      if (!before || rank(one) < rank(before)) dice.set(piece.die.id, one);
    }
    return piece.out && piece.behind ? marked(piece.behind, OUT) : piece.behind;
  });
  return [...dice.values()];
}

// Values.

interface Carried {
  readonly notes: Behind<Note> | null;
  readonly labels: readonly string[];
  /** How many times `until` rolled. */
  readonly tries?: number;
}

export interface NumberValue extends Carried {
  readonly is: 'number';
  readonly value: number;
  readonly dice: Behind<Piece> | null;
  /** False when only symbols could fall. */
  readonly numeric: boolean;
  /** When it is one die of a set, with its place in it. */
  readonly one?: undefined | { readonly die: Die; readonly labels: readonly string[]; readonly index: number };
}

export interface SetValue extends Carried {
  readonly is: 'set';
  readonly pieces: readonly Piece[];
  /** More than one piece can be kept. */
  readonly many: boolean;
  /** Brackets say that its dice are loose. */
  readonly loose: boolean;
}

export interface CheckValue extends Carried {
  readonly is: 'check';
  readonly total: NumberValue;
  readonly target: NumberValue;
  readonly operator: '>' | '>=' | '<' | '<=';
  readonly passed: boolean;
  readonly margin: NumberValue;
  readonly steps: number | null;
}

export interface TextValue {
  readonly is: 'text';
  readonly text: string;
}

export interface NothingValue {
  readonly is: 'nothing';
}

export interface ResultLine {
  readonly name: string | null;
  readonly value: Value;
  readonly out: boolean;
}

export interface ResultsValue {
  readonly is: 'results';
  readonly lines: readonly ResultLine[];
  /** How many lines there are, with the ones inside of others. */
  readonly size: number;
}

export type SingleValue = NumberValue | SetValue | CheckValue | TextValue | NothingValue;
export type Value = SingleValue | ResultsValue;

export const NOTHING: NothingValue = { is: 'nothing' };
export const textValue = (text: string): TextValue => ({ is: 'text', text });

export function numberValue(value: number, from: Partial<Omit<NumberValue, 'is' | 'value'>> = {}): NumberValue {
  return { is: 'number', value, dice: null, notes: null, labels: [], numeric: true, ...from };
}

export const kept = (pieces: readonly Piece[]): Piece[] => pieces.filter(({ out }) => !out);
export const linesKept = (results: ResultsValue): ResultLine[] => results.lines.filter(({ out }) => !out);

const totals = new WeakMap<SetValue, NumberValue>();

/** A set as a number: the sum of what is kept, with its dice. */
export function totalOf(set: SetValue): NumberValue {
  let total = totals.get(set);
  if (!total) totals.set(set, total = findTotal(set));
  return total;
}

function findTotal(set: SetValue): NumberValue {
  const { pieces, notes, labels, tries } = set;
  const value = pieces.reduce((sum, piece) => (piece.out ? sum : sum + piece.value), 0);
  const total = numberValue(value, { dice: behind(pieces), notes, labels, numeric: pieces.length === 0 || pieces.some(({ numeric }) => numeric) });
  return tries === undefined ? total : { ...total, tries };
}

/** One piece as a value. */
export function valueOf(piece: Piece, index: number): NumberValue {
  const { value, die, numeric, labels } = piece;
  return numberValue(value, { dice: behind([piece]), numeric, labels, ...(die ? { one: { die, labels, index } } : {}) });
}

// Conditions.

/** What a condition looks at. */
export interface Tested {
  readonly value: number;
  readonly symbols: readonly Symbols[];
  /** Only a text has it, and then it is compared only with other texts. */
  readonly text?: string;
  readonly first?: number;
}

/** The group that it is in, for `highest` and `lowest`. */
export interface Group {
  readonly highest: number;
  readonly lowest: number;
}

export type Test = (one: Tested, group: Group) => boolean;

export function groupOf(values: readonly { readonly value: number }[]): Group {
  let highest = -Infinity;
  let lowest = Infinity;
  for (const { value } of values) {
    highest = Math.max(highest, value);
    lowest = Math.min(lowest, value);
  }
  return { highest, lowest };
}

export function wordTest(word: ConditionWord): Test {
  const rest = (value: number): number => Math.abs(rounded(value)) % 2;
  switch (word) {
    case 'even': return ({ value }) => rest(value) === 0;
    case 'odd': return ({ value }) => rest(value) === 1;
    case 'highest': return ({ value }, group) => compare('==', value, group.highest);
    case 'lowest': return ({ value }, group) => compare('==', value, group.lowest);
    default: return ({ value, first }) => first !== undefined && compare('==', value, first);
  }
}

export const isSymbol = (tested: Tested, text: string): boolean =>
  (tested.text === undefined ? tested.symbols.some(({ symbol }) => sameText(symbol, text)) : sameText(tested.text, text));
