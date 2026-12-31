/**
 * The errors by the meaning, which `spec/errors.md` calls "Refused by the meaning": the ones that show in the text, before
 * anything rolls. It follows `spec/semantics.md`.
 *
 * It works out the shape of each part: a number, a set of dice, results... When it does not know, the shape is `unknown`, that
 * never gives an error: a formula that is right must never be refused here.
 */
import { byPlace } from './errors.ts';
import type { Change, ErrorCode, FormulaError, Repair } from './errors.ts';
import { BY_NAME, FUNCTIONS, functionsByName, infoOf, nameKey } from './functions.ts';
import type { FunctionInfo, ParameterInfo } from './functions.ts';
import { asMember, pathOf } from './calls.ts';
import { read } from './reader.ts';
import { calculate, rounded } from './values.ts';
import type { Arithmetic } from './values.ts';
import type {
  Argument, BinaryNode, CallNode, Case, Condition, ConditionsNode, Declaration, DiceNode, Formula, LambdaNode, MemberNode, NameNode,
  Node, Place, Program, SwitchNode,
} from './tree.ts';

/** What the program has, for the names that the formula does not declare. */
export interface ProgramNames {
  /** The variables. A name can be a path: `hp.max`. */
  readonly values?: readonly string[];
  /** The saved formulas, that roll at each use. */
  readonly formulas?: readonly string[];
  readonly tables?: readonly string[];
  readonly functions?: readonly FunctionInfo[];
}

/** Who knows the names of a program, when there is no list of them. */
export interface NameFinder {
  /** What a name is, or undefined when the program does not have it. A name can be a path. */
  find(name: string, at?: Place): 'value' | 'formula' | undefined;
  hasTable(name: string): boolean;
}

/** The limits of a formula that can be seen in its text. */
const MOST_LINES = 100;
const MOST_DICE = 10000;

interface FacesShape {
  readonly numbers: readonly { readonly from: number; readonly to: number }[];
  readonly symbols: readonly string[];
}

type Shape =
  | { readonly is: 'unknown' | 'text' | 'check' }
  /** `value` when it is known, `dice` when it has some behind it, and `die` when it is one of a set. */
  | { readonly is: 'number'; readonly value?: number; readonly dice?: boolean; readonly die?: boolean }
  /** `many` when more than one die can be kept, and `loose` when brackets say so. `calculations` when a piece is not a die. */
  | { readonly is: 'set'; readonly many: boolean; readonly loose?: boolean; readonly calculations?: boolean; readonly faces: FacesShape | null }
  /** `fromName`: read from a name, so it belongs to the widest region. `late`: from a part that may not run. */
  | { readonly is: 'results'; readonly line: Shape; readonly size: number | null; readonly names: readonly string[]; readonly fromName?: boolean; readonly late?: boolean }
  /** Something, or nothing. */
  | { readonly is: 'maybe'; readonly some: Shape };

type SetShape = Extract<Shape, { is: 'set' }>;
type ResultsShape = Extract<Shape, { is: 'results' }>;

const UNKNOWN: Shape = { is: 'unknown' };
const NUMBER: Shape = { is: 'number' };
const ROLLED: Shape = { is: 'number', dice: true };
const ONE_DIE: Shape = { is: 'number', dice: true, die: true };
const TEXT: Shape = { is: 'text' };
const CHECK: Shape = { is: 'check' };
const ANY_SET: SetShape = { is: 'set', many: true, loose: true, faces: null };

interface Binding {
  readonly name: string;
  /** `rolled` is a parameter that the function rolls. */
  readonly kind: 'value' | 'definition' | 'rolled';
  readonly shape: Shape;
  readonly declaration?: Declaration;
  readonly info?: FunctionInfo;
}

class Scope {
  private readonly names = new Map<string, Binding>();
  private readonly outside: Scope | null;

  constructor(outside: Scope | null) {
    this.outside = outside;
  }

  get(name: string): Binding | undefined {
    return this.names.get(nameKey(name)) ?? this.outside?.get(name);
  }

  has(name: string): boolean {
    return this.names.has(nameKey(name));
  }

  add(binding: Binding): void {
    this.names.set(nameKey(binding.name), binding);
  }

  all(): string[] {
    return [...[...this.names.values()].map(({ name }) => name), ...(this.outside?.all() ?? [])];
  }
}

const change = (start: number, end: number, text: string): Change => ({ start, end, text });
const repair = (...changes: Change[]): Repair => ({ changes: changes.sort((a, b) => a.start - b.start) });
const wrap = ({ start, end }: Place, open: string, close = ')'): Repair => repair(change(start, start, open), change(end, end, close));

/** The words that people write for a function that has another name. */
const MEANT: Readonly<Record<string, string>> = { highest: 'keepHighest', lowest: 'keepLowest', advantage: 'adv', disadvantage: 'dis', length: 'size' };
const COMPARATORS = new Set(['==', '!=', '>', '>=', '<', '<=']);
const QUESTIONS = new Set(['max', 'min', 'avg']);
const CHECK_MEMBERS = new Set(['total', 'target', 'passed', 'margin', 'steps']);
const NUMBER_MEMBERS = new Set(['dice', 'iscritical', 'isfumble', 'note', 'tries']);
const DIE_MEMBERS = new Set(['faces', 'index', 'label']);
/** The operations that roll dice again, and need dice for it. */
const ROLLS_AGAIN = /^(explode|compound|penetrate|reroll|whileEqual|openEnded)/;
/** The functions that can give a random value with no dice in the text. */
const RANDOM = new Set(['pick', 'chance', 'roundRandom', 'cell']);
const MATH: Readonly<Record<string, (x: number) => number>> = {
  floor: Math.floor, ceil: Math.ceil, trunc: Math.trunc, abs: Math.abs, sign: Math.sign, sqrt: Math.sqrt, cbrt: Math.cbrt, exp: Math.exp,
  log: Math.log, log2: Math.log2, log10: Math.log10, sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
};

const isNode = (value: unknown): value is Node => typeof value === 'object' && value !== null && typeof (value as { type?: unknown }).type === 'string';

/** Every node right inside another, in the order of the text. */
export function childrenOf(node: object): Node[] {
  return Object.values(node).flatMap((value: unknown) => {
    if (Array.isArray(value)) return value.flatMap((item: unknown) => (isNode(item) ? [item] : typeof item === 'object' && item !== null ? childrenOf(item) : []));
    return isNode(value) ? [value] : [];
  });
}

/** What is inside a pair of parentheses that only holds one value. */
function plain(node: Node): Node {
  return node.type === 'group' && node.items.length === 1 && node.items[0].title === null ? plain(node.items[0].value) : node;
}

/** How many letters change from one name to another, at most 3. */
function distance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next.push(Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    row = next;
  }
  return row[b.length];
}

/** The names that someone could have meant, the closest first. */
function closest(name: string, names: Iterable<string>): string[] {
  const key = nameKey(name);
  const most = key.length < 4 ? 1 : 2;
  return [...new Set(names)].map((other) => ({ other, far: distance(key, nameKey(other)) }))
    .filter(({ far }, _, all) => far > 0 && far <= most && all.every((one) => one.far === 0 || one.far >= far)).slice(0, 2).map(({ other }) => other);
}

const isWhole = (value: number): boolean => Number.isInteger(rounded(value));

export function checkMeaning(text: string, formula: Formula, comments: readonly Place[], names: ProgramNames, finder?: NameFinder): FormulaError[] {
  return new Checker(text, names, finder).check(formula, comments);
}

/** What each parameter received. */
type Bound = Map<string, Argument[]>;

class Checker {
  private readonly text: string;
  private readonly errors: FormulaError[] = [];
  private readonly shapes = new Map<Node, Shape>();
  private readonly rollers = new Map<Node, { can: boolean; rolled: NameNode | null }>();
  private readonly finder: NameFinder;
  /** Only the functions that the roller of this package has. */
  private readonly toRoll: boolean;
  private readonly functions: ReadonlyMap<string, FunctionInfo>;
  private readonly names: ProgramNames;
  /** Every name that the formula declares, in any place. */
  private readonly declared = new Set<string>();

  constructor(text: string, names: ProgramNames, finder?: NameFinder) {
    this.text = text;
    this.names = names;
    this.finder = finder ?? finderOf(names);
    this.toRoll = finder !== undefined;
    this.functions = functionsByName(names.functions ?? []);
  }

  check(formula: Formula, comments: readonly Place[]): FormulaError[] {
    this.program(formula, new Scope(null));
    for (const { start, end } of comments) {
      const comment = /^\/\/\s*([\p{L}\p{M}\p{N}_]+)\s*$/u.exec(this.text.slice(start, end));
      if (!comment || !this.declared.has(nameKey(comment[1]))) continue;
      const { result } = formula;
      const repairs = start >= result.end
        ? [repair(change(result.start, result.start, 'floor('), change(start, start + 2, '/'), change(end, end, ')'))]
        : [];
      this.fail('commentOrDivision', { start, end }, repairs);
    }
    return this.errors.sort(byPlace);
  }

  private slice({ start, end }: Place): string {
    return this.text.slice(start, end);
  }

  private fail(code: ErrorCode, { start, end }: Place, repairs: readonly Repair[] = [], values: Record<string, string | number> = {}): void {
    if (this.errors.some((error) => error.code === code && error.start === start)) return;
    this.errors.push({ code, start, end, values: { part: this.text.slice(start, end), ...values }, repairs });
  }

  // Declarations.

  private program({ declarations, result }: Program, scope: Scope): Shape {
    for (const declaration of declarations) this.addDeclaration(declaration, scope);
    this.countUses(result, scope, result.start);
    return this.shape(result, scope);
  }

