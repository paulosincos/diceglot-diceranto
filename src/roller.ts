/** Rolls a formula. It follows `spec/semantics.md` and `spec/functions.md`; what is here is what they say, in the same words. */
import { explode, reroll } from './again.ts';
import type { Table } from './again.ts';
import { asCall, bind, mainOf, MEMBERS, plain } from './calls.ts';
import type { Bound, Given } from './calls.ts';
import { DicerantoError } from './errors.ts';
import type { ErrorCode } from './errors.ts';
import { infoOf, nameKey } from './functions.ts';
import type { FunctionInfo } from './functions.ts';
import { LIMITS } from './limits.ts';
import type { Limits } from './limits.ts';
import { listOfLines, listOfSet, placesBy, placesKept, placesThat } from './lists.ts';
import type { List } from './lists.ts';
import { Book } from './program.ts';
import type { Program, ProgramFormula, ProgramLine, ProgramValue, Source } from './program.ts';
import { hasLine, Regions } from './regions.ts';
import { linesOf, shown } from './result.ts';
import type { Roll } from './result.ts';
import { find, startOf, withCurrent, withDefinition, withName } from './scope.ts';
import type { Definition, Env, Rolled } from './scope.ts';
import type { BinaryNode, CallNode, Case, CheckNode, Condition, Declaration, DiceNode, Formula, MemberNode, NameNode, Node, Place } from './tree.ts';
import {
  behind, calculate, compare, diceBehind, facesOf, FORGOTTEN, groupOf, isSymbol, kept, linesKept, marked, notesOf, NOTHING, numberValue, rounded,
  sameText, textValue, together, totalOf, wordTest,
} from './values.ts';
import type { Arithmetic, DieFaces, FaceItem, NumberValue, Piece, PieceBehind, ResultLine, ResultsValue, SetValue, SingleValue, Symbols, Test, Tested, Value } from './values.ts';

export interface RollOptions extends Program {
  /** Gives a number from 0 up to 1, that is never 1. `Math.random` when absent. */
  readonly random?: () => number;
  /**
   * Throws dice, in the place of `random`: gives, for each number of sides, the side that fell, from 1. The dice that fall at the
   * same time come together. `numbers` has the number on each side of a die, for the ones that do not go from 1 up: null when
   * they do, and for symbols, or more than 1000 sides.
   */
  readonly throwDice?: (sides: readonly number[], numbers: readonly (readonly number[] | null)[]) => readonly number[];
  /** Gives the mean of the formula, as `.avg` does, and rolls nothing. */
  readonly average?: boolean;
  /** Lower limits than the ones of the notation. */
  readonly limits?: Partial<Limits>;
}

/** Rolls a formula. Throws a `DicerantoError` when it has an error. */
export function roll(text: string, options: RollOptions = {}): Roll {
  return new Roller(options).roll(text, options.average === true);
}

/** What the call of a function received. */
interface Received {
  readonly node: CallNode;
  readonly env: Env;
  readonly info: FunctionInfo;
  /** The dice, or the values to work on, with where each one is. */
  readonly main: { readonly node: Node; readonly value: Value }[];
  readonly values: Map<string, SingleValue>;
  readonly tests: Map<string, Test[]>;
  readonly rolled: Map<string, Rolled>;
  readonly nodes: Map<string, Given>;
  change: ((values: readonly SingleValue[]) => SingleValue) | null;
}

/** Which conditions a place takes: of dice, of lines, or of one value. */
type Among = 'dice' | 'lines' | 'value';

const MATH: Readonly<Record<string, (x: number) => number>> = {
  floor: (x) => Math.floor(rounded(x)), ceil: (x) => Math.ceil(rounded(x)), trunc: (x) => Math.trunc(rounded(x)), abs: Math.abs, sign: (x) => Math.sign(rounded(x)),
  sqrt: Math.sqrt, cbrt: Math.cbrt, exp: Math.exp, log: Math.log, log2: Math.log2, log10: Math.log10,
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
};

/** The highest, the lowest or the mean of a definition. */
type Question = 'max' | 'min' | 'avg';

class Roller {
  private readonly book: Book;
  private readonly regions: Regions;
  private readonly limits: Limits;
  private readonly throwDice: NonNullable<RollOptions['throwDice']>;
  private steps = 0;
  private levels = 0;
  private depth = 0;
  /** How many dice fell, and how many of them are different ones. */
  private fallen = 0;
  private dice = 0;

  constructor(options: RollOptions) {
    const { random = Math.random, throwDice, limits = {} } = options;
    this.book = new Book(options);
    this.regions = new Regions(this.book);
    const lower = (name: keyof Limits): number => Math.min(limits[name] ?? LIMITS[name], LIMITS[name]);
    this.limits = {
      dice: lower('dice'), faces: lower('faces'), steps: lower('steps'), text: lower('text'), lines: lower('lines'), tries: lower('tries'), levels: lower('levels'),
      depth: lower('depth'),
    };
    this.throwDice = throwDice ?? ((sides) => sides.map((n) => Math.floor(random() * n) + 1));
  }

  roll(text: string, average: boolean): Roll {
    const source = this.book.source(text, null);
    const env = startOf(source);
    let value: Value;
    try {
      value = average ? this.average(source.formula, env) : this.program(source.formula, env);
    } catch (error) {
      // The limit of depth comes first, but for a program that already used most of the stack.
      if (error instanceof Error && /call stack|recursion/i.test(error.message)) this.tooMuch('depth', source.formula, env);
      throw error;
    }
    return { title: source.formula.title, lines: linesOf(value), thrown: this.fallen };
  }

  private average({ declarations, result }: Formula, env: Env): Value {
    const { start, end } = result;
    const question: MemberNode = { type: 'member', start, end, of: result, name: 'avg', at: { start, end } };
    if (declarations.length > 0) this.fail('cannotAsk', question, env, { part: 'avg' });
    return numberValue(this.ask(result, 'avg', question, env));
  }

  // Errors and limits.

  private fail(code: ErrorCode, { start, end }: Place, { source }: Env, values: Record<string, string | number> = {}): never {
    const place = source.usedAt ?? { start, end };
    throw new DicerantoError([{ code, start: place.start, end: place.end, values: { part: source.text.slice(start, end), ...values }, repairs: [] }]);
  }

  private tooMuch(limit: keyof Limits, node: Place, env: Env): never {
    return this.fail('limit', node, env, { number: this.limits[limit] });
  }

  private step(node: Place, env: Env, steps = 1): void {
    this.steps += steps;
    if (this.steps > this.limits.steps) this.tooMuch('steps', node, env);
  }

  private finite(value: number, node: Place, env: Env): number {
    return Number.isFinite(value) ? value : this.fail('notANumber', node, env);
  }

  // Statements and regions.

  private program({ declarations, result }: { readonly declarations: readonly Declaration[]; readonly result: Node }, env: Env): Value {
    let inside = env;
    for (const declaration of declarations) {
      inside = declaration.parameters
        ? withDefinition(inside, declaration, infoOf(declaration, env.source.text))
        : withName(inside, declaration.name, { is: 'value', value: this.region(declaration.value, inside) });
    }
    return this.region(result, inside);
  }

  /** A part of a formula where the lines are shared. */
  private region(node: Node, env: Env): Value {
    const inside = plain(node);
    const now = env.current?.get(inside);
    if (now) return now;
    const sources = this.regions.sources(inside, env);
    if (sources.length === 0) return this.evaluate(inside, env);
    if (sources[0] === inside) return this.source(inside, env);
    return this.forLines(sources, env, (line) => this.evaluate(inside, line));
  }

  /** A part that gives results. What is inside of it can have results too, and then it runs for each one of them. */
  private source(node: Node, env: Env): Value {
    const inside = this.regions.sourcesInside(node, env);
    return inside.length === 0 ? this.evaluate(node, env) : this.forLines(inside, env, (line) => this.evaluate(node, line));
  }

  private forLines(sources: readonly Node[], env: Env, run: (env: Env) => Value): Value {
    const values = sources.map((node) => ({ node, value: this.source(node, env) }));
    return this.eachLine(values, env, run);
  }

