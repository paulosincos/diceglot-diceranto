/** The operations that roll more dice: explosions, and new rolls. They go in rounds, as at a table. */
import type { DieFaces, Fall, Piece, Test, Tested } from './values.ts';
import { groupOf, rounded } from './values.ts';

/** What the roller does for them. */
export interface Table {
  /** Throws one die of each, all together. `from` is the die that each one comes from. */
  throwAll(faces: readonly DieFaces[], from: readonly (number | null)[]): Piece[];
  /** Throws the same dice again. */
  throwAgain(pieces: readonly Piece[]): Piece[];
  /** Stops a die that goes on for too long. */
  tooManyTries(): never;
  readonly tries: number;
}

export interface Explosion {
  /** Null for the highest face of each die. */
  readonly test: Test | null;
  /** The new dice add to the first one. */
  readonly compound: boolean;
  readonly penetrate: number;
  readonly times: number;
  readonly limit: number;
  /** What an explosion rolls, when it is not the same die. */
  readonly into: ((from: number) => Piece[]) | null;
}

/** Of two falls of the same die, or of a die and the ones that add to it. */
const joined = (first: Piece, next: Piece, lost: number): Piece => ({
  ...first,
  value: first.value + next.value - lost,
  symbols: [...first.symbols, ...next.symbols],
  numeric: first.numeric || next.numeric,
  falls: [...first.falls, ...next.falls],
});

export function explode(pieces: readonly Piece[], table: Table, { test, compound, penetrate, times, limit, into }: Explosion): Piece[] {
  const all = [...pieces];
  const group = groupOf(all.filter(({ out }) => !out));
  const passes = (fell: Piece): boolean => (test ? test(fell, group) : fell.die!.faces.highest! > 0 && rounded(fell.value) === fell.die!.faces.highest);
  let left = limit;
  /** `at` is the piece that is in the set, and `fell` what it showed, before it lost anything. */
  let round = all.flatMap((piece, at) => (piece.out ? [] : [{ at, fell: piece }]));
  for (let tries = 0; tries < times; tries++) {
    const again = round.filter(({ fell }) => passes(fell)).slice(0, left);
    if (again.length === 0) break;
    if (tries === table.tries) table.tooManyTries();
    left -= again.length;
    const next: typeof round = [];
    const add = (at: number, fell: Piece): void => {
      if (compound) {
        all[at] = joined(all[at], fell, penetrate);
        next.push({ at, fell });
      } else {
        next.push({ at: all.length, fell });
        all.push({ ...fell, value: fell.value - penetrate });
      }
    };
    for (const { at } of again) all[at] = { ...all[at], exploded: true };
    if (into) {
      for (const { at } of again) for (const fell of into(all[at].die!.id)) add(at, { ...fell, first: all[at].first });
    } else {
      const fallen = table.throwAll(again.map(({ fell }) => fell.die!.faces), again.map(({ at }) => all[at].die!.id));
      again.forEach(({ at }, i) => add(at, { ...fallen[i], first: all[at].first }));
    }
    round = next;
  }
  return all;
}

const counted = (falls: readonly Fall[]): Fall[] => falls.map((fall) => ({ ...fall, counts: false }));

export interface Reroll {
  /** Null for the lowest face of each die. */
  readonly test: Test | null;
  /** Only the ones that repeat another. */
  readonly repeated: boolean;
  readonly times: number;
  readonly limit: number;
}

export function reroll(pieces: readonly Piece[], table: Table, { test, repeated, times, limit }: Reroll): Piece[] {
  const all = [...pieces];
  const group = groupOf(all.filter(({ out }) => !out));
  const places = all.flatMap(({ out }, at) => (out ? [] : [at]));
  const tried = new Map<number, number>();
  let left = limit;
  let round = places;
  for (;;) {
    const passes = (at: number): boolean => {
      const piece = all[at];
      return test ? test(piece, group) : repeated || rounded(piece.value) === piece.die!.faces.lowest;
    };
    const again = (repeated ? repeats(all, places) : round).filter((at) => (tried.get(at) ?? 0) < times && passes(at)).slice(0, left);
    if (again.length === 0) return all;
    if (again.some((at) => tried.get(at) === table.tries)) table.tooManyTries();
    left -= again.length;
    const fallen = table.throwAgain(again.map((at) => all[at]));
    again.forEach((at, i) => {
      tried.set(at, (tried.get(at) ?? 0) + 1);
      const { value, symbols, falls } = fallen[i];
      all[at] = { ...all[at], value, symbols, falls: [...counted(all[at].falls), ...falls], behind: null, critical: false, fumble: false };
    });
    round = again;
  }
}

/** The places of the ones that show the same as another before them. */
function repeats(all: readonly Piece[], places: readonly number[]): number[] {
  const seen = new Set<string>();
  return places.filter((at) => {
    const { value, symbols }: Tested = all[at];
    const key = `${rounded(value)} ${symbols.map(({ symbol, times }) => `${symbol.toLowerCase()}*${times}`).sort().join('+')}`;
    if (seen.has(key)) return true;
    seen.add(key);
    return false;
  });
}
