/**
 * Diceranto for the engine of diceglot. A formula is one call of a function, and the function is the roller of this package:
 * the engine throws its dice, and rolls the tables and the saved formulas that the roller cannot. See `docs/engine.md`.
 */
import { DiceError, message, textMessage } from 'diceglot';
import type { DiceMessage, FormulaArg, FunctionArg, FunctionContext, FunctionResult, Highlight, ItemValue, Notation, RolledDie as EngineDie, RolledItem } from 'diceglot';
import { sureErrors } from './check.ts';
import { applyRepair, DicerantoError, textOf } from './errors.ts';
import type { ErrorCode, FormulaError } from './errors.ts';
import { nameKey } from './functions.ts';
import type { ProgramLine, ProgramTable, ProgramValue } from './program.ts';
import { read } from './reader.ts';
import type { RolledLine } from './result.ts';
import { roll } from './roller.ts';
import type { Formula, Node } from './tree.ts';
import { usesOf } from './uses.ts';

/** The values of an error of Diceranto, in a message of diceglot. */
export interface DicerantoMessage {
  /** The piece of the formula that is wrong. */
  part?: string;
  number?: number;
  name?: string;
  one?: number;
  other?: number;
  /** Where it is in the formula, from 0, up to `end`, which is not part of it. */
  start: number;
  end: number;
  /** The formula with each repair made. */
  write: readonly string[];
}

type Errors = { [Code in ErrorCode as `diceranto/${Code}`]: DicerantoMessage };

declare module 'diceglot' {
  interface MessageVars extends Errors {
    /** A check that passed: `1d20 + 5 vs 15`. `steps` is null when the check has no `step`. */
    'diceranto/checkPassed': { total: number; operator: string; target: number; margin: number; steps: number | null };
    'diceranto/checkFailed': { total: number; operator: string; target: number; margin: number; steps: number | null };
    /** The symbols of a result that has a total too. */
    'diceranto/symbols': { symbols: string };
    /** `attack.damage`, where `attack` is a saved formula that has a table: it is `x = attack; x.damage`. */
    'diceranto/savedInPath': { name: string };
    /** What `note` and `switch` wrote in the formula. */
    'diceranto/note': { note: string };
  }
}

const NAME = 'diceranto';

function errorOf(error: FormulaError, text: string): DiceError {
  const { code, values, start, end, repairs } = error;
  const write = repairs.map((repair) => applyRepair(text, repair));
  return new DiceError({ code: `diceranto/${code}`, vars: { ...values, start, end, write }, text: textOf(error) } as DiceMessage);
}

/** The saved formulas that have to be rolled by the engine: the ones of another notation, and the ones that use a table or one of these. */
class Names {
  private readonly ctx: FunctionContext;
  private readonly args: ReadonlyMap<string, FunctionArg>;
  private readonly outside = new Map<string, boolean>();
  private readonly roll: (arg: FunctionArg) => readonly ProgramLine[];

  constructor(ctx: FunctionContext, args: ReadonlyMap<string, FunctionArg>, rollArg: (arg: FunctionArg) => readonly ProgramLine[]) {
    this.ctx = ctx;
    this.args = args;
    this.roll = rollArg;
  }

  value(name: string): ProgramValue | undefined {
    const found = this.ctx.resolve(name);
    if (typeof found !== 'object') return found;
    if ('error' in found) throw new DiceError(message('savedFormula', { name, message: textMessage(found.error) }));
    const own = found.notation === NAME;
    if (own && !this.needsEngine(found.formula)) return { formula: found.formula };
    const arg = this.args.get(`name ${nameKey(name)}`);
    const roll = (): readonly ProgramLine[] => {
      if (arg) return this.roll(arg);
      // In `attack.damage` the engine was asked for a path. A name of a saved formula goes to it with that formula.
      throw new DiceError({ code: 'diceranto/savedInPath', vars: { name }, text: `Give a name to "${name}" first, as in "x = ${name}; x": it has a table, or is of another notation.` });
    };
    return own ? { formula: found.formula, roll } : { roll };
  }