  private eachLine(values: readonly { readonly node: Node; readonly value: Value }[], env: Env, run: (env: Env) => Value): Value {
    const wide = values.flatMap(({ node, value }) => (value.is === 'results' ? [{ node, lines: linesKept(value) }] : []));
    if (wide.length === 0) return run(withCurrent(env, new Map(values.map(({ node, value }) => [node, value as SingleValue]))));
    const [first] = wide;
    const other = wide.find(({ lines }) => lines.length !== first.lines.length);
    if (other) this.fail('differentSizes', other.node, env, { one: first.lines.length, other: other.lines.length });
    const named = wide.find(({ lines }) => lines.some(({ name }) => name !== null)) ?? first;
    return this.results(first.lines.map((_, i) => {
      this.step(first.node, env);
      const line = values.map(({ node, value }) => ({ node, value: value.is === 'results' ? wide.find((one) => one.node === node)!.lines[i].value : value }));
      return { name: named.lines[i].name, value: this.eachLine(line, env, run), out: false };
    }), first.node, env);
  }

  private results(lines: readonly ResultLine[], node: Place, env: Env): ResultsValue {
    const size = lines.reduce((sum, { value }) => sum + (value.is === 'results' ? value.size : 1), 0);
    if (size > this.limits.lines) this.tooMuch('lines', node, env);
    return { is: 'results', lines, size };
  }

  private listed(values: readonly Value[], node: Place, env: Env): ResultsValue {
    return this.results(values.map((value) => ({ name: null, value, out: false })), node, env);
  }

  /** A part of a calculation. Its results were already opened, so the ones that come now were not known before. */
  private one(node: Node, env: Env): SingleValue {
    const value = this.evaluate(node, env);
    return value.is === 'results' ? this.fail('lateResults', node, env) : value;
  }

  /** A region that has to give one value. */
  private single(node: Node, env: Env): SingleValue {
    const value = this.region(node, env);
    return value.is === 'results' ? this.fail('lineWithLines', node, env) : value;
  }

  private number(node: Node, env: Env): NumberValue {
    return this.asNumber(this.one(node, env), node, env);
  }

  private asNumber(value: Value, node: Place, env: Env): NumberValue {
    switch (value.is) {
      case 'number': return value;
      case 'set': return totalOf(value);
      case 'text': return this.fail('textAsNumber', node, env);
      case 'check': return this.fail('checkAsNumber', node, env);
      case 'nothing': return this.fail('nothingThere', node, env);
      default: return this.fail('lineWithLines', node, env);
    }
  }

  private whole(value: number, node: Place, env: Env): number {
    const whole = rounded(value);
    return Number.isInteger(whole) ? whole : this.fail('notWhole', node, env);
  }

  private amount(value: number, node: Place, env: Env): number {
    const whole = this.whole(value, node, env);
    return whole < 0 ? this.fail('negativeAmount', node, env) : whole;
  }

  private isTrue(value: SingleValue, node: Place, env: Env): boolean {
    if (value.is === 'check') return value.passed;
    if (value.is === 'text') this.fail('notACondition', node, env);
    return rounded(this.asNumber(value, node, env).value) !== 0;
  }

  // Values.

  private evaluate(node: Node, env: Env): Value {
    const now = env.current?.get(node);
    if (now) return now;
    this.step(node, env);
    if (this.depth === this.limits.depth) this.tooMuch('depth', node, env);
    this.depth++;
    const value = this.evaluateNow(node, env);
    this.depth--;
    return value;
  }

  private evaluateNow(node: Node, env: Env): Value {
    switch (node.type) {
      case 'number': return numberValue(node.value);
      case 'text': return textValue(node.value);
      case 'template': {
        let text = '';
        for (const part of node.parts) {
          text += part.type === 'text' ? part.value : this.written(this.one(part, env), part, env);
          if (text.length > this.limits.text) this.tooMuch('text', node, env);
        }
        return textValue(text);
      }
      case 'name': return this.name(node, env);
      case 'table': return this.table(node, env);
      case 'dice': return this.rollDice(node, env);
      case 'set': {
        const values = node.items.map((item) => ({ node: item, value: this.region(item, env) }));
        return this.join(values, true, env);
      }
      case 'group': {
        const [first] = node.items;
        if (node.items.length === 1 && first.title === null) return this.evaluate(first.value, env);
        return this.results(node.items.map(({ title, value }) => ({ name: title, value: this.region(value, env), out: false })), node, env);
      }
      case 'label': {
        const value = this.evaluate(node.of, env);
        if (value.is === 'set') this.step(node, env, value.pieces.length);
        return this.labelled(value, node.label);
      }
      case 'sign': {
        const value = this.number(node.value, env);
        return node.operator === '+' ? value : { ...changed(value, -value.value), labels: [] };
      }
      case 'not': return truth(!this.isTrue(this.one(node.value, env), node.value, env));
      case 'binary': return this.binary(node, env);
      case 'in': return truth(this.isIn(node.value, node.list, env));
      case 'check': return this.check(node, env);
      case 'repeat': return this.repeat(this.single(node.times, env), node.times, { is: 'rolled', node: node.body, env }, node, env);
      case 'conditional': return this.region(this.isTrue(this.one(node.test, env), node.test, env) ? node.yes : node.no, env);
      case 'switch': return this.choose(this.one(node.value, env), node.value, node.cases, env);
      case 'block': return this.program(node, env);
      case 'call': return this.call(node, env);
      case 'member': return this.member(node, env);
      default: return this.fail('unfinished', node, env);
    }
  }

  /** A value inside of a text. */
  private written(value: SingleValue, node: Place, env: Env): string {
    this.step(node, env, this.diceOf(value).length);
    return shown(value);
  }

  private diceOf(value: SingleValue): readonly PieceBehind[] {
    const total = value.is === 'set' ? totalOf(value) : value.is === 'check' ? value.total : value;
    return total.is === 'number' ? diceBehind(total.dice) : [];
  }

  private labelled(value: Value, label: string): Value {
    switch (value.is) {
      case 'results': return { ...value, lines: value.lines.map((line) => ({ ...line, value: this.labelled(line.value, label) })) };
      case 'set': return { ...value, pieces: value.pieces.map((piece) => ({ ...piece, labels: [...piece.labels, label] })) };
      case 'number': return { ...value, labels: [...value.labels, label], ...(value.one ? { one: { ...value.one, labels: [...value.one.labels, label] } } : {}) };
      case 'check': return { ...value, labels: [...value.labels, label] };
      default: return value;
    }
  }

  private name(node: NameNode, env: Env): Value {
    const binding = node.program ? undefined : find(env, node.name);
    switch (binding?.is) {
      case undefined: return this.ofProgram(this.book.value(node.name), node, env);
      case 'value': return binding.value;
      case 'rolled': return this.again(binding, node, env);
      case 'definition': return this.run(binding, new Map(), node, env);
      default: return this.fail('unknownName', node, env);
    }
  }

  private ofProgram(value: ProgramValue | undefined, node: Place, env: Env): Value {
    if (value === undefined) return this.fail('unknownName', node, env);
    if (typeof value === 'string') return textValue(value);
    return typeof value === 'number' ? numberValue(this.finite(value, node, env)) : this.saved(value, node, env);
  }

  private saved(value: ProgramFormula, node: Place, env: Env): Value {
    return value.roll ? this.rolledOutside(value.roll(), node, env) : this.formula(value.formula!, node, env);
  }