  private addDeclaration(declaration: Declaration, scope: Scope): void {
    const { name, at, parameters, value } = declaration;
    if (scope.has(name)) this.fail('declaredTwice', at);
    if (!parameters) {
      this.countUses(value, scope, at.start);
      const shape = this.shape(value, scope);
      this.declared.add(nameKey(name));
      scope.add({ name, kind: 'value', shape: asName(shape), declaration });
      return;
    }
    this.declared.add(nameKey(name));
    const info = infoOf(declaration, this.text);
    // A function sees itself.
    scope.add({ name, kind: 'definition', shape: UNKNOWN, declaration, info });
    const inside = new Scope(scope);
    for (const parameter of parameters) {
      if (inside.has(parameter.name)) this.fail('declaredTwice', parameter);
      if (parameter.standard) this.shape(parameter.standard, inside);
      const shape = parameter.kind === 'set' ? ANY_SET : UNKNOWN;
      inside.add({ name: parameter.name, kind: parameter.kind === 'rolled' ? 'rolled' : 'value', shape });
    }
    this.countUses(value, inside, null);
    scope.add({ name, kind: 'definition', shape: this.shape(value, inside), declaration, info });
  }

  /**
   * `x + x` with `x() = 1d6`, or with a saved formula: two rolls, or one doubled. `before` is where another statement can go
   * in; null in the body of a function, that has only one.
   */
  private countUses(statement: Node, scope: Scope, before: number | null): void {
    /** `called`: its name can have `()`. `once`: a value that already rolled can be in the place of all the uses. */
    const uses = new Map<string, { readonly bare: Node[]; readonly called: boolean; once: boolean }>();
    const none = new Map<string, number>();
    /** `hidden` are the parameters of the lambdas around, and `again` says that the part is rolled many times. */
    const count = (node: Node, hidden: ReadonlySet<string>, again: boolean): Map<string, number> => {
      const go = (part: Node): Map<string, number> => count(part, hidden, again);
      const use = (key: string, called: boolean, canRollOnce: boolean): Map<string, number> => {
        const known = uses.get(key) ?? { bare: [], called, once: true };
        known.bare.push(node);
        known.once &&= canRollOnce && !again;
        uses.set(key, known);
        return new Map([[key, 1]]);
      };
      /** The key of a saved formula of the program. No name of a formula has this sign. */
      const saved = (path: string | null): string | null => (path !== null && this.finder.find(path) === 'formula' ? `@${nameKey(path)}` : null);
      const add = (...all: Map<string, number>[]): Map<string, number> => {
        const total = new Map<string, number>();
        for (const one of all) for (const [name, n] of one) total.set(name, (total.get(name) ?? 0) + n);
        return total;
      };
      const most = (all: Map<string, number>[]): Map<string, number> => {
        const total = new Map<string, number>();
        for (const one of all) for (const [name, n] of one) total.set(name, Math.max(total.get(name) ?? 0, n));
        return total;
      };
      switch (node.type) {
        case 'name': {
          const key = nameKey(node.name);
          if (!node.program && hidden.has(key)) return none;
          const binding = node.program ? undefined : scope.get(node.name);
          if (binding) return binding.kind === 'value' ? none : use(key, true, binding.kind === 'definition');
          const formula = saved(node.name);
          return formula === null ? none : use(formula, !this.slice(node).includes('"'), true);
        }
        case 'member': {
          const path = this.pathOf(node, scope, hidden);
          const formula = saved(path);
          if (formula !== null) return use(formula, !this.slice(node).includes('"'), true);
          if (path !== null && this.finder.find(path)) return none;
          if (QUESTIONS.has(nameKey(node.name)) && (node.of.type === 'name' || (node.of.type === 'member' && saved(this.pathOf(node.of, scope, hidden)) !== null))) return none;
          return go(node.of);
        }
        case 'conditional': return add(go(node.test), most([go(node.yes), go(node.no)]));
        case 'repeat': return add(go(node.times), count(node.body, hidden, true));
        case 'switch':
          return add(go(node.value), ...node.cases.flatMap(({ test }) => (test ? childrenOf(test).map(go) : [])), most(node.cases.map(({ value }) => go(value))));
        case 'call': {
          const formula = saved(this.calledPath(node, scope, hidden));
          if (formula !== null) return new Map([[formula, 1]]);
          const own = node.form === 'call' && !node.program && scope.get(node.name) ? new Map([[nameKey(node.name), 1]]) : none;
          const info = this.functionOf(node, scope);
          const args = node.args.flatMap(({ name, value }, i) => {
            const at = i + (node.of ? 1 : 0);
            const parameter = info?.parameters.find((one) => (name ? nameKey(one.name) === nameKey(name) : false)) ?? (name ? undefined : info?.parameters[info.kind === 'places' ? at : Math.min(at, 1)] ?? info?.parameters[0]);
            if (value.type === 'name' && (parameter?.takes === 'rolled' || parameter?.takes === 'function')) return [];
            const inside = value.type === 'lambda' ? new Set([...hidden, ...value.parameters.map(nameKey)]) : hidden;
            const parts = value.type === 'lambda' || value.type === 'conditions' ? childrenOf(value) : [value];
            return parts.map((part) => count(part, inside, again || parameter?.takes === 'rolled'));
          });
          return add(own, ...(node.of ? [go(node.of)] : []), ...args, ...(node.cases ?? []).map(({ value }) => go(value)));
        }
        case 'block': return none;
        default: return add(...childrenOf(node).map(go));
      }
    };
    for (const [key, n] of count(statement, new Set(), false)) {
      const use = uses.get(key);
      if (n < 2 || !use) continue;
      const { bare, called, once } = use;
      const words = new Set((this.text.match(/[\p{L}_][\p{L}\p{M}\p{N}_]*/gu) ?? []).map(nameKey));
      const fresh = ['y', 'z', 'w', 'v'].find((name) => !words.has(name));
      /** Another name for it, that is declared before the statement. */
      const renamed = (declared: string, used: string): Repair[] => {
        const value = this.slice(bare[0]);
        const changes = bare.map(({ start, end }) => change(start, end, used));
        return before === null
          ? [repair(change(statement.start, statement.start, `{ ${declared} = ${value}; `), ...changes, change(statement.end, statement.end, ' }'))]
          : [repair(change(before, before, `${declared} = ${value}; `), ...changes)];
      };
      const repairs = called ? [repair(...bare.map(({ end }) => change(end, end, '()')))] : fresh ? renamed(`${fresh}()`, `${fresh}()`) : [];
      if (fresh && bare.length === n && once) repairs.push(...renamed(fresh, fresh));
      // The first change of the second way can be in the place of the second.
      this.fail('definitionUsedTwice', bare[0], repairs.map(({ changes }) => ({ changes: joined(changes) })));
    }
  }

  // Shapes.

  /** The shape of a part. Each one is worked out once: nested calls would take a time that doubles at each level. */
  private shape(node: Node, scope: Scope): Shape {
    const known = this.shapes.get(node);
    if (known) return known;
    const shape = this.shapeOf(node, scope);
    this.shapes.set(node, shape);
    return shape;
  }

  private shapeOf(node: Node, scope: Scope): Shape {
    switch (node.type) {
      case 'missing': return UNKNOWN;
      case 'number': return this.finite(node.value, node);
      case 'text': return TEXT;
      case 'template':
        for (const part of node.parts) this.shape(part, scope);
        return TEXT;
      case 'name': return this.nameShape(node, scope);
      case 'table': return this.tableShape(node.name, node);
      case 'dice': return this.diceShape(node, scope);
      case 'set': return this.setShape(node.items.map((item) => ({ node: item, shape: this.shape(item, scope) })));
      case 'group': return this.groupShape(node, scope);
      case 'label': return this.labelShape(node, scope);
      case 'sign': {
        const value = this.shape(node.value, scope);
        return this.lift([{ node: node.value, shape: value }], ([x]) => this.known(node, (n) => (node.operator === '-' ? -n : n), x));
      }
      case 'not': {
        const value = this.shape(node.value, scope);
        return this.lift([{ node: node.value, shape: value }], ([x]) => this.condition(x, node.value, NUMBER));
      }
      case 'binary': return this.binaryShape(node, scope);
      case 'in': return this.inShape(node, scope);
      case 'check': {
        const sides = [node.total, node.target, ...(node.step ? [node.step] : [])].map((side) => ({ node: side, shape: this.shape(side, scope) }));
        return this.lift(sides, (shapes) => {
          shapes.forEach((shape, i) => this.number(shape, sides[i].node));
          return CHECK;
        });
      }
      case 'repeat': {
        const times = this.shape(node.times, scope);
        this.number(times, node.times);
        this.rolls(node.body, scope);
        return this.repeated(times, node.times, this.shape(node.body, scope));
      }
      case 'conditional': {
        const test = this.shape(node.test, scope);
        const branches = [node.yes, node.no].map((branch) => ({ node: branch, shape: this.shape(branch, scope) }));
        return this.branches({ node: node.test, shape: test }, branches, true);
      }
      case 'switch': return this.switchShape(node, scope);
      case 'block': return asLocal(this.program(node, new Scope(scope)));
      case 'call': return this.callShape(node, scope);
      case 'member': return this.memberShape(node, scope);
      default: return UNKNOWN;
    }
  }

