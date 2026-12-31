/** What a program gives to the formulas that it rolls: names and tables. */
import { DicerantoError } from './errors.ts';
import type { FormulaError } from './errors.ts';
import { checkMeaning } from './checker.ts';
import type { NameFinder } from './checker.ts';
import { byPlace } from './errors.ts';
import { nameKey } from './functions.ts';
import { read } from './reader.ts';
import type { Formula, Place } from './tree.ts';

/** A die that the program rolled by itself. */
export interface ProgramDie {
  readonly faces: number;
  readonly value: number;
  readonly kept: boolean;
}

/** One value that the program rolled by itself. */
export interface ProgramLine {
  readonly name: string | null;
  readonly value: number | string;
  readonly dice: readonly ProgramDie[];
}

/**
 * A saved formula, that rolls at each use. With `roll`, the program rolls it by itself, as one that is written in another
 * notation; when its `formula` is there too, it is read for its errors, its lines and its highest total.
 */
export type ProgramFormula =
  | { readonly formula: string; readonly roll?: () => readonly ProgramLine[] }
  | { readonly formula?: undefined; readonly roll: () => readonly ProgramLine[] };

/** A value of a program: a number, a text, or a saved formula. */
export type ProgramValue = number | string | ProgramFormula;

/** A table is a die: one of its sides falls, and the cell of that side is the value. With `roll`, the program does it by itself. */
export type ProgramTable =
  | { readonly sides: number; cell(side: number): ProgramValue }
  | { readonly roll: () => readonly ProgramLine[] };

export interface Program {
  /** The value of a name, or undefined when there is none. A name can be a path: `hp.max`. It is asked once in each roll. */
  value?(name: string): ProgramValue | undefined;
  /** The table of `[[name]]`, with everything that is between the brackets. */
  table?(name: string): ProgramTable | undefined;
}

/** A text of a formula: the one that rolls, or one that it uses. */
export interface Source {
  readonly text: string;
  readonly formula: Formula;
  /** Where the first formula uses it. Null for the first one. */
  readonly usedAt: Place | null;
}

/** What the program answered, each question once, and the saved formulas already read. */
export class Book implements NameFinder {
  private readonly program: Program;
  private readonly values = new Map<string, ProgramValue | undefined>();
  private readonly tables = new Map<string, ProgramTable | undefined>();
  private readonly formulas = new Map<string, Formula>();
  /** The saved formulas that the one that is being read uses. */
  private used: { readonly text: string; readonly at: Place }[] = [];

  constructor(program: Program) {
    this.program = program;
  }

  value(name: string): ProgramValue | undefined {
    const key = nameKey(name);
    if (!this.values.has(key)) this.values.set(key, this.program.value?.(name));
    return this.values.get(key);
  }

  table(name: string): ProgramTable | undefined {
    if (!this.tables.has(name)) this.tables.set(name, this.program.table?.(name));
    return this.tables.get(name);
  }

  find(name: string, at?: Place): 'value' | 'formula' | undefined {
    const value = this.value(name);
    if (typeof value !== 'object') return value === undefined ? undefined : 'value';
    if (at && value.formula !== undefined) this.used.push({ text: value.formula, at });
    return 'formula';
  }

  hasTable(name: string): boolean {
    return this.table(name) !== undefined;
  }

  /**
   * Reads a formula, with the saved ones that it uses, and throws when one of them has an error, before anything rolls. An
   * error of a saved formula is in the place where the first one uses it.
   */
  source(text: string, usedAt: Place | null): Source {
    const known = this.formulas.get(text);
    if (known) return { text, formula: known, usedAt };
    const { formula, errors, comments } = read(text);
    this.formulas.set(text, formula);
    this.used = [];
    const all = [...errors, ...(errors.length > 0 ? [] : checkMeaning(text, formula, comments, {}, this))].sort(byPlace);
    if (all.length > 0) throw new DicerantoError(usedAt ? all.map((error) => moved(error, usedAt)) : all);
    for (const { text: other, at } of this.used) this.source(other, usedAt ?? { start: at.start, end: at.end });
    return { text, formula, usedAt };
  }
}

/** An error of a text that is not the one of the first formula. */
export const moved = (error: FormulaError, { start, end }: Place): FormulaError => ({ ...error, start, end, repairs: [] });