  /** What the program rolled by itself. Its dice are in the result, and are not dice of a set. */
  private rolledOutside(lines: readonly ProgramLine[], node: Place, env: Env): Value {
    const place = env.source.usedAt ?? { start: node.start, end: node.end };
    const values = lines.map(({ name, value, dice }): ResultLine => {
      if (typeof value === 'string') return { name, value: textValue(value), out: false };
      this.count(dice.length, node, env);
      const pieces = dice.map(({ faces, value: shows, kept: isKept }, i): Piece => {
        const id = ++this.dice;
        const known = facesOf([{ from: 1, to: faces, weight: 1 }]);
        return {
          value: shows, symbols: [], die: { id, faces: known, place, from: null }, behind: null, numeric: true, first: shows, labels: [], out: !isKept, critical: false, fumble: false,
          exploded: false, order: id, falls: [{ value: shows, symbols: [], counts: true, number: this.fallen - dice.length + i + 1 }],
        };
      });
      return { name, value: numberValue(this.finite(value, node, env), { dice: behind(pieces) }), out: false };
    });
    return values.length === 1 && values[0].name === null ? values[0].value : this.results(values, node, env);
  }

  private formula(text: string, node: Place, env: Env): Value {
    const source: Source = this.book.source(text, env.source.usedAt ?? { start: node.start, end: node.end });
    return this.deeper(node, env, () => this.program(source.formula, startOf(source)));
  }

  private deeper<T>(node: Place, env: Env, run: () => T): T {
    if (this.levels === this.limits.levels) this.tooMuch('levels', node, env);
    this.levels++;
    const value = run();
    this.levels--;
    return value;
  }

  private table({ name, ...node }: Extract<Node, { type: 'table' }>, env: Env): Value {
    const table = this.book.table(name);
    if (!table) return this.fail('unknownTable', node, env, { part: name });
    if ('roll' in table) return this.rolledOutside(table.roll(), node, env);
    const [side] = this.fall([table.sides], [null], node, env);
    return this.ofProgram(table.cell(side), node, env);
  }

  // Calculations.

  private binary(node: BinaryNode, env: Env): Value {
    const { operator, left, right } = node;
    switch (operator) {
      case '??': {
        const value = this.one(left, env);
        return value.is === 'nothing' ? this.region(right, env) : value;
      }
      case 'and': case 'or': {
        const first = this.isTrue(this.one(left, env), left, env);
        if (first === (operator === 'or')) return truth(first);
        const second = this.region(right, env);
        return truth(second.is === 'results' ? this.fail('lateResults', right, env) : this.isTrue(second, right, env));
      }
      case '..': {
        const [from, to] = this.range(node, env);
        const [low, high] = [Math.ceil(rounded(from)), Math.floor(rounded(to))];
        if (high - low >= this.limits.lines) this.tooMuch('lines', node, env);
        return this.listed(Array.from({ length: Math.max(0, high - low + 1) }, (_, i) => numberValue(low + i)), node, env);
      }
      case '==': case '!=': case '>': case '>=': case '<': case '<=': {
        const [a, b] = [this.one(left, env), this.one(right, env)];
        if (a.is === 'text' && b.is === 'text' && (operator === '==' || operator === '!=')) return truth(sameText(a.text, b.text) === (operator === '=='));
        return truth(compare(operator, this.asNumber(a, left, env).value, this.asNumber(b, right, env).value));
      }
      default: return this.arithmetic(operator, this.number(left, env), this.number(right, env), node, env);
    }
  }

  private arithmetic(operator: Arithmetic, a: NumberValue, b: NumberValue, node: BinaryNode, env: Env): NumberValue {
    if ((operator === '/' || operator === '%') && rounded(b.value) === 0) this.fail('divisionByZero', node.right, env);
    return joined(this.finite(calculate(operator, a.value, b.value), node, env), a, b);
  }

  /** The two ends of `a..b`. */
  private range(node: BinaryNode, env: Env): [number, number] {
    const ends = [node.left, node.right].map((end) => this.asNumber(this.single(end, env), end, env).value) as [number, number];
    if (compare('>', ends[0], ends[1])) this.fail('rangeBackwards', node, env);
    return ends;
  }

  private isIn(of: Node, list: Node, env: Env): boolean {
    const value = this.one(of, env);
    const inside = plain(list);
    if (inside.type === 'binary' && inside.operator === '..') {
      const [from, to] = this.range(inside, env);
      const { value: number } = this.asNumber(value, of, env);
      return compare('>=', number, from) && compare('<=', number, to);
    }
    const results = this.region(inside, env);
    if (results.is !== 'results') return this.fail('listAfterIn', list, env);
    return linesKept(results).map((line) => this.isSame(value, of, line.value, list, env)).includes(true);
  }

  private isSame(one: SingleValue, node: Place, other: Value, at: Place, env: Env): boolean {
    if (one.is === 'text' && other.is === 'text') return sameText(one.text, other.text);
    return compare('==', this.asNumber(one, node, env).value, this.asNumber(other, at, env).value);
  }

  private check(node: CheckNode, env: Env): Value {
    const { operator } = node;
    const total = this.number(node.total, env);
    const target = this.number(node.target, env);
    const step = node.step && this.number(node.step, env).value;
    if (step !== null && rounded(step) === 0) this.fail('divisionByZero', node.step!, env);
    const difference = operator === '<' || operator === '<=' ? target.value - total.value : total.value - target.value;
    return {
      is: 'check', total, target, operator, passed: compare(operator, total.value, target.value),
      margin: joined(this.finite(difference, node, env), total, target),
      steps: step === null ? null : Math.trunc(rounded(difference / step)) + 0,
      notes: together(total.notes, target.notes), labels: [],
    };
  }

  private choose(value: SingleValue, of: Node, cases: readonly Case[], env: Env): Value {
    if (value.is === 'nothing' || value.is === 'check') this.asNumber(value, of, env);
    const texts = cases.every((one) => one.value.type === 'text' || one.value.type === 'template');
    const tested = this.testedOf(value, of, env);
    const chosen = cases.find(({ test }) => test === null || this.test(test, 'value', env)(tested, groupOf([])));
    if (!texts) return chosen ? this.region(chosen.value, env) : this.fail('missingElse', of, env);
    if (value.is === 'text') return value;
    const number = this.asNumber(value, of, env);
    return chosen ? this.noted(number, this.written(this.single(chosen.value, env), chosen.value, env)) : number;
  }

  private noted<T extends NumberValue | SetValue | Extract<Value, { is: 'check' }>>(value: T, text: string): T {
    return { ...value, notes: together(value.notes, behind([{ text }])) };
  }

  // Dice.

  private count(dice: number, node: Place, env: Env): void {
    if (this.fallen + dice > this.limits.dice) this.tooMuch('dice', node, env);
    this.fallen += dice;
  }

  /** Throws dice at the same time, and gives the side of each one. */
  private fall(sides: readonly number[], numbers: readonly (readonly number[] | null)[], node: Place, env: Env): readonly number[] {
    this.count(sides.length, node, env);
    if (sides.length === 0) return [];
    const fallen = this.throwDice(sides, numbers);
    // Not an error of the formula.
    sides.forEach((most, i) => {
      if (!Number.isInteger(fallen[i]) || fallen[i] < 1 || fallen[i] > most) throw new RangeError(`A die of ${most} sides cannot give ${String(fallen[i])}.`);
    });
    return fallen;
  }

  private throwPieces(faces: readonly DieFaces[], node: Place, env: Env, from: readonly (number | null)[] = []): Piece[] {
    const place = env.source.usedAt ?? { start: node.start, end: node.end };
    const before = this.fallen;
    return this.fall(faces.map(({ sides }) => sides), faces.map(numbersOn), node, env).map((side, i) => {
      const { value, symbols } = faces[i].side(side);
      const id = ++this.dice;
      return {
        value, symbols, die: { id, faces: faces[i], place, from: from[i] ?? null }, behind: null, numeric: faces[i].highest !== null, falls: [{ value, symbols, counts: true, number: before + i + 1 }],
        first: value, labels: [], out: false, critical: false, fumble: false, exploded: false, order: id,
      };
    });
  }

  private rollDice(node: DiceNode, env: Env): SetValue {
    const given = node.amount && this.number(node.amount, env);
    const amount = given ? this.amount(given.value, node.amount, env) : 1;
    const faces = this.facesOf(node, env);
    if (this.fallen + amount > this.limits.dice) this.tooMuch('dice', node, env);
    const pieces = this.throwPieces(Array.from({ length: amount }, () => faces), node, env);
    return { is: 'set', pieces, many: amount > 1 || (given !== null && given.dice !== null), loose: false, notes: null, labels: [] };
  }