  /** A calculation: with results, it is done for each line. */
  private lift(operands: readonly { node: Node; shape: Shape }[], run: (shapes: Shape[]) => Shape): Shape {
    const sources = operands.filter((operand): operand is { node: Node; shape: ResultsShape } => operand.shape.is === 'results');
    for (const { node, shape } of sources) if (shape.late) this.fail('lateResults', node);
    if (sources.length === 0) return run(operands.map(({ shape }) => shape));
    const known = sources.filter(({ shape }) => shape.size !== null);
    const other = known.find(({ shape }) => shape.size !== known[0].shape.size);
    if (other) this.fail('differentSizes', other.node, [], { one: known[0].shape.size!, other: other.shape.size! });
    const line = this.lift(operands.map(({ node, shape }) => ({ node, shape: shape.is === 'results' ? shape.line : shape })), run);
    const names = sources.find(({ shape }) => shape.names.length > 0)?.shape.names ?? [];
    return { is: 'results', line, size: known[0]?.shape.size ?? null, names, fromName: sources.every(({ shape }) => shape.fromName) };
  }

  /** A part that goes into a calculation, or a comparison. */
  private number(shape: Shape, node: Node): void {
    if (shape.is === 'text') this.fail('textAsNumber', node);
    else if (shape.is === 'check') this.fail('checkAsNumber', node, wrapMember(plain(node), ['passed', 'total']));
    else if (shape.is === 'maybe') this.fail('nothingThere', node, [wrap(node, '(', ' ?? 0)')]);
  }

  private condition(shape: Shape, node: Node, result: Shape): Shape {
    if (shape.is === 'text') this.fail('notACondition', node);
    if (shape.is === 'maybe') this.fail('nothingThere', node, [wrap(node, '(', ' ?? 0)')]);
    return result;
  }

  /** A calculation with one value, that is worked out when it is known. */
  private known(node: Node, run: (value: number) => number, shape: Shape): Shape {
    this.number(shape, 'value' in node && isNode(node.value) ? node.value : node);
    if (shape.is === 'number' && shape.value !== undefined) return this.finite(run(shape.value), node);
    return isRolled(shape) ? ROLLED : shape.is === 'number' ? NUMBER : UNKNOWN;
  }

  private finite(value: number, node: Place): Shape {
    if (Number.isFinite(value)) return { is: 'number', value };
    this.fail('notANumber', node);
    return UNKNOWN;
  }

  private nameShape(node: NameNode, scope: Scope): Shape {
    const binding = node.program ? undefined : scope.get(node.name);
    if (binding) {
      if (binding.kind === 'definition' && binding.declaration!.parameters!.some(({ standard }) => standard === null)) {
        this.fail('definitionWithParameters', node);
        return UNKNOWN;
      }
      return binding.kind === 'value' ? binding.shape : asLocal(binding.shape);
    }
    if (this.finder.find(node.name, node)) return UNKNOWN;
    this.fail('unknownName', node, this.namesLike(node, scope), { part: node.name });
    return UNKNOWN;
  }

  private namesLike(node: NameNode, scope: Scope): Repair[] {
    const swap = (text: string): Repair => repair(change(node.start, node.end, text));
    const declared = node.program ? [] : scope.all();
    // `nd6`, `xkh1`: what was glued to a name.
    const glued = declared.filter((name) => nameKey(node.name).startsWith(nameKey(name)))
      .map((name) => `(${name})${node.name.slice(name.length)}`).filter((text) => read(text).errors.length === 0);
    if (glued.length > 0) return glued.slice(0, 2).map(swap);
    const program = [...(this.names.values ?? []), ...(this.names.formulas ?? [])];
    return closest(node.name, [...declared, ...program]).map((name) => swap(node.program ? `@${name}` : name));
  }

  private tableShape(name: string, node: Place): Shape {
    if (this.finder.hasTable(name)) return UNKNOWN;
    const table = name.split('#')[0].trim();
    const repairs = closest(table, this.names.tables ?? []).map((other) => repair(change(node.start, node.end, `[[${other}${name.slice(name.split('#')[0].length)}]]`)));
    const inside = this.text.slice(node.start + 2, node.end - 2);
    if (repairs.length === 0 && /[0-9]/.test(inside) && read(inside).errors.length === 0) repairs.push(repair(change(node.start, node.end, inside)));
    this.fail('unknownTable', node, repairs, { part: name });
    return UNKNOWN;
  }

  private diceShape(node: DiceNode, scope: Scope): Shape {
    let many = false;
    if (node.amount) {
      const amount = this.shape(node.amount, scope);
      this.number(amount, node.amount);
      const value = amount.is === 'number' ? amount.value : undefined;
      if (amount.is === 'results') return UNKNOWN;
      many = value === undefined || value > 1;
      if (value !== undefined && !isWhole(value)) this.fail('notWhole', node.amount, [this.floored(node.amount)]);
      else if (value !== undefined && value < 0) this.fail('negativeAmount', node.amount);
      else if (value !== undefined && value > MOST_DICE) this.fail('limit', node.amount, [], { number: MOST_DICE });
    }
    const faces = this.facesShape(node, scope);
    return { is: 'set', many, faces };
  }

  private floored(node: Node): Repair {
    const inside = plain(node);
    return wrap(inside, 'floor(');
  }

  private facesShape({ start, amount, faces, end }: DiceNode, scope: Scope): FacesShape | null {
    const upTo = (count: number): FacesShape => ({ numbers: [{ from: 1, to: count }], symbols: [] });
    switch (faces.kind) {
      case 'fate': return { numbers: [{ from: -1, to: 1 }], symbols: [] };
      case 'number': case 'percent':
        if (faces.count < 1) this.fail('noFaces', faces);
        return upTo(faces.count);
      case 'expression': {
        const { value } = faces;
        const binding = value.type === 'name' && !value.program ? scope.get(value.name) : undefined;
        const roll = binding?.kind === 'definition' ? plain(binding.declaration!.value) : null;
        if (roll?.type === 'dice' && roll.faces.kind === 'list') {
          const text = `[${amount ? this.slice(plain(amount)) : 1} # ${this.slice(value)}]`;
          this.fail('definitionAsFaces', value, [repair(change(start, end, text))]);
          return null;
        }
        const count = this.shape(value, scope);
        this.number(count, value);
        if (count.is !== 'number' || count.value === undefined) return null;
        if (!isWhole(count.value)) this.fail('notWhole', value, [this.floored(value)]);
        else if (count.value < 1) this.fail('noFaces', value);
        return upTo(count.value);
      }
      default: {
        const numbers: { from: number; to: number }[] = [];
        const symbols: string[] = [];
        let known = true;
        for (const face of faces.faces) {
          if (face.weight) this.number(this.shape(face.weight, scope), face.weight);
          const { shows } = face;
          if ('from' in shows) {
            const { from, to } = shows;
            if (from > to) this.fail('rangeBackwards', face);
            numbers.push({ from, to });
            continue;
          }
          for (const term of shows) {
            if (term.type === 'number') numbers.push({ from: term.value, to: term.value });
            else if (term.type === 'expression') {
              this.shape(term.value, scope);
              known = false;
            } else {
              symbols.push(nameKey(term.symbol));
              const word = { start: term.start, end: term.start + term.symbol.length };
              if (!term.quoted && scope.get(term.symbol)) this.fail('faceOrName', word, [wrap(word, '('), wrap(word, '"', '"')], { part: term.symbol });
            }
          }
        }
        return known ? { numbers, symbols } : null;
      }
    }
  }

  private setShape(items: readonly { node: Node; shape: Shape }[]): Shape {
    let many = items.length > 1;
    let calculations = false;
    const faces: (FacesShape | null)[] = [];
    for (const { node, shape } of items) {
      if (shape.is === 'text' || shape.is === 'check' || shape.is === 'maybe') this.number(shape, node);
      const piece = shape.is === 'results' ? shape.line : shape;
      if (shape.is === 'results' || (shape.is === 'set' && shape.many)) many = true;
      if (piece.is === 'set') {
        faces.push(piece.faces);
        calculations ||= piece.calculations === true;
      } else {
        faces.push(null);
        calculations ||= piece.is === 'number';
      }
    }
    const all = faces.every((one) => one !== null)
      ? { numbers: faces.flatMap((one) => one.numbers), symbols: faces.flatMap((one) => one.symbols) }
      : null;
    return { is: 'set', many, loose: true, calculations, faces: all };
  }

  private groupShape(node: Extract<Node, { type: 'group' }>, scope: Scope): Shape {
    const shapes = node.items.map(({ value }) => this.shape(value, scope));
    const names = node.items.flatMap(({ title }) => (title === null ? [] : [title]));
    if (shapes.length === 0) return UNKNOWN;
    if (node.items.length === 1 && names.length === 0) return shapes[0];
    const seen = new Set<string>();
    for (const item of node.items) {
      if (item.title === null) continue;
      if (seen.has(nameKey(item.title))) this.fail('nameTwice', { start: item.start, end: item.start + item.title.length }, [], { part: item.title });
      seen.add(nameKey(item.title));
    }
    return { is: 'results', line: shapes.reduce(merged), size: shapes.length, names };
  }

  private labelShape(node: Extract<Node, { type: 'label' }>, scope: Scope): Shape {
    const shape = this.shape(node.of, scope);
    const variable = scope.get(node.label);
    if (variable && node.of.type === 'name' && (shape.is === 'results' || shape.is === 'set')) {
      this.fail('labelOrPlace', { start: node.of.end, end: node.end }, [repair(change(node.of.end, node.end, `.at(${node.label})`))], { part: node.label });
    }
    return shape;
  }

