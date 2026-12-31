/** The functions of the notation, as data. The reader, the errors and the tests use this one list. */

import type { Declaration } from './tree.ts';

/** What a function does with its unnamed arguments. */
export type FunctionKind =
  /** Joins them all in one set. */
  | 'dice'
  /** Gives one value, from them all. */
  | 'sums'
  /** Is called once for each. */
  | 'one'
  /** Each place has its meaning. */
  | 'places';

export type ParameterKind = 'set' | 'list' | 'values' | 'value' | 'rolled' | 'condition' | 'text' | 'function' | 'cases' | 'table';

export interface ParameterInfo {
  readonly name: string;
  readonly takes: ParameterKind;
  /** What it is when it is left out. An empty text: it is only absent. */
  readonly standard?: string;
}

/** What a function gives. */
export type FunctionResult =
  /** The set or the lines that it received, changed. */
  | 'same'
  | 'number'
  /** One of the pieces or lines. */
  | 'piece'
  | 'results'
  /** What it rolled. */
  | 'body'
  | 'unknown';

export interface FunctionInfo {
  readonly name: string;
  /** The aliases that are also names in a call: `kh(2d20)`. */
  readonly aliases: readonly string[];
  readonly kind: FunctionKind;
  readonly stage: 'core' | 'later';
  readonly parameters: readonly ParameterInfo[];
  readonly gives: FunctionResult;
  /** Also for the lines of results, by an alias or as a method. */
  readonly lines: boolean;
}

/** Reads a parameter as the tables of the specification write it: `[dice]`, `x...`, `body()`, `amount: 1`, `times?`. */
function parameterOf(text: string): ParameterInfo {
  const [, set, name, many, standard, absent] = /^(\[)?(\w+)\]?(\.\.\.|\(\))?(?:: (.+))?(\?)?$/.exec(text) as unknown as (string | undefined)[];
  const known: Record<string, ParameterKind> = {
    on: 'condition', fail: 'condition', up: 'condition', down: 'condition', wild: 'condition',
    list: 'list', table: 'table', change: 'function', cases: 'cases', text: 'text', label: 'text', against: 'set',
  };
  const takes = set ? 'set' : many === '...' ? 'values' : many === '()' ? 'rolled' : known[name!] ?? 'value';
  const left = standard ?? (absent ? '' : undefined);
  return left === undefined ? { name: name!, takes } : { name: name!, takes, standard: left };
}

const list: FunctionInfo[] = [];

function add(stage: 'core' | 'later', kind: FunctionKind, gives: FunctionResult, rows: string, lines = false): void {
  for (const row of rows.trim().split('\n')) {
    const [, name, inside, aliases] = /^\s*(\w+)\((.*?)\)(?: +\/ (.+))?$/.exec(row) as unknown as string[];
    list.push({
      name: name, kind, stage, gives, lines,
      aliases: aliases?.split(' ') ?? [],
      parameters: inside.split(', ').map(parameterOf),
    });
  }
}

add('core', 'dice', 'same', `
  keepHighest([dice], amount: 1) / kh
  keepLowest([dice], amount: 1) / kl
  keepMiddle([dice], amount: 1) / km
  keep([dice], on) / k
  dropHighest([dice], amount: 1) / dh
  dropLowest([dice], amount: 1) / dl
  drop([dice], on)
  map([dice], change)
  sortUp([dice]) / sa
  sortDown([dice]) / sd
  slice(list, places)
  reverse(list)
  except(list, on)`, true);