  private facesOf({ faces }: DiceNode, env: Env): DieFaces {
    const upTo = (from: number, to: number): DieFaces => facesOf([{ from, to, weight: 1 }]);
    const checked = (known: DieFaces): DieFaces => (known.sides > this.limits.faces ? this.tooMuch('faces', faces, env) : known);
    if (faces.kind === 'fate') return upTo(-1, 1);
    if (faces.kind !== 'list') {
      const count = faces.kind === 'expression' ? this.whole(this.number(faces.value, env).value, faces.value, env) : faces.count;
      return count < 1 ? this.fail('noFaces', faces.kind === 'expression' ? faces.value : faces, env) : checked(upTo(1, count));
    }
    const items = faces.faces.map((face): FaceItem => {
      const { shows } = face;
      let item: { from: number; to: number } | { shows: { value: number; symbols: { symbol: string; times: number }[] }; numeric: boolean };
      if ('from' in shows) {
        if (shows.from > shows.to) this.fail('rangeBackwards', face, env);
        item = { from: shows.from, to: shows.to };
      } else {
        const one = { value: 0, symbols: [] as { symbol: string; times: number }[] };
        let numeric = false;
        for (const term of shows) {
          if (term.type === 'symbol') {
            one.symbols.push({ symbol: term.symbol, times: term.times });
            continue;
          }
          one.value += term.type === 'number' ? term.value : this.number(term.value, env).value;
          numeric = true;
        }
        item = { shows: one, numeric };
      }
      return { ...item, weight: face.weight ? this.amount(this.number(face.weight, env).value, face.weight, env) : 1 };
    });
    const known = facesOf(items);
    return known.sides === 0 ? this.fail('noFaces', faces, env) : checked(known);
  }

  /** Everything in one set. */
  private join(values: readonly { readonly node: Place; readonly value: Value }[], opened: boolean, env: Env): SetValue {
    const pieces: Piece[] = [];
    const notes: SetValue['notes'][] = [];
    const calculation = (value: Value, node: Place): void => {
      const { value: total, dice, numeric, labels, notes: own } = this.asNumber(value.is === 'check' && !opened ? value.total : value, node, env);
      notes.push(own);
      pieces.push({
        value: total, die: null, behind: dice, symbols: [], numeric, falls: [], first: total, labels, out: false, critical: false, fumble: false, exploded: false,
        order: this.dice + (pieces.length + 1) / 100000,
      });
    };
    const add = (value: Value, node: Place): void => {
      if (value.is === 'set') {
        // Only the ones that are kept go in.
        pieces.push(...kept(value.pieces));
        notes.push(value.notes);
      } else if (value.is === 'number' && value.one) {
        const { one } = value;
        pieces.push(...diceBehind(value.dice).filter(({ die }) => die!.id === one.die.id).map((piece) => ({ ...piece, value: value.value, labels: value.labels, out: false })));
        notes.push(value.notes);
      } else {
        calculation(value, node);
      }
    };
    const open = (value: Value, node: Place): void => {
      if (value.is !== 'results') add(value, node);
      // In brackets the dice of each line go in, and in a call each line is one piece.
      else for (const line of linesKept(value)) if (opened) open(line.value, node); else calculation(line.value, node);
    };
    for (const { node, value } of values) open(value, node);
    if (values.length > 0) this.step(values[0].node, env, pieces.length);
    return { is: 'set', pieces, many: true, loose: true, notes: together(...notes), labels: [] };
  }

  // Conditions.

  private testedOf(value: Value, node: Place, env: Env): Tested {
    if (value.is === 'text') return { value: NaN, symbols: [], text: value.text };
    const total = value.is === 'check' ? value.total : this.asNumber(value, node, env);
    const symbols = (): Symbols[] => {
      const dice = diceBehind(total.dice);
      this.step(node, env, dice.length);
      return dice.flatMap((die) => (die.out ? [] : die.symbols));
    };
    return { value: total.value, get symbols() { return symbols(); } };
  }

  /** Any of the conditions is enough. */
  private anyTest(given: Given, among: Among, env: Env): Test {
    if (given.type === 'lambda') return this.fail('unexpected', given, env);
    const conditions: readonly Condition[] = given.type === 'conditions' ? given.conditions : [{ type: 'is', start: given.start, end: given.end, value: given }];
    const tests = conditions.map((condition) => this.test(condition, among, env));
    return (one, group) => tests.some((test) => test(one, group));
  }

  private test(condition: Condition, among: Among, env: Env): Test {
    const number = (tested: Tested): number => (tested.text === undefined ? tested.value : this.fail('textAsNumber', condition, env));
    if (condition.type === 'word') {
      const { word } = condition;
      if ((word === 'first' && among !== 'dice') || ((word === 'highest' || word === 'lowest') && among === 'value')) this.fail('onlyForDice', condition, env);
      const test = wordTest(word);
      return (one, group) => test({ ...one, value: number(one) }, group);
    }
    const { value: node } = condition;
    const inside = plain(node);
    if (condition.type === 'is' && inside.type === 'binary' && inside.operator === '..') {
      const [from, to] = this.range(inside, env);
      return (one) => compare('>=', number(one), from) && compare('<=', number(one), to);
    }
    const operator = condition.type === 'compare' ? condition.operator : '==';
    const value = this.region(node, env);
    const testFor = (against: Value): Test => {
      if (against.is === 'text') {
        if (operator !== '==' && operator !== '!=') this.fail('textAsNumber', node, env);
        return (one) => isSymbol(one, against.text) === (operator === '==');
      }
      const limit = this.asNumber(against, node, env).value;
      return (one) => compare(operator, number(one), limit);
    };
    // A name can hold a list: any of its values is enough.
    if (value.is !== 'results' || condition.type === 'compare') return testFor(value);
    const tests = linesKept(value).map((line) => testFor(line.value));
    return (one, group) => tests.some((test) => test(one, group));
  }

  // Calls.

  /** Rolls again what a function received to roll. */
  private again({ node: body, env: inside }: Rolled, node: Place, env: Env): Value {
    return this.deeper(node, env, () => this.region(body, inside));
  }

  /** What was already rolled cannot be rolled again. */
  private rolledFor(node: Node, env: Env): Rolled {
    const inside = plain(node);
    const binding = inside.type === 'name' && !inside.program ? find(env, inside.name) : undefined;
    if (binding?.is === 'value' && (binding.value.is === 'results' || this.diceOf(binding.value).length > 0)) this.fail('alreadyRolled', inside, env);
    return { is: 'rolled', node, env };
  }

  private call(node: CallNode, env: Env, of?: SingleValue): Value {
    const target = this.regions.target(node, env);
    if (!target) return this.fail('unknownFunction', node.at, env, { part: node.name });
    if (target.is === 'program') return this.saved(target.value, node, env);
    if (target.is === 'rolled') return this.again(target, node, env);
    const { info } = target;
    const received = this.receive(node, info, bind(node, info), env, of);
    return target.is === 'definition' ? this.callDefinition(target, received) : this.callNotation(received);
  }