  private binaryShape(node: BinaryNode, scope: Scope): Shape {
    const { operator } = node;
    if (operator === '??') {
      const left = this.shape(node.left, scope);
      const right = this.shape(node.right, scope);
      return merged(left.is === 'maybe' ? left.some : left, right);
    }
    if (COMPARATORS.has(operator)) this.comparedCount(node, scope);
    const left = { node: node.left, shape: this.shape(node.left, scope) };
    const right = { node: node.right, shape: this.shape(node.right, scope) };
    if (operator === '..') return this.rangeShape(node, left.shape, right.shape);
    if (operator === '-') this.minusAfterAlias(node);
    return this.lift([left, right], (shapes) => {
      const [a, b] = shapes as [Shape, Shape];
      if (operator === 'and' || operator === 'or') {
        this.condition(a, node.left, NUMBER);
        return this.condition(b, node.right, NUMBER);
      }
      if ((operator === '==' || operator === '!=') && a.is === 'text' && b.is === 'text') return NUMBER;
      this.number(a, node.left);
      this.number(b, node.right);
      if (COMPARATORS.has(operator)) return NUMBER;
      if (b.is === 'number' && b.value === 0 && (operator === '/' || operator === '%')) {
        this.fail('divisionByZero', node.right);
        return UNKNOWN;
      }
      if (a.is === 'number' && a.value !== undefined && b.is === 'number' && b.value !== undefined) {
        return this.finite(calculate(operator as Arithmetic, a.value, b.value), node);
      }
      return isRolled(a) || isRolled(b) ? ROLLED : a.is === 'unknown' || b.is === 'unknown' ? UNKNOWN : NUMBER;
    });
  }

  private rangeShape(node: BinaryNode, from: Shape, to: Shape): Shape {
    this.number(from, node.left);
    this.number(to, node.right);
    if (from.is !== 'number' || to.is !== 'number' || from.value === undefined || to.value === undefined) {
      return { is: 'results', line: NUMBER, size: null, names: [] };
    }
    if (from.value > to.value) {
      const swap = repair(change(node.start, node.end, `${this.slice(node.right)}..${this.slice(node.left)}`));
      this.fail('rangeBackwards', node, [swap, repair(change(node.start, node.end, `(${this.slice(node.right)}..${this.slice(node.left)}).reverse`))]);
    }
    return { is: 'results', line: NUMBER, size: Math.max(0, Math.floor(to.value) - Math.ceil(from.value) + 1), names: [] };
  }

  /** `6d10.count >= 8`. */
  private comparedCount({ left, operator, right }: BinaryNode, scope: Scope): void {
    if (left.type !== 'member' || scope.get(left.name)) return;
    const info = BY_NAME.get(nameKey(left.name));
    const needed = info?.parameters[1];
    if (needed?.takes !== 'condition' || needed.standard !== undefined) return;
    this.fail('missingArgument', left.at, [repair(change(left.end, right.start, `(${operator} `), change(right.end, right.end, ')'))], { name: needed.name });
  }

  /** `3d6!5-6`, `4dF!-1`. */
  private minusAfterAlias({ left, right }: BinaryNode): void {
    if (left.type !== 'call' || left.form !== 'alias' || right.type !== 'number' || this.text.slice(left.end, right.start) !== '-') return;
    const { faces } = this.facesOf.get(left) ?? { faces: null };
    if (!faces) return;
    const written = this.slice(right);
    const place = { start: left.at.start, end: right.end };
    const spaced = repair(change(left.end, right.start, ' - '));
    if (left.args.length === 0) {
      const possible = /^(explode|compound|penetrate|reroll)/.test(left.name) && hasFace(faces, -right.value);
      if (possible) this.fail('minusOrNumber', place, [repair(change(left.end, right.end, `(-${written})`)), spaced]);
      return;
    }
    const { value } = left.args[left.args.length - 1];
    if (value.type !== 'conditions' || value.conditions.length !== 1) return;
    const [only] = value.conditions;
    if (only.type !== 'is' || only.value.type !== 'number' || this.text[only.start] === '(') return;
    if (right.value > only.value.value && hasFace(faces, right.value)) {
      this.fail('minusOrRange', place, [repair(change(left.end, right.start, '..')), spaced]);
    }
  }

  /** The faces of the dice of an alias, for the sign that comes after it. */
  private readonly facesOf = new Map<Node, { faces: FacesShape | null }>();

  private inShape(node: Extract<Node, { type: 'in' }>, scope: Scope): Shape {
    const value = this.shape(node.value, scope);
    const list = plain(node.list);
    const shape = this.shape(node.list, scope);
    const isList = shape.is === 'unknown' || (shape.is === 'results' && (list.type === 'group' || list.type === 'name' || list.type === 'binary'));
    if (!isList) {
      const repairs: Repair[] = [];
      if (list.type === 'set') {
        const [from, to] = list.items;
        if (list.items.length === 2 && from.type === 'number' && to.type === 'number' && from.value < to.value) {
          repairs.push(repair(change(list.start, list.end, `${this.slice(from)}..${this.slice(to)}`)));
        }
        if (list.items.length > 1) repairs.push(repair(change(list.start, list.start + 1, '('), change(list.end - 1, list.end, ')')));
      } else if (shape.is === 'set') {
        repairs.push(repair(change(node.start, node.end, `${this.slice(list)}.any(${this.slice(node.value)})`)));
      }
      this.fail('listAfterIn', node.list, repairs);
    }
    return this.lift([{ node: node.value, shape: value }], ([one]) => {
      if (one.is !== 'text') this.number(one, node.value);
      return NUMBER;
    });
  }

  private repeated(times: Shape, node: Node, line: Shape): Shape {
    const size = times.is === 'number' && times.value !== undefined ? times.value : null;
    if (size !== null && !isWhole(size)) this.fail('notWhole', node, [this.floored(node)]);
    else if (size !== null && size < 0) this.fail('negativeAmount', node);
    else if (size !== null && size * (line.is === 'results' ? line.size ?? 1 : 1) > MOST_LINES) this.fail('limit', node, [], { number: MOST_LINES });
    return { is: 'results', line, size, names: [] };
  }

  /** The value of the branch that runs. */
  private branches(test: { node: Node; shape: Shape }, branches: readonly { node: Node; shape: Shape }[], isCondition: boolean): Shape {
    // What was read from a name is a source of the region around the branch.
    const wide = branches.filter(({ shape }) => shape.is === 'results' && shape.fromName);
    const own = branches.map((branch) => (wide.includes(branch) ? { ...branch, shape: (branch.shape as ResultsShape).line } : branch));
    const result = this.lift([test, ...wide], ([value]) => {
      if (isCondition) this.condition(value, test.node, NUMBER);
      return own.map(({ shape }) => shape).reduce(merged);
    });
    if (!own.some(({ shape }) => shape.is === 'results')) return result;
    return result.is === 'results' ? { ...result, late: true } : { is: 'results', line: UNKNOWN, size: null, names: [], late: true };
  }

  private switchShape(node: SwitchNode, scope: Scope): Shape {
    const value = this.shape(node.value, scope);
    if (value.is === 'maybe' || value.is === 'check') this.number(value, node.value);
    if (node.cases.length === 0) return UNKNOWN;
    const texts = node.cases.map((one) => one.value.type === 'text' || one.value.type === 'template');
    const branches = this.casesOf(node.cases, scope);
    if (texts.every(Boolean)) return this.lift([{ node: node.value, shape: value }], ([one]) => (one.is === 'text' ? TEXT : isRolled(one) ? ROLLED : one.is === 'unknown' ? UNKNOWN : NUMBER));
    if (texts.some(Boolean)) this.fail('mixedCases', node.cases[texts.indexOf(!texts[0])].value);
    if (!node.cases.some(({ test }) => test === null)) {
      const last = node.cases[node.cases.length - 1];
      this.fail('missingElse', { start: node.value.end, end: node.end }, [repair(change(last.end, last.end, ', else: 0'))]);
    }
    return this.branches({ node: node.value, shape: value }, branches, false);
  }

  private casesOf(cases: readonly Case[], scope: Scope): { node: Node; shape: Shape }[] {
    return cases.map(({ test, value }) => {
      if (test) this.conditions([test], scope);
      return { node: value, shape: this.shape(value, scope) };
    });
  }

  // Calls.

  /** The function of a call, with the names of the formula first, then the ones of the program, and then the notation. */
  private functionOf(node: CallNode | MemberNode, scope: Scope): FunctionInfo | undefined {
    const key = nameKey(node.name);
    if (node.type === 'call' && node.form === 'alias') return BY_NAME.get(key);
    if (node.type === 'call' && node.program) return this.functions.get(key);
    const binding = scope.get(node.name);
    if (binding && binding.kind !== 'value') return binding.info;
    return this.functions.get(key) ?? BY_NAME.get(key);
  }