  private needsEngine(text: string): boolean {
    const known = this.outside.get(text);
    if (known !== undefined) return known;
    // One that uses itself ends here, and the roller stops it.
    this.outside.set(text, false);
    const needs = usesOf(read(text).formula).some(({ kind, name }) => {
      if (kind === 'table') return true;
      const found = this.ctx.resolve(name);
      return typeof found === 'object' && 'formula' in found && (found.notation !== NAME || this.needsEngine(found.formula));
    });
    this.outside.set(text, needs);
    return needs;
  }
}

const symbolsText = (items: readonly { readonly symbol: string; readonly count: number }[]): string => items.map(({ symbol, count }) => `${count} ${symbol}`).join(', ');

/** What the engine rolled, for the roller. */
function linesOf({ items }: { readonly items: readonly RolledItem[] }, thrown: EngineDie[]): ProgramLine[] {
  return items.map(({ value, dice, label }) => {
    if (value.kind === 'number') thrown.push(...dice);
    return {
      // One result has the title of its formula, and not the name of a line.
      name: items.length > 1 ? label ?? null : null,
      value: value.kind === 'number' ? value.value : value.kind === 'text' ? value.text : symbolsText(value.items),
      dice: value.kind === 'number' ? dice.map((die) => ({ faces: die.max, value: die.value, kept: die.kept })) : [],
    };
  });
}

/** A line of the roller, as a result of the engine. */
function itemOf(line: RolledLine, title: string | null, thrown: readonly EngineDie[]): { item: RolledItem; notes: DiceMessage[] } {
  const { total, text, check, symbols, dice, names, labels } = line;
  const tally = symbols.map(({ symbol, times }) => ({ symbol, count: times }));
  const value: ItemValue = text !== null ? { kind: 'text', text } : total !== null ? { kind: 'number', value: total } : tally.length > 0 ? { kind: 'tally', items: tally } : { kind: 'text', text: '' };
  // A die that is not here is one that the engine shows as dropped.
  const used = new Set(dice.filter(({ kept }) => kept).flatMap(({ falls }) => falls.filter(({ counts }) => counts).map(({ number }) => thrown[number - 1])));
  const label = names.length > 0 ? names.join(': ') : labels.length > 0 ? labels.join(', ') : title;
  const item: RolledItem = { value, dice: [...used] };
  if (label !== null) item.label = label;
  const highlight = highlightOf(line);
  if (highlight) item.highlight = highlight;
  const notes = line.notes.map((note): DiceMessage => ({ code: 'diceranto/note', vars: { note }, text: note }));
  if (total !== null && tally.length > 0) notes.push({ code: 'diceranto/symbols', vars: { symbols: symbolsText(tally) }, text: symbolsText(tally) });
  if (check && total !== null) notes.push(checkNote(total, check));
  return { item, notes };
}

/** Only what `crit` and `fumble` marked. With nothing marked, the engine looks at the faces. */
function highlightOf({ dice }: RolledLine): Highlight {
  const has = (mark: 'critical' | 'fumble'): boolean => dice.some((die) => die.kept && die[mark]);
  if (has('critical')) return has('fumble') ? 'mixed' : 'max';
  return has('fumble') ? 'min' : null;
}

function checkNote(total: number, { operator, target, passed, margin, steps }: NonNullable<RolledLine['check']>): DiceMessage {
  const vars = { total, operator, target, margin, steps };
  const more = steps === null ? '' : `, steps: ${steps}`;
  return passed
    ? { code: 'diceranto/checkPassed', vars, text: `${total} ${operator} ${target}: passed, margin: ${margin}${more}` }
    : { code: 'diceranto/checkFailed', vars, text: `${total} ${operator} ${target}: failed, margin: ${margin}${more}` };
}

/**
 * Rolls the text of all of its arguments together. Every second one is a name or a table, in the order of `usesOf`, and the
 * others are the text between them. So the engine writes what a table rolled in the place of the table.
 */
