/** The operations that act in the same way on the pieces of a set and on the lines of results. */
import { groupOf, kept, linesKept, rounded, valueOf } from './values.ts';
import type { Group, Piece, ResultLine, ResultsValue, SetValue, Test, Tested, Value } from './values.ts';

type Ordered = Tested & { readonly order: number };

/** What is kept of a set or of results, by its place from 0. */
export interface List {
  readonly size: number;
  /** How each one is compared. It throws for a line that has no total. */
  tested(): readonly Ordered[];
  values(): Value[];
  /** The same list, where the ones that are not chosen are out. */
  keep(chosen: (place: number) => boolean): SetValue | ResultsValue;
  /** The same list, in another order. */
  sort(places: readonly number[]): SetValue | ResultsValue;
}

/** What is out goes to the end. */
const inOrder = <T extends { readonly out: boolean }>(all: readonly T[], some: readonly T[], places: readonly number[]): T[] =>
  [...places.map((place) => some[place]), ...all.filter(({ out }) => out)];

function choose<T extends { readonly out: boolean }>(all: readonly T[], chosen: (place: number) => boolean): T[] {
  let place = 0;
  return all.map((one) => (one.out || chosen(place++) ? one : { ...one, out: true }));
}

export function listOfSet(set: SetValue): List {
  const pieces: Piece[] = kept(set.pieces);
  return {
    size: pieces.length,
    tested: () => pieces,
    values: () => pieces.map((piece, i) => valueOf(piece, i + 1)),
    keep: (chosen) => ({ ...set, pieces: choose(set.pieces, chosen) }),
    sort: (places) => ({ ...set, pieces: inOrder(set.pieces, pieces, places) }),
  };
}

export function listOfLines(results: ResultsValue, testedOf: (value: Value) => Tested): List {
  const lines: ResultLine[] = linesKept(results);
  return {
    size: lines.length,
    tested: () => lines.map(({ value }, order) => {
      const { text, symbols, value: total } = testedOf(value);
      return text === undefined ? { value: total, symbols, order } : { value: total, symbols, text, order };
    }),
    values: () => lines.map(({ value }) => value),
    keep: (chosen) => ({ ...results, lines: choose(results.lines, chosen) }),
    sort: (places) => ({ ...results, lines: inOrder(results.lines, lines, places) }),
  };
}

/** The places from the lowest value to the highest, or the opposite. Of equal ones, the first that fell comes first. */
export function placesBy(tested: readonly Ordered[], sign: 1 | -1): number[] {
  return tested.map((_, place) => place).sort((a, b) => sign * (rounded(tested[a].value) - rounded(tested[b].value)) || tested[a].order - tested[b].order);
}

/** The places that `keepHighest`, `dropLowest` and the others like them keep. */
export function placesKept(name: string, tested: readonly Ordered[], amount: number): Set<number> {
  const [, action, which] = /^(keep|drop)(Highest|Lowest|Middle)$/.exec(name)!;
  if (which === 'Middle') {
    const below = Math.max(0, Math.floor((tested.length - amount) / 2));
    return new Set(placesBy(tested, 1).slice(below, below + amount));
  }
  const places = placesBy(tested, which === 'Highest' ? -1 : 1);
  return new Set(action === 'keep' ? places.slice(0, amount) : places.slice(amount));
}

/** The places that pass a condition. */
export function placesThat(test: Test, tested: readonly Tested[]): Set<number> {
  const group: Group = groupOf(tested);
  const places = new Set<number>();
  tested.forEach((one, place) => {
    if (test(one, group)) places.add(place);
  });
  return places;
}