  private memberShape(node: MemberNode, scope: Scope): Shape {
    const key = nameKey(node.name);
    const path = this.pathOf(node, scope);
    if (path !== null && this.finder.find(path, node)) return UNKNOWN;
    if (QUESTIONS.has(key)) return this.question(node, scope);
    const of = this.shape(node.of, scope);
    if (key === '') return UNKNOWN;
    if (of.is === 'results' && of.names.some((name) => nameKey(name) === key)) return of.line;
    const inLine = (shape: Shape): Shape | null => {
      if (shape.is === 'unknown') return UNKNOWN;
      if (shape.is === 'results' && shape.line.is === 'unknown') return UNKNOWN;
      if (shape.is === 'results') {
        if (shape.names.some((name) => nameKey(name) === key)) return shape.line;
        const line = inLine(shape.line);
        return line && { ...shape, line };
      }
      if (shape.is === 'maybe') return inLine(shape.some);
      if (shape.is === 'check' && CHECK_MEMBERS.has(key)) return key === 'total' || key === 'margin' ? ROLLED : NUMBER;
      if (shape.is === 'number' && shape.die && DIE_MEMBERS.has(key)) return key === 'label' ? TEXT : NUMBER;
      if (!NUMBER_MEMBERS.has(key) || shape.is === 'text') return null;
      return key === 'dice' ? { ...ANY_SET, loose: false } : key === 'note' ? TEXT : NUMBER;
    };
    const member = inLine(of);
    if (member && !(member.is === 'unknown' && this.functionOf(node, scope))) return member;
    if (DIE_MEMBERS.has(key) && of.is === 'unknown') return UNKNOWN;
    const info = this.functionOf(node, scope);
    if (info) {
      const call: CallNode = { ...node, type: 'call', form: 'method', program: false, args: [], cases: null };
      return this.applied(call, info, scope, of);
    }
    const lines = of.is === 'results' ? of.names : [];
    const members = of.is === 'check' ? CHECK_MEMBERS : new Set(['isCritical', 'isFumble', 'dice', 'note']);
    const like = closest(node.name, [...lines, ...members, ...FUNCTIONS.map(({ name }) => name)]);
    this.fail('unknownMember', node.at, like.map((name) => repair(change(node.at.start, node.at.end, name))), { part: node.name });
    return UNKNOWN;
  }

  /** `hp.max`, that the program can have a value for. Null when the formula declares what is before the first dot. */
  private pathOf(node: MemberNode, scope: Scope, hidden?: ReadonlySet<string>): string | null {
    const path = pathOf(node);
    return path && (path.program || !(scope.get(path.first) || hidden?.has(nameKey(path.first)))) ? path.name : null;
  }

  /** The name, or the path, in `attack()` and `hero.attack()`, when it can be a saved formula of the program. */
  private calledPath(node: CallNode, scope: Scope, hidden?: ReadonlySet<string>): string | null {
    if (node.form === 'call') return node.program || !(scope.get(node.name) || hidden?.has(nameKey(node.name))) ? node.name : null;
    return node.form === 'method' && node.of && node.args.length === 0 ? this.pathOf(asMember(node), scope, hidden) : null;
  }

  private callsSaved(node: CallNode, scope: Scope, at?: Place): boolean {
    const path = this.calledPath(node, scope);
    return path !== null && this.finder.find(path, at) === 'formula';
  }

  /** `x.max`, that a definition answers with no roll. */
  private question(node: MemberNode, scope: Scope): Shape {
    const key = nameKey(node.name);
    const place = { start: node.at.start, end: node.at.end };
    const binding = node.of.type === 'name' && !node.of.program ? scope.get(node.of.name) : undefined;
    if (node.of.type === 'name' && !binding && this.finder.find(node.of.name, node.of) === 'formula') return NUMBER;
    const path = node.of.type === 'member' ? this.pathOf(node.of, scope) : null;
    if (path !== null && this.finder.find(path, node.of) === 'formula') return NUMBER;
    if (binding?.kind === 'rolled') return NUMBER;
    if (binding?.kind === 'definition') {
      if (binding.declaration!.parameters!.length > 0) this.fail('definitionWithParameters', node.of);
      else if (!this.answers(binding.declaration!.value, key, scope)) this.fail('cannotAsk', place, [], { part: node.name });
      return NUMBER;
    }
    const of = this.shape(node.of, scope);
    if (of.is === 'unknown') return UNKNOWN;
    if (of.is === 'results' && of.names.some((name) => nameKey(name) === key)) return of.line;
    const alias = key === 'max' ? 'kh' : 'kl';
    const repairs: Repair[] = [];
    if (key !== 'avg') {
      if (of.is === 'set' && node.of.type !== 'name' && node.of.type !== 'member' && node.of.type !== 'label') repairs.push(repair(change(node.of.end, node.end, alias)));
      if (of.is === 'results') repairs.push(repair(change(node.start, node.start, `${key}(`), change(node.of.end, node.end, ')')));
    }
    this.fail('questionToRolled', place, repairs, { part: node.name });
    return NUMBER;
  }

  /** Whether `.max`, `.min` or `.avg` is known without the chances of each total. */
  private answers(node: Node, question: string, scope: Scope): boolean {
    const known = (part: Node): boolean => this.answers(part, question, scope);
    switch (node.type) {
      case 'number': case 'missing': return true;
      case 'dice': return !node.amount || !this.hasDice(node.amount, scope);
      case 'group': return node.items.length === 1 && known(node.items[0].value);
      case 'set': return node.items.every(known);
      case 'sign': return known(node.value);
      case 'label': return known(node.of);
      case 'binary':
        if (node.operator === '+' || node.operator === '-') return known(node.left) && known(node.right);
        if (node.operator === '*') return known(node.left) && known(node.right) && (!this.hasDice(node.left, scope) || !this.hasDice(node.right, scope));
        return node.operator === '/' && known(node.left) && known(node.right) && !this.hasDice(node.right, scope);
      case 'member': {
        const path = this.pathOf(node, scope);
        return path !== null && this.finder.find(path) !== undefined;
      }
      case 'call': {
        if (this.callsSaved(node, scope)) return true;
        const simple = question === 'avg' ? ['add'] : ['add', 'atLeast', 'atMost', 'keepHighest', 'keepLowest', 'keepMiddle', 'dropHighest', 'dropLowest'];
        return simple.includes(this.functionOf(node, scope)?.name ?? '') && (node.of ? known(node.of) : node.args.every(({ name, value }) => name !== null || (isNode(value) && known(value))));
      }
      case 'name': {
        const binding = node.program ? undefined : scope.get(node.name);
        if (!binding) return true;
        return binding.kind === 'definition' ? known(binding.declaration!.value) : !isRolled(binding.shape);
      }
      default: return false;
    }
  }

  /** Whether a part has dice, or a value that came from them. */
  private hasDice(node: Node, scope: Scope): boolean {
    if (node.type === 'member') {
      const path = this.pathOf(node, scope);
      const found = path === null ? undefined : this.finder.find(path);
      if (found) return found === 'formula';
    }
    if (node.type === 'call' && this.callsSaved(node, scope)) return true;
    if (node.type !== 'name') return node.type === 'dice' || node.type === 'table' || node.type === 'block' || childrenOf(node).some((part) => this.hasDice(part, scope));
    const binding = node.program ? undefined : scope.get(node.name);
    return binding ? binding.kind !== 'value' || isRolled(binding.shape) || binding.shape.is === 'unknown' : this.finder.find(node.name) === 'formula';
  }

  private callShape(node: CallNode, scope: Scope): Shape {
    const binding = node.form === 'alias' || node.program ? undefined : scope.get(node.name);
    if (binding?.kind === 'value' && node.form === 'call') {
      const repairs = node.args.length === 0 ? [repair(change(node.at.end, node.end, ''))] : [];
      const { declaration } = binding;
      if (declaration && node.args.length === 0) repairs.push(repair(change(declaration.at.end, declaration.at.end, '()')));
      this.fail('callOfValue', node, repairs, { part: node.name });
      this.visitArguments(node.args, scope);
      return UNKNOWN;
    }
    if (binding?.kind === 'rolled') return UNKNOWN;
    if (this.callsSaved(node, scope, node)) {
      if (node.args.length > 0) this.fail('tooManyArguments', node.args[0], [], { part: node.name, number: 0 });
      this.visitArguments(node.args, scope);
      return UNKNOWN;
    }
    const of = node.of ? this.shape(node.of, scope) : null;
    const info = this.functionOf(node, scope);
    if (!info) {
      const names = node.program
        ? (this.names.functions ?? []).map(({ name }) => name)
        : [...scope.all().filter((name) => scope.get(name)!.kind !== 'value'), ...(this.names.functions ?? []).map(({ name }) => name), ...FUNCTIONS.map(({ name }) => name)];
      const { start, end } = node.at;
      const meant = MEANT[nameKey(node.name)];
      const like = (meant && !node.program ? [meant] : closest(node.name, names)).map((name) => repair(change(start, end, node.program ? `@${name}` : name)));
      this.fail('unknownFunction', node.at, like, { part: node.name });
      this.visitArguments(node.args, scope);
      for (const { value } of node.cases ?? []) this.shape(value, scope);
      return UNKNOWN;
    }
    return this.applied(node, info, scope, of);
  }

  private visitArguments(args: readonly Argument[], scope: Scope): void {
    for (const { value } of args) {
      if (value.type === 'conditions') this.conditions(value.conditions, scope);
      else if (value.type === 'lambda') this.lambda(value, scope);
      else this.shape(value, scope);
    }
  }

  private lambda({ parameters, body }: LambdaNode, scope: Scope): void {
    const inside = new Scope(scope);
    for (const name of parameters) inside.add({ name, kind: 'value', shape: UNKNOWN });
    this.shape(body, inside);
  }

  private conditions(list: readonly Condition[], scope: Scope): void {
    for (const condition of list) if (condition.type !== 'word') this.shape(condition.value, scope);
  }