const EXPLODE = '[dice], on: highest face, times?, limit?, penetrate: 0, into()?';
const REROLL = '[dice], on: lowest face, times?, limit?';
add('core', 'dice', 'same', `
  explode(${EXPLODE})
  compound(${EXPLODE})
  penetrate(${EXPLODE.replace('0', '1')})
  compoundPenetrate(${EXPLODE.replace('0', '1')})
  explodeOnce(${EXPLODE.replace('times?, ', '')})
  compoundOnce(${EXPLODE.replace('times?, ', '')})
  penetrateOnce(${EXPLODE.replace('times?, ', '').replace('0', '1')})
  compoundPenetrateOnce(${EXPLODE.replace('times?, ', '').replace('0', '1')})
  reroll(${REROLL}) / r
  rerollOnce(${REROLL.replace('times?, ', '')}) / ro
  rerollRepeated([dice], on?) / u
  rerollRepeatedOnce([dice], on?) / uo
  atLeast([dice], value) / mi
  atMost([dice], value) / ma
  add([dice], value)
  replace([dice], on, to)
  critical([dice], on) / crit
  fumble([dice], on)`);
add('core', 'dice', 'number', `
  count([dice], on, fail?) / c
  size([dice])
  all([dice], on)
  any([dice], on)`, true);
add('core', 'dice', 'results', 'each([dice])', true);
add('core', 'dice', 'piece', `
  at(list, place)
  first(list)
  last(list)
  reduce(list, change)`, true);
add('core', 'sums', 'number', `
  sum(x...)
  max(x...)
  min(x...)
  median(x...)
  hypot(x...)`);
add('core', 'places', 'results', 'repeat(times, body())');
add('core', 'places', 'body', 'until(body(), on)');
add('core', 'one', 'body', `
  adv(body())
  dis(body())
  note(x, text)`);
add('core', 'one', 'number', `
  floor(x)
  ceil(x)
  trunc(x)
  round(x, digits: 0)
  abs(x)
  sign(x)
  sqrt(x)
  cbrt(x)
  exp(x)
  log(x)
  log2(x)
  log10(x)
  sin(x)
  cos(x)
  tan(x)
  asin(x)
  acos(x)
  atan(x)`);
add('core', 'places', 'number', `
  pow(x, y)
  atan2(y, x)`);

add('later', 'dice', 'same', `
  pick([dice], amount: 1)
  farthest([dice], amount: 1)
  whileEqual([dice])
  openEnded([dice], up?, down?)
  inSets([dice], size: 2)
  mark([dice], size: 2)
  cancel([dice], one, against)
  only([dice], label)`);
add('later', 'dice', 'number', `
  score([dice], cases)
  digits([dice])
  wins([dice], against)
  matches([dice], size: 2)
  distinct([dice])`);
add('later', 'dice', 'results', `
  sets([dice], size: 2, wild?)
  runs([dice], size: 2)
  groups([dice], total)
  tally([dice])`);
add('later', 'sums', 'results', 'labels(x...)');
add('later', 'one', 'number', `
  step(die(), sizes)
  roundRandom(x)
  chance(x)`);
add('later', 'places', 'unknown', `
  row(table, x)
  col(table, name)
  cell(table)`);

/** A function that a formula declares, described as the ones of the notation are. */
export function infoOf({ name, parameters }: Declaration, text: string): FunctionInfo {
  const all = parameters ?? [];
  return {
    name, aliases: [], stage: 'core', gives: 'unknown', lines: true,
    kind: all[0]?.kind === 'set' ? 'dice' : all.length === 1 ? 'one' : 'places',
    parameters: all.map(({ name: parameter, kind, standard }): ParameterInfo => {
      const takes = kind === 'set' ? 'set' : kind === 'rolled' ? 'rolled' : 'value';
      return standard ? { name: parameter, takes, standard: text.slice(standard.start, standard.end) } : { name: parameter, takes };
    }),
  };
}

/** Every function of the notation, in the order of the specification. */
export const FUNCTIONS: readonly FunctionInfo[] = list;

/** Two names are the same when they have the same key. */
export function nameKey(name: string): string {
  return name.normalize('NFC').toLowerCase();
}

/** A map from every name, the aliases included, to its function. */
export function functionsByName(functions: readonly FunctionInfo[]): ReadonlyMap<string, FunctionInfo> {
  return new Map(functions.flatMap((info) => [info.name, ...info.aliases].map((name) => [nameKey(name), info] as const)));
}

export const BY_NAME = functionsByName(FUNCTIONS);