  /** Works out the arguments, from left to right, but for the ones that the function rolls. */
  private receive(node: CallNode, info: FunctionInfo, bound: readonly Bound[], env: Env, of?: SingleValue): Received {
    const received: Received = { node, env, info, main: [], values: new Map(), tests: new Map(), rolled: new Map(), nodes: new Map(), change: null };
    const [first] = info.parameters;
    const many = info.kind === 'one' && mainOf(bound, info).length > 1;
    for (const { parameter, value: given } of bound) {
      const { name, takes } = parameter;
      received.nodes.set(name, given);
      const isMain = parameter === first && info.kind !== 'places';
      if (takes === 'rolled') {
        const rolled = this.rolledFor(given as Node, env);
        if (isMain) received.main.push({ node: given as Node, value: NOTHING });
        received.rolled.set(isMain ? `${name} ${received.main.length}` : name, rolled);
      } else if (isMain) {
        const inside = given as Node;
        const value = given === node.of && of ? of : info.kind === 'one' && !many ? this.one(inside, env) : this.region(inside, env);
        received.main.push({ node: inside, value });
      } else if (takes === 'condition') {
        const [only] = mainOf(bound, info);
        const lines = received.main[0]?.value.is === 'results' && (node.form !== 'call' || mainOf(bound, info).length === 1) && only !== undefined;
        received.tests.set(name, [...(received.tests.get(name) ?? []), this.anyTest(given, info.kind === 'places' ? 'value' : lines ? 'lines' : 'dice', env)]);
      } else if (takes === 'function') {
        received.change = this.changer(given, info.name === 'reduce' ? 2 : 1, env);
      } else if (name !== 'places' || info.name !== 'slice') {
        received.values.set(name, takes === 'value' || takes === 'text' ? this.one(given as Node, env) : this.single(given as Node, env));
      }
    }
    return received;
  }

  /** `x => x + 1`, or the name of a function of the formula. */
  private changer(given: Given, count: number, env: Env): (values: readonly SingleValue[]) => SingleValue {
    const single = (value: Value): SingleValue => (value.is === 'results' ? this.fail('lineWithLines', given, env) : value);
    if (given.type === 'lambda') {
      const { parameters, body } = given;
      const wrong = parameters.length > count ? 'tooManyArguments' : parameters.length < count ? 'missingArgument' : null;
      if (wrong) this.fail(wrong, given, env, { number: count, name: 'x' });
      return (values) => {
        this.step(given, env);
        return this.single(body, parameters.reduce((inside, name, i) => withName(inside, name, { is: 'value', value: values[i] }), env));
      };
    }
    const definition = given.type === 'name' && !given.program ? find(env, given.name) : undefined;
    if (definition?.is !== 'definition') return this.fail('unknownFunction', given, env);
    const parameters = definition.declaration.parameters!;
    if (parameters.length < count) this.fail('tooManyArguments', given, env, { number: parameters.length });
    const missing = parameters.slice(count).find(({ standard }) => standard === null);
    if (missing) this.fail('missingArgument', given, env, { name: missing.name });
    return (values) => {
      this.step(given, env);
      const args = new Map<string, Value>();
      values.forEach((value, i) => {
        const { name, kind } = parameters[i];
        if (kind === 'rolled') this.fail('alreadyRolled', given, env);
        args.set(name, kind === 'set' ? this.join([{ node: given, value }], true, env) : value);
      });
      return single(this.run(definition, args, given, env));
    };
  }

  private callDefinition(definition: Definition, { node, env, info, main, values, rolled }: Received): Value {
    const [first] = info.parameters;
    const args = new Map<string, Value | Rolled>([...values, ...rolled]);
    if (info.kind === 'one' && main.length > 0) {
      const isRolled = first.takes === 'rolled';
      const run = (value: Value | Rolled): Value => this.run(definition, new Map([[first.name, value]]), node, env);
      const each = main.map(({ value }, i) => (isRolled ? run(rolled.get(`${first.name} ${i + 1}`)!) : this.lifted(value, node, env, run)));
      return each.length === 1 ? each[0] : this.listed(each, node, env);
    }
    if (info.kind === 'dice') {
      const [only] = main;
      args.set(first.name, main.length === 1 && only.value.is === 'set' ? { ...only.value, loose: true, many: true } : this.setOf(only, main, env));
    }
    return this.run(definition, args, node, env);
  }

  /** The body of a function of the formula, with its arguments. */
  private run(definition: Definition, args: ReadonlyMap<string, Value | Rolled>, node: Place, env: Env): Value {
    return this.deeper(node, env, () => {
      let inside = definition.env;
      for (const { name, standard } of definition.declaration.parameters!) {
        const given = args.get(name) ?? (standard ? this.region(standard, inside) : undefined);
        if (given === undefined) return this.fail('definitionWithParameters', node, env);
        inside = withName(inside, name, given.is === 'rolled' ? given : { is: 'value', value: given });
      }
      return this.region(definition.declaration.value, inside);
    });
  }

  private lifted(value: Value, node: Place, env: Env, run: (value: SingleValue) => Value): Value {
    if (value.is !== 'results') return run(value);
    return this.results(linesKept(value).map((line) => ({ ...line, value: this.lifted(line.value, node, env, run) })), node, env);
  }

  /** The dice of a function that acts on dice. */
  private setOf(only: Received['main'][number] | undefined, main: Received['main'], env: Env): SetValue {
    if (main.length !== 1 || only === undefined || only.value.is === 'results') return this.join(main, false, env);
    if (only.value.is === 'set') return only.value;
    this.asNumber(only.value, only.node, env);
    return this.fail('calculationAsDice', only.node, env);
  }

  private callNotation(received: Received): Value {
    const { info, main, node, env } = received;
    switch (info.kind) {
      case 'dice': return this.ofDice(received);
      case 'sums': return this.ofSums(received);
      case 'one': {
        const each = main.map(({ value, node: at }, i) => {
          const rolled = received.rolled.get(`${info.parameters[0].name} ${i + 1}`);
          return rolled ? this.advantage(info.name === 'adv', rolled, at, env) : this.lifted(value, node, env, (one) => this.ofOne(received, one, at));
        });
        return each.length === 1 ? each[0] : this.listed(each, node, env);
      }
      default: return this.ofPlaces(received);
    }
  }

  // Functions of dice, and of lines.

  private ofDice(received: Received): Value {
    const { node, env, info, main } = received;
    const [only] = main;
    let list: List;
    let set: SetValue | null = null;
    if (main.length === 1 && only.value.is === 'results' && (info.lines || node.form !== 'call')) {
      if (!info.lines) this.fail('onlyForDice', node.at, env, { part: node.form === 'alias' ? env.source.text.slice(node.at.start, node.at.end) : info.name });
      list = listOfLines(only.value, (value) => this.testedOf(value, only.node, env));
    } else {
      set = this.setOf(only, main, env);
      list = listOfSet(set);
    }
    this.step(node, env, set ? set.pieces.length : list.size);
    if (set && !info.lines) return this.onlyDice(received, set);
    return this.ofList(received, list, set);
  }

  private ofList(received: Received, list: List, set: SetValue | null): Value {
    const { node, env, info: { name }, tests, values } = received;
    const passing = (parameter = 'on'): Set<number> => placesThat(anyOf(tests.get(parameter) ?? []), list.tested());
    const dice = (): Partial<NumberValue> => (set ? { dice: behind(set.pieces), notes: set.notes } : { dice: this.diceOfLines(list) });
    switch (name) {
      case 'keepHighest': case 'keepLowest': case 'keepMiddle': case 'dropHighest': case 'dropLowest': {
        const amount = this.wholeOf(received, 'amount', 1);
        const chosen = placesKept(name, list.tested(), amount);
        const result = list.keep((place) => chosen.has(place));
        const one = name.startsWith('keep') && amount <= 1 && !this.hasDice(values.get('amount'));
        return result.is === 'set' && one ? { ...result, many: false } : result;
      }
      case 'keep': case 'drop': case 'except': {
        const places = passing();
        return list.keep((place) => places.has(place) === (name === 'keep'));
      }
      case 'slice': {
        const places = this.placesOf(received, list.size);
        return list.keep((place) => places(place + 1));
      }
      case 'reverse': return list.sort(Array.from({ length: list.size }, (_, i) => list.size - 1 - i));
      case 'sortUp': case 'sortDown': return list.sort(placesBy(list.tested(), name === 'sortUp' ? 1 : -1));
      case 'map': return this.map(received, list, set);
      case 'count': {
        const fails = passing('fail');
        const passed = passing();
        return numberValue(passed.size - fails.size, dice());
      }
      case 'size': return numberValue(list.size, dice());
      case 'all': return numberValue(passing().size === list.size ? 1 : 0, dice());
      case 'any': return numberValue(passing().size > 0 ? 1 : 0, dice());
      case 'each': return this.listed(this.listable(list, node, env).values(), node, env);
      case 'first': return list.values()[0] ?? NOTHING;
      case 'last': return list.values()[list.size - 1] ?? NOTHING;
      case 'at': {
        const place = this.whole(this.valueOf(received, 'place').value, received.nodes.get('place')!, env);
        return list.values()[place < 0 ? list.size + place : place - 1] ?? NOTHING;
      }
      default: {
        const [first, ...rest] = list.values();
        if (!first) return NOTHING;
        const start = first.is === 'results' ? this.fail('lineWithLines', node, env) : first;
        return rest.reduce<SingleValue>((sum, next) => received.change!([sum, next.is === 'results' ? this.fail('lineWithLines', node, env) : next]), start);
      }
    }
  }

