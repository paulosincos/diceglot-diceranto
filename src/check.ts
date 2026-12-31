/** The two ways to use the reader: for an editor, that wants every error, and for an engine, that wants a formula that is right. */
import { checkMeaning } from './checker.ts';
import type { NameFinder, ProgramNames } from './checker.ts';
import { byPlace, DicerantoError } from './errors.ts';
import type { FormulaError } from './errors.ts';
import { read } from './reader.ts';
import type { Reading } from './reader.ts';
import type { Formula } from './tree.ts';

function errorsOf(text: string, { formula, errors, comments }: Reading, names: ProgramNames): FormulaError[] {
  // Where the text is wrong, what it means is not known.
  const meant = checkMeaning(text, formula, comments, names)
    .filter((error) => !errors.some(({ start, end }) => error.start <= end && start <= error.end));
  return [...errors, ...meant].sort(byPlace);
}

/**
 * All the errors of a formula, with their repairs, in the order of the text. `names` is what the program has. It does not roll, so
 * an error that depends on what falls is not here.
 */
export function check(text: string, names: ProgramNames = {}): FormulaError[] {
  return errorsOf(text, read(text), names);
}

/** The tree of a formula. Throws a `DicerantoError` when it has an error. */
export function parse(text: string, names: ProgramNames = {}): Formula {
  const reading = read(text);
  const errors = errorsOf(text, reading, names);
  if (errors.length > 0) throw new DicerantoError(errors);
  return reading.formula;
}

const ALL_VALUES: NameFinder = { find: () => 'value', hasTable: () => true };
const ALL_FORMULAS: NameFinder = { find: () => 'formula', hasTable: () => true };

/**
 * The errors that a formula has with any program, for who does not know its names yet. A name of the program can be a value or a
 * saved formula, so an error is sure when it is there with both.
 */
export function sureErrors(text: string, reading: Reading): FormulaError[] {
  if (reading.errors.length > 0) return [...reading.errors].sort(byPlace);
  const { formula, comments } = reading;
  const errors = checkMeaning(text, formula, comments, {}, ALL_VALUES);
  if (errors.length === 0) return [];
  const others = checkMeaning(text, formula, comments, {}, ALL_FORMULAS);
  return errors.filter(({ code, start }) => others.some((other) => other.code === code && other.start === start));
}