  /** Which parameter each argument goes to. */
  private bind(node: CallNode, info: FunctionInfo, scope: Scope): Bound {
    const { parameters, kind } = info;
    const bound: Bound = new Map();
    const give = (parameter: ParameterInfo, argument: Argument): void => {
      bound.set(parameter.name, [...(bound.get(parameter.name) ?? []), argument]);
    };
    const unnamed: Argument[] = [];
    for (const argument of node.args) {
      if (argument.name === null) {
        unnamed.push(argument);
        continue;
      }
      const parameter = parameters.find(({ name }) => nameKey(name) === nameKey(argument.name!));
      const place = { start: argument.start, end: argument.start + argument.name.length };
      if (parameter && !bound.has(parameter.name)) give(parameter, argument);
      else if (node.form !== 'alias') {
        const like = closest(argument.name, parameters.map(({ name }) => name).filter((name) => !bound.has(name)));
        this.fail('unknownArgument', place, like.map((name) => repair(change(place.start, place.end, name))), { part: info.name, name: argument.name });
      } else give({ name: argument.name, takes: 'value' }, argument);
    }
    if (node.form === 'method') this.bindMethod(node, info, unnamed, bound, give);
    else if (kind === 'dice') this.bindDice(node, info, unnamed, bound, give, scope);
    else if (kind === 'places') {
      unnamed.forEach((argument, i) => {
        if (parameters[i]) give(parameters[i], argument);
        else this.fail('tooManyArguments', argument, [], { part: info.name, number: parameters.length });
      });
    } else {
      for (const argument of unnamed) if (parameters[0]) give(parameters[0], argument);
      const [, second] = unnamed;
      const next = parameters.slice(1).find(({ name }) => !bound.has(name));
      if (kind === 'one' && second && parameters.length > 1) {
        const last = unnamed[unnamed.length - 1];
        this.fail('secondValue', second, [
          ...(next && unnamed.length === 2 ? [repair(change(second.start, second.start, `${next.name}: `))] : []),
          wrap({ start: unnamed[0].start, end: last.end }, '('),
        ], { part: info.name });
      }
      if (parameters.length === 0 && unnamed.length > 0) this.fail('tooManyArguments', unnamed[0], [], { part: info.name, number: 0 });
    }
    if (node.form === 'alias') return bound;
    // A condition, or a function with no name, where something else goes.
    for (const { name, takes } of parameters) {
      for (const { value } of bound.get(name) ?? []) {
        if ((value.type === 'conditions' && takes !== 'condition') || (value.type === 'lambda' && takes !== 'function')) this.fail('unexpected', value);
        else if (takes === 'function' && value.type !== 'lambda' && value.type !== 'name' && value.type !== 'missing') this.fail('unexpected', value);
      }
    }
    parameters.forEach((parameter, i) => {
      const given = bound.has(parameter.name) || (i === 0 && node.of !== null) || (parameter.takes === 'cases' && node.cases !== null);
      // One that already has another error for the same argument does not need this one.
      const explained = this.errors.some(({ code, start }) => start >= node.start && start <= node.end && EXPLAIN_MISSING.has(code));
      if (!given && parameter.standard === undefined && !explained) this.fail('missingArgument', node.at, [], { part: info.name, name: parameter.name });
    });
    return bound;
  }

  private bindMethod(node: CallNode, info: FunctionInfo, unnamed: readonly Argument[], bound: Bound, give: (parameter: ParameterInfo, argument: Argument) => void): void {
    const { parameters } = info;
    const second = parameters.slice(1).find(({ takes }) => takes !== 'cases');
    const all = second?.takes === 'condition';
    const named = node.args.findIndex(({ name }) => name !== null);
    unnamed.forEach((argument, i) => {
      const late = named >= 0 && node.args.indexOf(argument) > named;
      if (second && !late && !(second === parameters[1] && bound.has(second.name) && i === 0) && (i === 0 || all)) {
        give(second, argument);
        return;
      }
      const next = parameters.slice(1).find(({ name }) => !bound.has(name));
      if (next) this.fail('argumentWithoutName', argument, [repair(change(argument.start, argument.start, `${next.name}: `))], { part: info.name });
      else this.fail('tooManyArguments', argument, [], { part: info.name, number: Math.max(0, parameters.length - 1) });
    });
    // `4d6.replace(1, 6)`: the 6 is not one more condition.
    const needed = parameters.slice(2).find(({ name, standard }) => standard === undefined && !bound.has(name));
    if (all && needed && unnamed.length === 2) {
      const [, last] = unnamed;
      this.fail('argumentWithoutName', last, [repair(change(last.start, last.start, `${needed.name}: `))], { part: info.name });
    }
    if (info.name === 'keep' || info.name === 'drop') this.amountOrCondition(node, info, unnamed);
  }

  private amountOrCondition(node: CallNode, info: FunctionInfo, unnamed: readonly Argument[]): void {
    const only = unnamed.length === 1 ? unnamed[0] : null;
    if (only?.value.type !== 'number') return;
    const alias = `${info.name === 'keep' ? 'kh' : 'dl'}${this.slice(only)}`;
    const sign = repair(change(only.start, only.start, '== '));
    const { of } = node;
    const repairs = of && node.form === 'method'
      ? [of.type === 'name' || of.type === 'member' || of.type === 'label' ? sign : repair(change(of.end, node.end, alias)), sign]
      : [sign];
    this.fail('amountOrCondition', only, [...new Set(repairs)], { part: info.name, number: this.slice(only) });
  }

  /** A function of dice: its unnamed arguments are the dice, but for the conditions, that cannot be one. */
  private bindDice(
    node: CallNode, info: FunctionInfo, unnamed: readonly Argument[], bound: Bound, give: (parameter: ParameterInfo, argument: Argument) => void, scope: Scope,
  ): void {
    const { parameters } = info;
    const [first] = parameters;
    const on = parameters.slice(1).find(({ takes }) => takes === 'condition');
    const others = parameters.slice(1);
    const dice: Argument[] = [];
    const rest: Argument[] = [];
    for (const argument of unnamed) {
      const { value } = argument;
      const isCondition = value.type === 'conditions' || (value.type === 'binary' && value.operator === '..' && on !== undefined);
      if (!isCondition && value.type !== 'lambda') {
        dice.push(argument);
        give(first, argument);
      } else if (isCondition && on && !bound.has(on.name)) {
        give(on, argument);
      } else {
        rest.push(argument);
      }
    }
    for (const argument of rest) {
      const next = others.find(({ name, takes }) => !bound.has(name) && (argument.value.type === 'lambda' ? takes === 'function' : takes === 'condition'));
      if (next) this.fail('argumentWithoutName', argument, [repair(change(argument.start, argument.start, `${next.name}: `))], { part: info.name });
      else this.fail('tooManyArguments', argument, [], { part: info.name, number: parameters.length });
    }
    const against = others.find(({ takes }) => takes === 'set');
    if (against && dice.length > 1 && !bound.has(against.name)) {
      const repairs = dice.length === 2 ? [repair(change(dice[1].start, dice[1].start, `${against.name}: `))] : [];
      this.fail('secondSetWithoutName', dice[1], repairs, { part: info.name });
    }
    for (const [i, argument] of dice.entries()) {
      const value = argument.value as Node;
      if (value.type === 'binary' && COMPARATORS.has(value.operator)) {
        const { left, right } = value;
        const repairs = on && !bound.has(on.name) ? [repair(change(left.end, right.start, `, ${value.operator} `))] : [];
        this.fail('comparisonAmongDice', argument, repairs);
        continue;
      }
      if (others.length === 0 || dice.length < 2) continue;
      const isText = value.type === 'text';
      const binding = value.type === 'name' ? scope.get(value.name) : undefined;
      const isNumber = value.type === 'number' || (binding?.kind === 'value' && binding.shape.is === 'number' && binding.shape.value !== undefined);
      if (!isText && !isNumber) continue;
      const next = others.find(({ name }) => !bound.has(name));
      const named = next && i > 0 ? [repair(change(argument.start, argument.start, `${next.name}: `))] : [];
      if (isText) this.fail('argumentWithoutName', argument, named, { part: info.name });
      else if (info.name === 'keep' || info.name === 'drop') {
        const longer = info.name === 'keep' ? 'keepHighest' : 'dropLowest';
        this.fail('amountOrCondition', argument, [
          repair(change(node.at.start, node.at.end, longer), change(argument.start, argument.start, 'amount: ')),
          repair(change(argument.start, argument.start, '== ')),
        ], { part: info.name, number: this.slice(argument) });
      } else {
        this.fail('numberAmongDice', argument, [...named, wrap({ start: dice[0].start, end: dice[dice.length - 1].end }, '[', ']')], { part: info.name, number: this.slice(argument) });
      }
    }
  }

  /** What a call gives, with everything that it received. */
  private applied(node: CallNode, info: FunctionInfo, scope: Scope, of: Shape | null): Shape {
    if (this.toRoll && info.stage === 'later') this.fail('functionNotHere', node.at, [], { part: info.name });
    const bound = this.bind(node, info, scope);
    const shapes = new Map<string, { node: Node; shape: Shape }[]>();
    const [first] = info.parameters;
    if (of && node.of && first) {
      shapes.set(first.name, [{ node: node.of, shape: of }]);
      if (first.takes === 'rolled') this.rolls(node.of, scope);
    }
    for (const parameter of info.parameters) {
      // The first parameter is the first one here too.
      const before = first ? shapes.get(first.name) ?? [] : [];
      const dice = before.length === 1 ? before[0].shape : UNKNOWN;
      for (const { value } of bound.get(parameter.name) ?? []) {
        if (value.type === 'conditions') {
          this.namesInConditions(value, dice, scope);
          continue;
        }
        if (value.type === 'lambda') {
          this.lambda(value, scope);
          continue;
        }
        if (parameter.takes === 'function' && value.type === 'name' && scope.get(value.name)?.kind === 'definition') continue;
        if (parameter.takes === 'condition' && value.type === 'name' && this.symbolMeant(value, dice, scope)) continue;
        if (parameter.takes === 'rolled') this.rolls(value, scope);
        shapes.set(parameter.name, [...(shapes.get(parameter.name) ?? []), { node: value, shape: this.shape(value, scope) }]);
      }
    }
    if (node.cases) this.casesOf(node.cases, scope);
    const main = (first && shapes.get(first.name)) ?? [];
    switch (info.kind) {
      case 'dice': return this.ofDice(node, info, bound, main, shapes, scope);
      case 'sums': return this.ofSums(node, info, main);
      case 'one': return this.ofOne(node, info, main);
      default: return this.ofPlaces(node, info, shapes);
    }
  }