  /** A set cannot be opened in more lines than a result can have. */
  private listable(list: List, node: Place, env: Env): List {
    return list.size > this.limits.lines ? this.tooMuch('lines', node, env) : list;
  }

  private diceOfLines(list: List): NumberValue['dice'] {
    const diceOf = (value: Value): NumberValue['dice'] => {
      if (value.is === 'number') return value.dice;
      if (value.is === 'set') return behind(value.pieces);
      return value.is === 'check' ? value.total.dice : value.is === 'results' ? together(...value.lines.map((line) => diceOf(line.value))) : null;
    };
    return together(...list.values().map(diceOf));
  }

  private hasDice(value: SingleValue | undefined): boolean {
    return value?.is === 'set' || (value?.is === 'number' && value.dice !== null);
  }

  private valueOf(received: Received, name: string): NumberValue {
    const { values, nodes, env } = received;
    const value = values.get(name);
    return value ? this.asNumber(value, nodes.get(name)!, env) : this.fail('missingArgument', received.node.at, env, { part: received.info.name, name });
  }

  /** An amount, that is a whole number from 0 up. */
  private wholeOf(received: Received, name: string, standard: number): number {
    if (!received.values.has(name)) return standard;
    return this.amount(this.valueOf(received, name).value, received.nodes.get(name)!, received.env);
  }

  /** The places of `slice`: a range, a list or one. The ones below 0 are from the end. */
  private placesOf({ nodes, env }: Received, size: number): (place: number) => boolean {
    const node = nodes.get('places') as Node;
    const inside = plain(node);
    if (inside.type === 'binary' && inside.operator === '..') {
      const [from, to] = this.range(inside, env);
      return (place) => (place >= from && place <= to) || (place - size - 1 >= from && place - size - 1 <= to);
    }
    const value = this.region(node, env);
    const all = value.is === 'results' ? linesKept(value).map((line) => line.value) : [value];
    const places = new Set(all.map((one) => this.whole(this.asNumber(one, node, env).value, node, env)));
    return (place) => places.has(place) || places.has(place - size - 1);
  }

  private map(received: Received, list: List, set: SetValue | null): Value {
    const { node, env, main, change } = received;
    const values = list.values().map((value) => change!([value.is === 'results' ? this.fail('lineWithLines', main[0].node, env) : value]));
    let place = 0;
    if (!set) {
      const { lines } = main[0].value as ResultsValue;
      return this.results(lines.map((line) => (line.out ? line : { ...line, value: values[place++] })), node, env);
    }
    const pieces = set.pieces.map((piece): Piece => {
      if (piece.out) return piece;
      const { value, dice, numeric } = this.asNumber(values[place++], received.nodes.get('change')!, env);
      return { ...piece, value, behind: together(piece.behind, dice), numeric: piece.numeric || numeric };
    });
    return { ...set, pieces };
  }

  // Functions only of dice.

  private onlyDice(received: Received, set: SetValue): Value {
    const { node, env, info: { name }, tests } = received;
    const again = /^(explode|compound|penetrate|compoundPenetrate|rerollRepeated|reroll)(Once)?$/.exec(name);
    if (again) return this.rollAgain(received, set, again[1], again[2] !== undefined);
    const test = tests.has('on') ? placesThat(anyOf(tests.get('on')!), kept(set.pieces)) : null;
    let place = 0;
    const change = (run: (piece: Piece) => Partial<Piece>): SetValue => ({
      ...set, pieces: set.pieces.map((piece) => (piece.out || (test && !test.has(place++)) ? piece : { ...piece, ...run(piece) })),
    });
    const number = (parameter: string): number => this.valueOf(received, parameter).value;
    switch (name) {
      case 'atLeast': { const least = number('value'); return change(({ value }) => ({ value: Math.max(value, least) })); }
      case 'atMost': { const most = number('value'); return change(({ value }) => ({ value: Math.min(value, most) })); }
      case 'add': { const more = number('value'); return change(({ value }) => ({ value: this.finite(value + more, node, env) })); }
      case 'replace': { const to = number('to'); return change(() => ({ value: to, symbols: [] })); }
      case 'critical': return change(() => ({ critical: true }));
      case 'fumble': return change(() => ({ fumble: true }));
      default: return this.fail('functionNotHere', node.at, env, { part: name });
    }
  }

  private rollAgain(received: Received, set: SetValue, name: string, once: boolean): SetValue {
    const { node, env, tests, rolled, values, main } = received;
    const part = node.form === 'alias' ? env.source.text.slice(node.at.start, node.at.end) : received.info.name;
    const dice = kept(set.pieces);
    if (dice.some(({ die }) => die === null)) this.fail('onlyForDice', node.form === 'alias' ? node.at : main[0].node, env, { part });
    const test = tests.has('on') ? anyOf(tests.get('on')!) : null;
    const times = once ? 1 : this.wholeOf(received, 'times', Infinity);
    const limit = this.wholeOf(received, 'limit', Infinity);
    const table: Table = {
      tries: this.limits.tries,
      tooManyTries: () => this.tooMuch('tries', node.at, env),
      throwAll: (faces, from) => {
        this.step(node, env, faces.length);
        return this.throwPieces(faces, node, env, from);
      },
      throwAgain: (pieces) => {
        this.step(node, env, pieces.length);
        const before = this.fallen;
        const sides = this.fall(pieces.map(({ die }) => die!.faces.sides), pieces.map(({ die }) => numbersOn(die!.faces)), node, env);
        return pieces.map((piece, i) => {
          const { value, symbols } = piece.die!.faces.side(sides[i]);
          return { ...piece, value, symbols, falls: [{ value, symbols, counts: true, number: before + i + 1 }] };
        });
      },
    };
    if (name.startsWith('reroll')) {
      const repeated = name === 'rerollRepeated';
      if (!test && !repeated && dice.length > 0 && dice.every(({ die }) => die!.faces.lowest === null)) this.fail('impossibleCondition', node.at, env);
      return { ...set, pieces: reroll(set.pieces, table, { test, repeated, times, limit }) };
    }
    if (!test && dice.length > 0 && dice.every(({ die }) => (die!.faces.highest ?? 0) <= 0)) this.fail('noHighestFace', node.at, env);
    const penetrate = values.has('penetrate') ? this.valueOf(received, 'penetrate').value : /penetrate/i.test(name) ? 1 : 0;
    const into = rolled.get('into');
    return {
      ...set,
      many: set.many || !/^compound/.test(name),
      pieces: explode(set.pieces, table, {
        test, times, limit, penetrate, compound: name.startsWith('compound'),
        into: into ? (from) => this.newDice(into, from, node, env, received.nodes.get('into')!) : null,
      }),
    };
  }

  /** What an explosion rolls in the place of the same die. */
  private newDice(into: Rolled, from: number, node: Place, env: Env, at: Place): Piece[] {
    const value = this.again(into, node, env);
    const pieces = value.is === 'set' ? kept(value.pieces) : [];
    if (value.is !== 'set' || pieces.some(({ die }) => die === null)) this.fail('onlyForDice', at, env);
    return pieces.map((piece) => ({ ...piece, die: { ...piece.die!, from } }));
  }

  // Functions that sum up.