function evaluate(pieces: FunctionArg[], ctx: FunctionContext): FunctionResult {
  const text = pieces.map((piece) => piece.text).join('');
  const args = new Map(usesOf(read(text).formula).map(({ kind, name }, i) => [`${kind} ${kind === 'name' ? nameKey(name) : name}`, pieces[i * 2 + 1]]));
  /** Every die that fell, in the order of the roller. */
  const thrown: EngineDie[] = [];
  const rollArg = (arg: FunctionArg): readonly ProgramLine[] => linesOf(arg.roll(), thrown);
  const names = new Names(ctx, args, rollArg);
  const { limits } = ctx;
  try {
    const { lines, title } = roll(text, {
      average: ctx.average,
      limits: { dice: limits.dice, steps: limits.steps, lines: limits.results, text: limits.output },
      throwDice: (sides, numbers) => {
        const dice = ctx.throwDice(sides.map((count, i) => numbers[i] ?? count));
        thrown.push(...dice);
        // Two sides with the same number are the same.
        return dice.map(({ value }, i) => (numbers[i] ? numbers[i].indexOf(value) + 1 : value));
      },
      value: (name) => names.value(name),
      table: (name): ProgramTable => ({
        roll: () => {
          const arg = args.get(`table ${name}`);
          // One of a saved formula is rolled by the engine, with the formula.
          if (!arg) throw new DiceError(message('tableNotLoaded', { target: name }));
          return rollArg(arg);
        },
      }),
    });
    const kept = lines.filter((line) => line.kept);
    const results = kept.map((line) => itemOf(line, kept.length === 1 ? title : null, thrown));
    // No line is nothing, as what a function that finds nothing gives.
    if (results.length === 0) return { items: [{ value: { kind: 'text', text: '' }, dice: [] }] };
    return { items: results.map(({ item }) => item), notes: results.flatMap(({ notes }) => notes) };
  } catch (error) {
    throw error instanceof DicerantoError ? errorOf(error.errors[0], text) : error;
  }
}

/** The operators of a sum, and the ones that are done before it. */
const IN_SUM: ReadonlySet<string> = new Set(['+', '-', '*', '/', '%', '^']);

/** Is it done after a sum? Then a `+1d4` beside it would be one more piece of it: the target of `1d20 vs 15`, or what `3 # 1d6` repeats. */
function isAfterSum(node: Node): boolean {
  switch (node.type) {
    case 'binary': return !IN_SUM.has(node.operator);
    case 'check': case 'conditional': case 'in': case 'not': case 'repeat': case 'switch': return true;
    default: return false;
  }
}

/** Where the formula ends: a comment after it is the free text of the engine. */
function endOf(text: string, { result }: Formula, comments: readonly { readonly start: number }[]): number {
  const last = comments[comments.length - 1];
  return last && last.start >= result.end && text.startsWith('//', last.start) ? text.slice(0, last.start).trimEnd().length : text.length;
}

/**
 * Diceranto, for the `notation` of diceglot.
 *
 * ```ts
 * import { createEngine } from 'diceglot';
 * import { diceranto } from 'diceglot-diceranto';
 *
 * createEngine({ notation: diceranto }).roll('4d6kh3 + 2').total;
 * ```
 */
export const diceranto: Notation = {
  name: NAME,
  rules: { commentMark: /^\s*\/\/\s*/ },
  functions: { roll: { args: { min: 1, max: null }, evaluate } },
  read(text, { build }) {
    if (text.trim() === '') throw new DiceError(message('empty'));
    const reading = read(text);
    const [error] = sureErrors(text, reading);
    if (error) throw errorOf(error, text);
    const { formula, comments } = reading;
    const end = endOf(text, formula, comments);
    /** Only its text is used. */
    const between = (start: number, last: number): FormulaArg => ({ start, end: last, expr: build.number({ value: 0, start, end: last }) });
    const args: FormulaArg[] = [];
    let at = 0;
    for (const { kind, name, start, end: last } of usesOf(formula)) {
      const place = { name, start, end: last };
      args.push(between(at, start), { start, end: last, expr: kind === 'name' ? build.name(place) : build.table(place) });
      at = last;
    }
    return { tree: build.call({ name: 'roll', args: [...args, between(at, end)], start: 0, end }), end, closed: isAfterSum(formula.result) };
  },
};