  /** `4d[S, F]c(S)`: the symbol of a face, with no quotes. */
  private symbolMeant(node: NameNode, of: Shape, scope: Scope): boolean {
    if (of.is !== 'set' || !of.faces?.symbols.includes(nameKey(node.name)) || node.program || scope.get(node.name)) return false;
    this.fail('unknownName', node, [wrap(node, '"', '"')], { part: node.name });
    return true;
  }

  private namesInConditions({ conditions }: ConditionsNode, dice: Shape, scope: Scope): void {
    for (const condition of conditions) {
      if (condition.type === 'word') continue;
      if (condition.value.type === 'name' && this.symbolMeant(condition.value, dice, scope)) continue;
      this.shape(condition.value, scope);
    }
  }

  /** Whether something in a part can roll, and the first name in it that already did. */
  private rollOf(node: Node, scope: Scope): { can: boolean; rolled: NameNode | null } {
    const known = this.rollers.get(node);
    if (known) return known;
    const found = ((): { can: boolean; rolled: NameNode | null } => {
      if (node.type === 'dice' || node.type === 'table' || node.type === 'missing' || node.type === 'block') return { can: true, rolled: null };
      if (node.type === 'name') {
        const binding = node.program ? undefined : scope.get(node.name);
        if (binding?.kind !== 'value') return { can: true, rolled: null };
        return { can: false, rolled: isRolled(binding.shape) ? node : null };
      }
      if (node.type === 'call') {
        const info = this.functionOf(node, scope);
        if (!info || RANDOM.has(info.name) || !FUNCTIONS.includes(info)) return { can: true, rolled: null };
      }
      const parts = childrenOf(node).map((part) => this.rollOf(part, scope));
      return { can: parts.some(({ can }) => can), rolled: parts.find(({ rolled }) => rolled)?.rolled ?? null };
    })();
    this.rollers.set(node, found);
    return found;
  }

  /** What the function itself rolls has to have something to roll. */
  private rolls(node: Node, scope: Scope): void {
    const { can, rolled: name } = this.rollOf(node, scope);
    if (can || !name) return;
    const { declaration } = scope.get(name.name)!;
    const uses = (this.text.match(/[\p{L}_][\p{L}\p{M}\p{N}_]*/gu) ?? []).filter((word) => nameKey(word) === nameKey(name.name)).length;
    const repairs = declaration && uses === 2 ? [repair(change(declaration.at.end, declaration.at.end, '()'))] : [];
    this.fail('alreadyRolled', name, repairs);
  }

  private ofDice(node: CallNode, info: FunctionInfo, bound: Bound, main: readonly { node: Node; shape: Shape }[], shapes: ReadonlyMap<string, { node: Node; shape: Shape }[]>, scope: Scope): Shape {
    const isMethod = node.of !== null;
    if (main.length === 0) return UNKNOWN;
    // `count(6d10 >= 8)` has its own error.
    if (node.form === 'call' && main.some(({ node: { type }, node: one }) => type === 'binary' && COMPARATORS.has((one as BinaryNode).operator))) return UNKNOWN;
    let set: Shape;
    const [only] = main;
    if (main.length === 1 && only.shape.is === 'results' && (isMethod || info.lines)) return this.ofLines(node, info, only.node, only.shape);
    if (main.length === 1 && only.shape.is !== 'results') {
      set = only.shape;
      if (set.is === 'number') {
        const inside = plain(only.node);
        this.fail('calculationAsDice', only.node, info.kind === 'dice' && node.form === 'alias' ? this.movedAlias(node, inside, scope) : [], { part: this.slice(only.node) });
        return UNKNOWN;
      }
      if (set.is === 'text' || set.is === 'check' || set.is === 'maybe') {
        this.number(set, only.node);
        return UNKNOWN;
      }
    } else {
      const joined = this.setShape(main);
      // Each line goes in as one piece, with its total.
      set = joined.is === 'set' && main.some(({ shape }) => shape.is === 'results') ? { ...joined, calculations: true, faces: null } : joined;
    }
    if (set.is !== 'set') return UNKNOWN;
    if (ROLLS_AGAIN.test(info.name) && set.calculations) {
      this.fail('onlyForDice', node.form === 'alias' ? node.at : only.node, [], { part: node.form === 'alias' ? this.slice(node.at) : info.name });
      return UNKNOWN;
    }
    this.facesOf.set(node, { faces: set.faces });
    this.possible(node, info, bound, set.faces);
    switch (info.gives) {
      case 'number': return NUMBER_WITH_DICE;
      case 'piece': return info.name === 'reduce' ? UNKNOWN : ONE_DIE;
      case 'results': return info.name === 'each' || info.name === 'tally'
        ? { is: 'results', line: info.name === 'each' ? ONE_DIE : ROLLED, size: null, names: [] }
        : { is: 'results', line: UNKNOWN, size: null, names: [], late: false };
      case 'same': return this.changedSet(info, set, shapes);
      default: return UNKNOWN;
    }
  }

  private changedSet({ name }: FunctionInfo, set: SetShape, shapes: ReadonlyMap<string, { node: Node; shape: Shape }[]>): Shape {
    if (/^keep(Highest|Lowest|Middle)$/.test(name) || name === 'pick' || name === 'farthest') {
      const amount = shapes.get('amount')?.[0]?.shape;
      const one = amount === undefined || (amount.is === 'number' && amount.value !== undefined && amount.value <= 1);
      return { ...set, many: set.many && !one };
    }
    if (/^(explode|penetrate)/.test(name)) return { ...set, many: true };
    const sameFaces = /^(reroll|keep|drop|sort|critical|fumble|reverse|slice|except|only|inSets|mark)/.test(name);
    return sameFaces ? set : { ...set, faces: null, many: set.many || /^(whileEqual|openEnded)$/.test(name) };
  }

  /** An operation on the lines of results. */
  private ofLines(node: CallNode, info: FunctionInfo, main: Node, results: ResultsShape): Shape {
    if (!info.lines) {
      const { of } = node;
      const alias = this.text.slice(node.at.start, node.end);
      const each = node.form === 'alias' && of?.type === 'group' && of.items.every(({ value }) => value.type === 'dice')
        ? [repair(...of.items.map(({ value }) => change(value.end, value.end, alias)), change(node.at.start, node.end, ''))]
        : [];
      this.fail('onlyForDice', node.at, each, { part: node.form === 'alias' ? this.slice(node.at) : info.name });
      return UNKNOWN;
    }
    if (results.line.is === 'results' && info.gives !== 'piece' && !['slice', 'reverse', 'size', 'each'].includes(info.name)) {
      this.fail('lineWithLines', main);
      return UNKNOWN;
    }
    if (!FUNCTIONS.includes(info)) return UNKNOWN;
    switch (info.gives) {
      case 'number': return NUMBER_WITH_DICE;
      case 'piece': {
        if (info.name === 'reduce') return UNKNOWN;
        // The sets, sequences and groups that a roll can have or not.
        return results.line.is === 'unknown' && this.canBeEmpty(main) ? { is: 'maybe', some: UNKNOWN } : results.line;
      }
      case 'same': return { ...results, size: /^(map|sortUp|sortDown|reverse)$/.test(info.name) ? results.size : null };
      default: return results;
    }
  }

  private canBeEmpty(node: Node): boolean {
    const inside = plain(node);
    return (inside.type === 'call' || inside.type === 'member') && /^(sets|runs|groups)$/i.test(inside.name);
  }

  /** `(2d20 + 5)kh1` was meant as `2d20kh1 + 5`. */
  private movedAlias(node: CallNode, inside: Node, scope: Scope): Repair[] {
    if (inside.type !== 'binary' || (inside.operator !== '+' && inside.operator !== '-') || node.of?.type !== 'group') return [];
    const alias = this.text.slice(node.at.start, node.end);
    const [left, right] = [inside.left, inside.right].map((side) => this.shape(side, scope));
    const text = left.is === 'set' && right.is === 'set' && inside.operator === '+'
      ? `[${this.slice(inside.left)}, ${this.slice(inside.right)}]${alias}`
      : left.is === 'set' && inside.left.type === 'dice' ? `${this.slice(inside.left)}${alias}${this.text.slice(inside.left.end, inside.end)}` : null;
    return text === null ? [] : [repair(change(node.start, node.end, text))];
  }

  /** The conditions that no face can pass. */
  private possible(node: CallNode, info: FunctionInfo, bound: Bound, faces: FacesShape | null): void {
    if (!faces) return;
    if (/^(explode|compound|penetrate)/.test(info.name) && !bound.has('on') && Math.max(...faces.numbers.map(({ to }) => to), 0) <= 0) {
      this.fail('noHighestFace', node.at, faces.symbols.length > 0 && node.form === 'alias' ? [repair(change(node.end, node.end, `("${this.symbolOf(node, faces)}")`))] : []);
    }
    for (const { name, takes } of info.parameters) {
      if (takes !== 'condition') continue;
      for (const { value } of bound.get(name) ?? []) {
        if (value.type === 'conditions') {
          for (const condition of value.conditions) this.possibleCondition(condition, faces);
        } else if (value.type === 'number' || value.type === 'text') {
          this.possibleCondition({ type: 'is', start: value.start, end: value.end, value }, faces);
        }
      }
    }
  }