  private ofSums({ node, env, info: { name }, main }: Received): Value {
    const all: { value: NumberValue; from: SingleValue }[] = [];
    const add = (value: Value, at: Node, isLine: boolean): void => {
      if (value.is === 'results') {
        if (isLine && name !== 'sum') this.fail('lineWithLines', at, env);
        for (const line of linesKept(value)) add(line.value, at, true);
      } else if (value.is === 'set' && name !== 'sum' && !isLine && value.loose) {
        listOfSet(value).values().forEach((one) => all.push({ value: one as NumberValue, from: one as NumberValue }));
      } else if (value.is === 'set' && name !== 'sum' && !isLine && value.many) {
        this.fail('looseOrTotal', at, env);
      } else if (value.is === 'check' && (name === 'max' || name === 'min')) {
        all.push({ value: value.total, from: value });
      } else {
        const total = this.asNumber(value, at, env);
        all.push({ value: total, from: total });
      }
    };
    for (const { node: at, value } of main) add(value, at, false);
    this.step(node, env, all.length);
    const numbers = all.map(({ value }) => value.value);
    const dice = together(...all.map(({ value }) => value.dice));
    const notes = together(...all.map(({ value }) => value.notes));
    const numeric = all.length === 0 || all.some(({ value }) => value.numeric);
    if (name === 'sum') return numberValue(this.finite(numbers.reduce((a, b) => a + b, 0), node, env), { dice: marked(dice, FORGOTTEN), notes, numeric });
    if (all.length === 0) return NOTHING;
    if (name === 'hypot') return numberValue(this.finite(Math.hypot(...numbers), node, env), { dice, notes });
    const places = placesBy(all.map(({ value }, order) => ({ value: value.value, symbols: [], order })), name === 'max' ? -1 : 1);
    if (name !== 'median') return withoutPlace(all[places[0]].from);
    const middle = places.length / 2;
    if (places.length % 2 === 1) return withoutPlace(all[places[Math.floor(middle)]].value);
    const [a, b] = [all[places[middle - 1]].value, all[places[middle]].value];
    return joined(this.finite((a.value + b.value) / 2, node, env), a, b);
  }

  // Functions of one value.

  private ofOne(received: Received, value: SingleValue, at: Place): Value {
    const { node, env, info: { name }, values, nodes } = received;
    if (name === 'note') {
      if (value.is === 'text' || value.is === 'nothing') return this.asNumber(value, at, env);
      const text = this.written(values.get('text') ?? this.fail('missingArgument', node.at, env, { part: name, name: 'text' }), node, env);
      if (text.length > this.limits.text) this.tooMuch('text', nodes.get('text')!, env);
      return this.noted(value, text);
    }
    const number = this.asNumber(value, at, env);
    if (name !== 'round') return changed(number, this.finite(MATH[name](number.value), node, env));
    const digits = this.wholeOf(received, 'digits', 0);
    // Numbers have 10 places when they are rounded.
    if (digits >= 10) return changed(number, rounded(number.value));
    const power = 10 ** digits;
    const higher = rounded(number.value) * power;
    return changed(number, Number.isFinite(higher) ? Math.floor(rounded(higher) + 0.5) / power : number.value);
  }

  private advantage(high: boolean, rolled: Rolled, at: Place, env: Env): Value {
    const [first, second] = [0, 1].map(() => {
      const value = this.again(rolled, at, env);
      if (value.is === 'results') this.fail('lineWithLines', at, env);
      return value.is === 'check' ? { value, total: value.total.value } : { value: this.asNumber(value, at, env), total: this.asNumber(value, at, env).value };
    });
    const other = high ? compare('>', second.total, first.total) : compare('<', second.total, first.total);
    return withoutPlace((other ? second : first).value);
  }

  // Functions with places.

  private ofPlaces(received: Received): Value {
    const { node, env, info: { name }, rolled, tests } = received;
    if (name === 'repeat') return this.repeat(received.values.get('times')!, received.nodes.get('times')!, rolled.get('body')!, node, env);
    if (name === 'until') {
      const body = rolled.get('body')!;
      const at = received.nodes.get('body')!;
      const test = anyOf(tests.get('on')!);
      for (let tries = 1; tries <= this.limits.tries; tries++) {
        const value = this.again(body, node, env);
        if (value.is === 'results') this.fail('lineWithLines', at, env);
        if (!test(this.testedOf(value, at, env), groupOf([]))) continue;
        return value.is === 'text' ? value : { ...(value.is === 'check' ? value : this.asNumber(value, at, env)), tries };
      }
      return this.tooMuch('tries', node, env);
    }
    const [one, other] = received.info.parameters.map((parameter) => this.valueOf(received, parameter.name));
    return joined(this.finite(name === 'pow' ? one.value ** other.value : Math.atan2(one.value, other.value), node, env), one, other);
  }

  private repeat(times: SingleValue, at: Place, body: Rolled, node: Place, env: Env): Value {
    const amount = this.amount(this.asNumber(times, at, env).value, at, env);
    if (amount > this.limits.lines) this.tooMuch('lines', at, env);
    this.rolledFor(body.node, body.env);
    return this.listed(Array.from({ length: amount }, () => {
      this.step(node, env);
      return this.region(body.node, body.env);
    }), node, env);
  }

  // Members.

  private member(node: MemberNode, env: Env): Value {
    const path = this.regions.path(node, env);
    if (path !== null) return this.ofProgram(this.book.value(path), node, env);
    const key = nameKey(node.name);
    if (this.regions.isQuestion(node, env)) return numberValue(this.ask(node.of, key as Question, node, env));
    if (hasLine(this.regions.linesOf(node.of, env), key)) return this.line(this.region(node.of, env), key, node, env);
    if (MEMBERS.has(key)) {
      const of = this.one(node.of, env);
      if (of.is === 'nothing') this.fail('nothingThere', node.of, env);
      const value = this.memberOf(of, key);
      if (value) {
        // It went through all of them.
        this.step(node, env, this.diceOf(of).length);
        return value;
      }
      return this.regions.target(asCall(node), env) ? this.call(asCall(node), env, of) : this.fail('unknownMember', node.at, env, { part: node.name });
    }
    if (this.regions.target(asCall(node), env)) {
      if (key !== 'max' && key !== 'min') return this.call(asCall(node), env);
      return this.fail('questionToRolled', node.at, env, { part: node.name });
    }
    return this.fail(key === 'avg' ? 'questionToRolled' : 'unknownMember', node.at, env, { part: node.name });
  }

  private line(value: Value, key: string, node: MemberNode, env: Env): Value {
    if (value.is !== 'results') return this.fail('unknownMember', node.at, env, { part: node.name });
    const line = value.lines.find(({ name }) => name !== null && nameKey(name) === key);
    if (line) return line.out ? NOTHING : line.value;
    return this.results(linesKept(value).map((one) => ({ ...one, value: this.line(one.value, key, node, env) })), node, env);
  }

  private memberOf(value: SingleValue, key: string): Value | null {
    if (value.is === 'text' || value.is === 'nothing') return null;
    if (value.is === 'check') {
      switch (key) {
        case 'total': return value.total;
        case 'target': return value.target;
        case 'passed': return truth(value.passed);
        case 'margin': return value.margin;
        case 'steps': return value.steps === null ? NOTHING : numberValue(value.steps);
        default:
      }
    }
    const { notes, tries } = value;
    const dice = (): PieceBehind[] => this.diceOf(value).filter(({ forgotten }) => !forgotten);
    const isMarked = (mark: 'critical' | 'fumble'): Value => truth(this.diceOf(value).some((piece) => !piece.out && !piece.forgotten && piece[mark]));
    switch (key) {
      case 'dice': return value.is === 'set' ? value : { is: 'set', pieces: dice(), many: true, loose: false, notes: null, labels: [] };
      case 'iscritical': return isMarked('critical');
      case 'isfumble': return isMarked('fumble');
      case 'note': {
        const all = notesOf(notes);
        return all.length === 0 ? NOTHING : textValue(all.join(', '));
      }
      case 'tries': return tries === undefined ? NOTHING : numberValue(tries);
      default:
    }
    if (value.is !== 'number' || !value.one) return null;
    const { die, index, labels } = value.one;
    if (key === 'faces') return numberValue(die.faces.count);
    if (key === 'index') return numberValue(index);
    if (key === 'label') return labels.length === 0 ? NOTHING : textValue(labels.join(', '));
    return null;
  }

