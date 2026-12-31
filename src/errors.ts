/** The errors of a formula: a code, a place, the values of its message, and the changes that repair it. */
import { TEXTS } from './messages.ts';
import type { ErrorCode } from './messages.ts';
import type { Place } from './tree.ts';

export type { ErrorCode } from './messages.ts';

/** A piece of the text that changes. When `start` is `end`, the text goes in there. */
export interface Change extends Place {
  readonly text: string;
}

/** One way to write what was meant. The changes are in order, and do not touch each other. */
export interface Repair {
  readonly changes: readonly Change[];
}

/** One error of a formula. */
export interface FormulaError extends Place {
  readonly code: ErrorCode;
  /** Pieces of the formula and numbers, and never a word of English, so that a program can translate the message. */
  readonly values: Readonly<Record<string, string | number>>;
  /** When there are two or more, only the person knows which one it is. */
  readonly repairs: readonly Repair[];
}

/** Every code, in the order of the tables of the specification. */
export const ERROR_CODES = Object.keys(TEXTS) as readonly ErrorCode[];

const ORDER = new Map(ERROR_CODES.map((code, i) => [code, i]));

/** The order of the specification: first the place, and then the tables. */
export function byPlace(a: FormulaError, b: FormulaError): number {
  return a.start - b.start || ORDER.get(a.code)! - ORDER.get(b.code)!;
}

/** The English text of an error. */
export function textOf(error: FormulaError): string {
  // A text of the formula has its own quotes.
  return TEXTS[error.code].replace(/"\{(\w+)\}"|\{(\w+)\}/g, (_, quoted: string | undefined, name: string) => {
    const value = String(error.values[quoted ?? name] ?? '');
    return quoted && !/^".+"$/.test(value) ? `"${value}"` : value;
  });
}

/** The formula with a repair made. */
export function applyRepair(text: string, repair: Repair): string {
  let result = '';
  let at = 0;
  for (const { start, end, text: written } of repair.changes) {
    result += text.slice(at, start) + written;
    at = end;
  }
  return result + text.slice(at);
}

/** What `parse` throws: the first error of the formula, with all the others. */
export class DicerantoError extends Error {
  readonly code: ErrorCode;
  readonly errors: readonly FormulaError[];

  constructor(errors: readonly FormulaError[]) {
    super(textOf(errors[0]));
    this.name = 'DicerantoError';
    this.code = errors[0].code;
    this.errors = errors;
  }
}