  private symbolOf(node: CallNode, faces: FacesShape): string {
    const dice = node.of && plain(node.of);
    const terms = dice?.type === 'dice' && dice.faces.kind === 'list' ? dice.faces.faces.flatMap(({ shows }) => ('from' in shows ? [] : shows)) : [];
    return terms.flatMap((term) => (term.type === 'symbol' ? [term.symbol] : []))[0] ?? faces.symbols[0];
  }

  private possibleCondition(condition: Condition, faces: FacesShape): void {
    if (condition.type === 'word') return;
    const { value } = condition;
    if (value.type === 'text') {
      if (!faces.symbols.includes(nameKey(value.value))) this.fail('impossibleCondition', condition);
      return;
    }
    const some = (test: (from: number, to: number) => boolean): boolean => faces.numbers.some(({ from, to }) => test(from, to)) || (faces.symbols.length > 0 && test(0, 0));
    let possible = true;
    if (value.type === 'number') {
      const n = value.value;
      const operator = condition.type === 'compare' ? condition.operator : '==';
      possible = some((from, to) => ({
        '==': n >= from && n <= to && Number.isInteger(n), '!=': from !== n || to !== n, '>': to > n, '>=': to >= n, '<': from < n, '<=': from <= n,
      })[operator]);
    } else if (value.type === 'binary' && value.operator === '..' && value.left.type === 'number' && value.right.type === 'number') {
      const [low, high] = [value.left.value, value.right.value];
      if (low > high) return;
      possible = some((from, to) => Math.ceil(Math.max(low, from)) <= Math.min(high, to));
    }
    if (possible) return;
    const digits = [...this.slice(value)];
    const each = condition.type === 'is' && digits.length > 1 && digits.every((digit) => /[0-9]/.test(digit) && hasFace(faces, Number(digit)));
    this.fail('impossibleCondition', condition, each ? [repair(change(value.start, value.end, `(${digits.join(', ')})`))] : []);
  }

  private ofSums(node: CallNode, info: FunctionInfo, main: readonly { node: Node; shape: Shape }[]): Shape {
    let some: Shape = NUMBER_WITH_DICE;
    let refused = false;
    for (const { node: argument, shape } of main) {
      const line = shape.is === 'results' ? shape.line : shape;
      if (line.is === 'results') {
        if (info.name !== 'sum') this.fail('lineWithLines', argument);
        continue;
      }
      if (line.is === 'check' && (info.name === 'max' || info.name === 'min')) {
        some = CHECK;
        continue;
      }
      this.number(line, argument);
      if (info.name === 'sum' || shape.is !== 'set' || !shape.many || shape.loose || refused) continue;
      this.looseOrTotal(node, info, argument, main);
      refused = true;
    }
    if (!FUNCTIONS.includes(info)) return UNKNOWN;
    if (info.gives === 'results') return { is: 'results', line: ROLLED, size: null, names: [] };
    const values = main.map(({ shape }) => (shape.is === 'number' ? shape.value : undefined));
    if (some !== CHECK && values.length > 0 && values.every((value): value is number => value !== undefined)) {
      if (info.name === 'max') return { is: 'number', value: Math.max(...values) };
      if (info.name === 'min') return { is: 'number', value: Math.min(...values) };
      if (info.name === 'sum') return { is: 'number', value: values.reduce((a, b) => a + b, 0) };
    }
    return some;
  }

  /** `max(4d6, 2d8)`: the highest of six dice, or of two totals. */
  private looseOrTotal(node: CallNode, info: FunctionInfo, argument: Node, main: readonly { node: Node; shape: Shape }[]): void {
    const all = { start: main[0].node.start, end: main[main.length - 1].node.end };
    const dice = main.every(({ shape }) => shape.is === 'set' && !shape.calculations);
    const repairs: Repair[] = [];
    if (node.form === 'call') {
      const alias = main.length === 1 && dice && (info.name === 'max' || info.name === 'min') && argument.type === 'dice';
      if (dice && !alias) repairs.push(wrap(all, '[', ']'));
      if (main.length > 1) repairs.push(dice ? wrap(all, '(') : wrap(argument, 'sum('));
      if (alias) {
        repairs.push(repair(change(node.start, node.end, `${this.slice(argument)}${info.name === 'max' ? 'kh' : 'kl'}`)));
      }
    }
    this.fail('looseOrTotal', argument, repairs);
  }

  private ofOne(node: CallNode, info: FunctionInfo, main: readonly { node: Node; shape: Shape }[]): Shape {
    if (main.length === 0) return UNKNOWN;
    const one = (operand: { node: Node; shape: Shape }): Shape => this.lift([operand], ([shape]) => {
      if (info.gives === 'body') {
        if (shape.is === 'maybe') this.number(shape, operand.node);
        return shape.is === 'set' ? (info.name === 'note' ? shape : ROLLED) : shape;
      }
      if (!FUNCTIONS.includes(info)) return UNKNOWN;
      this.number(shape, operand.node);
      const run = MATH[info.name];
      if (run && shape.is === 'number' && shape.value !== undefined) return this.finite(run(shape.value), node);
      return isRolled(shape) ? ROLLED : shape.is === 'number' ? NUMBER : UNKNOWN;
    });
    if (main.length === 1) return one(main[0]);
    return { is: 'results', line: main.map(one).reduce(merged), size: main.length, names: [] };
  }

  private ofPlaces(node: CallNode, info: FunctionInfo, shapes: ReadonlyMap<string, { node: Node; shape: Shape }[]>): Shape {
    if (!FUNCTIONS.includes(info)) return UNKNOWN;
    const [body] = shapes.get('body') ?? [];
    if (info.name === 'repeat') {
      const [times] = shapes.get('times') ?? [];
      if (!times || !body) return UNKNOWN;
      this.number(times.shape, times.node);
      return this.repeated(times.shape, times.node, body.shape);
    }
    if (info.name === 'until') return body?.shape.is === 'set' ? ROLLED : body?.shape ?? UNKNOWN;
    if (info.gives !== 'number') return UNKNOWN;
    const operands = [...shapes.values()].flat();
    return this.lift(operands, (all) => {
      all.forEach((shape, i) => this.number(shape, operands[i].node));
      const [x, y] = all;
      if (x?.is === 'number' && x.value !== undefined && y?.is === 'number' && y.value !== undefined) {
        return this.finite(info.name === 'pow' ? x.value ** y.value : Math.atan2(x.value, y.value), node);
      }
      return all.some(isRolled) ? ROLLED : NUMBER;
    });
  }
}

/** The names of a program that gives them in lists. */
function finderOf({ values = [], formulas = [], tables = [] }: ProgramNames): NameFinder {
  const all = new Map([...values.map((name) => [nameKey(name), 'value'] as const), ...formulas.map((name) => [nameKey(name), 'formula'] as const)]);
  const known = new Set(tables.map(nameKey));
  return {
    find: (name) => all.get(nameKey(name)),
    hasTable: (name) => known.has(nameKey(name)) || known.has(nameKey(name.split('#')[0].trim())),
  };
}

/** A count, or a sum: a number with nothing to choose from. */
const NUMBER_WITH_DICE: Shape = { is: 'number', dice: true };

/** The errors that already say why an argument is missing. */
const EXPLAIN_MISSING: ReadonlySet<ErrorCode> = new Set([
  'numberAmongDice', 'comparisonAmongDice', 'amountOrCondition', 'secondSetWithoutName', 'secondValue', 'argumentWithoutName', 'unknownArgument', 'missingArgument',
] as const);

function isRolled(shape: Shape): boolean {
  if (shape.is === 'results') return isRolled(shape.line);
  return shape.is === 'set' || shape.is === 'check' || (shape.is === 'number' && shape.dice === true);
}

/** Results that a name holds. */
function asName(shape: Shape): Shape {
  return shape.is === 'results' ? { ...shape, fromName: true, late: false } : shape;
}

/** Results of a block or of a function: a source of their own. */
function asLocal(shape: Shape): Shape {
  return shape.is === 'results' ? { ...shape, fromName: false, late: false } : shape;
}

/** What can be one shape or the other. */
function merged(a: Shape, b: Shape): Shape {
  if (a.is === 'maybe' || b.is === 'maybe') return { is: 'maybe', some: UNKNOWN };
  if (a.is === 'number' && b.is === 'number') return a.dice || b.dice ? ROLLED : NUMBER;
  if ((a.is === 'number' || a.is === 'set') && (b.is === 'number' || b.is === 'set')) return a.is === 'set' && b.is === 'set' ? { is: 'set', many: a.many || b.many, faces: null } : UNKNOWN;
  return a.is === b.is && a.is !== 'results' ? a : UNKNOWN;
}

const hasFace = (faces: FacesShape, value: number): boolean => faces.numbers.some(({ from, to }) => value >= from && value <= to);

/** `c.passed`: after what can have a member. */
function wrapMember(node: Node, members: readonly string[]): Repair[] {
  if (node.type === 'name') return members.map((member) => repair(change(node.end, node.end, `.${member}`)));
  if (node.type === 'check' || node.type === 'repeat') return members.map((member) => wrap(node, '(', `).${member}`));
  return [];
}

/** Changes in the same place, as one. */
function joined(changes: readonly Change[]): Change[] {
  const list: Change[] = [];
  for (const one of changes) {
    const last = list[list.length - 1];
    if (last && last.start === last.end && last.end === one.start) list[list.length - 1] = change(last.start, one.end, last.text + one.text);
    else list.push(one);
  }
  return list;
}