  // Questions to a definition: they roll nothing.

  private ask(node: Node, question: Question, at: MemberNode, env: Env): number {
    const cannot = (): never => this.fail('cannotAsk', at.at, env, { part: at.name });
    /** The values of the pieces of a set, or the total of a calculation. */
    const answer = (part: Node, of: Question, inside: Env): readonly number[] => {
      this.step(part, inside);
      const total = (one: Node, asked = of): number => answer(one, asked, inside).reduce((a, b) => a + b, 0);
      const opposite = of === 'max' ? 'min' : of === 'min' ? 'max' : 'avg';
      const fixed = (one: Node): boolean => !this.canRoll(one, inside);
      const saved = (one: Node): readonly number[] | null => {
        const text = this.regions.saved(one, inside);
        if (text === null) return null;
        const source = this.book.source(text, inside.source.usedAt ?? { start: one.start, end: one.end });
        if (source.formula.declarations.length > 0) return cannot();
        return this.deeper(one, inside, () => answer(source.formula.result, of, startOf(source)));
      };
      const known = (one: Node): number => (fixed(one) ? this.asNumber(this.region(one, inside), one, inside).value : cannot());
      switch (part.type) {
        case 'dice': {
          const amount = part.amount ? this.amount(known(part.amount), part.amount, inside) : 1;
          if (part.faces.kind === 'expression' && !fixed(part.faces.value)) return cannot();
          const { highest, lowest, mean } = this.facesOf(part, inside);
          if (amount > this.limits.dice) this.tooMuch('dice', part, inside);
          this.step(part, inside, amount);
          return Array.from({ length: amount }, () => (of === 'avg' ? mean : (of === 'max' ? highest : lowest) ?? 0));
        }
        case 'group': return part.items.length === 1 && part.items[0].title === null ? answer(part.items[0].value, of, inside) : cannot();
        case 'label': return answer(part.of, of, inside);
        case 'set': return part.items.flatMap((item) => [...answer(item, of, inside)]);
        case 'sign': return [part.operator === '-' ? -total(part.value, opposite) : total(part.value)];
        case 'binary': {
          const { left, right, operator } = part;
          if (operator === '+') return [total(left) + total(right)];
          if (operator === '-') return [total(left) - total(right, opposite)];
          if (operator !== '*' && operator !== '/') return fixed(part) ? [known(part)] : cannot();
          const [factor, other] = operator === '*' && fixed(left) ? [left, right] : [right, left];
          const by = known(factor);
          if (operator === '/' && rounded(by) === 0) this.fail('divisionByZero', factor, inside);
          const value = total(other, by < 0 ? opposite : of);
          return [this.finite(operator === '*' ? value * by : value / by, part, inside)];
        }
        case 'name': {
          const binding = part.program ? undefined : find(inside, part.name);
          if (binding?.is === 'rolled') return answer(binding.node, of, binding.env);
          if (binding?.is === 'definition') return this.deeper(part, inside, () => answer(binding.declaration.value, of, binding.env));
          return saved(part) ?? [known(part)];
        }
        case 'call': case 'member': return saved(part) ?? this.askCall(part, of, inside, (one) => answer(one, of, inside), known, cannot);
        default: return fixed(part) ? [known(part)] : cannot();
      }
    };
    return this.finite(answer(node, question, env).reduce((a, b) => a + b, 0), at, env);
  }

  private askCall(part: CallNode | MemberNode, question: Question, env: Env, answer: (node: Node) => readonly number[], known: (node: Node) => number, cannot: () => never): readonly number[] {
    const node = part.type === 'member' ? asCall(part) : part;
    if (!this.canRoll(part, env)) return [known(part)];
    const target = part.type === 'member' && (this.regions.path(part, env) !== null || MEMBERS.has(nameKey(part.name))) ? null : this.regions.target(node, env);
    if (target?.is === 'definition' && target.declaration.parameters!.length === 0) return answer({ type: 'name', start: node.start, end: node.end, name: node.name, program: false });
    if (target?.is !== 'notation') return cannot();
    const { info } = target;
    const choosing = /^(keep|drop)(Highest|Lowest|Middle)$/.test(info.name);
    if (!choosing && !['add', 'atLeast', 'atMost'].includes(info.name)) return cannot();
    if (question === 'avg' && info.name !== 'add') return cannot();
    const bound = bind(node, info);
    const values = mainOf(bound, info).flatMap((one) => [...answer(one)]);
    this.step(node, env, values.length);
    const argument = bound.find(({ parameter }) => parameter === info.parameters[1])?.value as Node | undefined;
    const value = argument ? known(argument) : 1;
    if (info.name === 'add') return values.map((one) => one + value);
    if (info.name === 'atLeast') return values.map((one) => Math.max(one, value));
    if (info.name === 'atMost') return values.map((one) => Math.min(one, value));
    const chosen = placesKept(info.name, values.map((one, order) => ({ value: one, symbols: [], order })), this.amount(value, argument ?? node, env));
    return values.filter((_, i) => chosen.has(i));
  }

  /** Whether a part has something that rolls, or that already did. */
  private canRoll(node: Node, env: Env): boolean {
    switch (node.type) {
      case 'number': case 'text': return false;
      case 'name': {
        const binding = node.program ? undefined : find(env, node.name);
        if (binding?.is === 'value') return binding.value.is === 'results' || this.hasDice(binding.value);
        return binding !== undefined || typeof this.book.value(node.name) === 'object';
      }
      case 'group': return node.items.some(({ value }) => this.canRoll(value, env));
      case 'label': return this.canRoll(node.of, env);
      case 'sign': return this.canRoll(node.value, env);
      case 'binary': return this.canRoll(node.left, env) || this.canRoll(node.right, env);
      case 'member': return this.regions.path(node, env) === null ? this.canRoll(node.of, env) : this.regions.saved(node, env) !== null;
      case 'call': {
        const target = this.regions.target(node, env);
        if (target?.is !== 'notation' || (node.of && this.canRoll(node.of, env))) return true;
        return node.args.some(({ value }) => value.type === 'conditions' || value.type === 'lambda' || this.canRoll(value, env));
      }
      default: return true;
    }
  }
}

const known = new WeakMap<DieFaces, readonly number[] | null>();

/** The number on each side of a die, for `throwDice`. */
function numbersOn(faces: DieFaces): readonly number[] | null {
  let numbers = known.get(faces);
  if (numbers === undefined) {
    const { sides } = faces;
    const shown = sides > 1000 ? [] : Array.from({ length: sides }, (_, i) => faces.side(i + 1));
    const simple = shown.every(({ value, symbols }, i) => value === i + 1 && symbols.length === 0);
    numbers = simple || faces.highest === null || shown.some(({ symbols }) => symbols.length > 0) ? null : shown.map(({ value }) => value);
    known.set(faces, numbers);
  }
  return numbers;
}

const anyOf = (tests: readonly Test[]): Test => (one, group) => tests.some((test) => test(one, group));

const truth = (value: boolean): NumberValue => numberValue(value ? 1 : 0);

/** A calculation with one value: it has the same dice and notes, and is not a die any more. */
const changed = ({ dice, notes }: NumberValue, value: number): NumberValue => numberValue(value, { dice, notes });

const joined = (value: number, a: NumberValue, b: NumberValue): NumberValue =>
  numberValue(value, { dice: together(a.dice, b.dice), notes: together(a.notes, b.notes), numeric: a.numeric || b.numeric });

/** What was chosen among others is a value, and not a die of a set. */
function withoutPlace(value: SingleValue): SingleValue {
  if (value.is !== 'number' || !value.one) return value;
  return { ...value, one: undefined };
}
