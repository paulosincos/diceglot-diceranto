/**
 * The regions of a formula, and their sources: the parts that give results. They are known from the text and from the values
 * of the names, before anything of the region rolls. See "Parallel lines" in `spec/semantics.md`.
 */
import { asCall, asMember, bind, isInRegion, mainOf, MEMBERS, pathOf, plain, QUESTIONS } from './calls.ts';
import type { Bound } from './calls.ts';
import { BY_NAME, infoOf, nameKey } from './functions.ts';
import type { FunctionInfo } from './functions.ts';
import type { Book, ProgramFormula } from './program.ts';
import { find, startOf, withDefinition, withName } from './scope.ts';
import type { Definition, Env, Lines, Rolled } from './scope.ts';
import type { CallNode, MemberNode, NameNode, Node } from './tree.ts';
import type { Value } from './values.ts';

const PLAIN: Lines = { names: [], inside: null };

/** What a call runs. */
export type Target =
  | { readonly is: 'notation'; readonly info: FunctionInfo }
  | { readonly is: 'program'; readonly value: ProgramFormula }
  | Definition
  | Rolled;

function ofValue(value: Value): Lines | null {
  if (value.is !== 'results') return null;
  const [first] = value.lines;
  return { names: value.lines.flatMap(({ name }) => (name === null ? [] : [name])), inside: first ? ofValue(first.value) : null };
}

/** Whether the lines, or the ones inside of them, have a line with this name. */
export function hasLine(lines: Lines | null, name: string): boolean {
  for (let one = lines; one; one = one.inside) if (one.names.some((other) => nameKey(other) === nameKey(name))) return true;
  return false;
}

export class Regions {
  private readonly book: Book;
  private readonly formulas = new Map<string, Lines | null>();

  constructor(book: Book) {
    this.book = book;
  }

  /** The path of the program that a member is, as `hp.max`, when the program knows it. */
  path(node: MemberNode, env: Env): string | null {
    const path = pathOf(node);
    if (!path || (!path.program && find(env, path.first))) return null;
    return this.book.find(path.name) ? path.name : null;
  }

  /** The text of the saved formula that a name, a path or a call is. */
  saved(node: Node, env: Env): string | null {
    return this.formulaOf(node, env)?.formula ?? null;
  }

  /** The saved formula that a name or a path is. */
  private formulaOf(node: Node, env: Env): ProgramFormula | null {
    if (node.type === 'call') {
      const target = this.target(node, env);
      return target?.is === 'program' ? target.value : null;
    }
    const name = node.type === 'member' ? this.path(node, env) : node.type === 'name' && (node.program || !find(env, node.name)) ? node.name : null;
    const value = name === null ? undefined : this.book.value(name);
    return typeof value === 'object' ? value : null;
  }

  /** What a call, or a method with no parentheses, runs. The names of the formula come first, and then the ones of the notation. */
  target(node: CallNode, env: Env): Target | null {
    const info = BY_NAME.get(nameKey(node.name));
    if (node.form !== 'alias') {
      const saved = node.form === 'method' && node.of && node.args.length === 0 ? this.formulaOf(asMember(node), env) : null;
      if (saved) return { is: 'program', value: saved };
      const binding = node.program ? undefined : find(env, node.name);
      if (binding?.is === 'definition' || binding?.is === 'rolled') return binding;
      const value = node.form === 'call' ? this.book.value(node.name) : undefined;
      if (typeof value === 'object') return { is: 'program', value };
      if (node.program) return null;
    }
    return info ? { is: 'notation', info } : null;
  }

  /** The parts of a region that give results, in the order of the text. */
  sources(node: Node, env: Env): Node[] {
    const found: Node[] = [];
    this.collect(node, env, found, false);
    return found;
  }

  /** The sources of what is inside of one: `(1, 2)..5`, or `f((1, 2))` when `f` gives results too. */
  sourcesInside(node: Node, env: Env): Node[] {
    const found: Node[] = [];
    this.collectInside(node, env, found, false);
    return found;
  }

  /** The lines that a region gives, or null when it gives one value. */
  linesOf(node: Node, env: Env): Lines | null {
    const known = env.regions.get(node);
    if (known !== undefined) return known;
    const lines = this.findLines(node, env);
    env.regions.set(node, lines);
    return lines;
  }

  private findLines(node: Node, env: Env): Lines | null {
    const sources = this.sources(node, env);
    if (sources.length === 0) return null;
    const all = sources.map((source) => this.source(source, env)!);
    if (sources[0] === plain(node)) return all[0];
    return { names: all.find(({ names }) => names.length > 0)?.names ?? [], inside: null };
  }

  /** `late`: in a part that may not run, only a name that already has its results is a source. */
  private collect(node: Node, env: Env, found: Node[], late: boolean): void {
    if (env.current?.has(node)) return;
    if (this.source(node, env)) {
      if (!late || (node.type === 'name' && this.isValue(node, env))) found.push(node);
      return;
    }
    this.collectInside(node, env, found, late);
  }

  private isValue(node: NameNode, env: Env): boolean {
    const binding = node.program ? undefined : find(env, node.name);
    return binding?.is === 'value' || binding?.is === 'expected';
  }

  private collectInside(node: Node, env: Env, found: Node[], late: boolean): void {
    const go = (part: Node | null, notSure = false): void => {
      if (part) this.collect(part, env, found, late || notSure);
    };
    switch (node.type) {
      case 'template': node.parts.forEach((part) => go(part)); return;
      case 'dice':
        go(node.amount);
        if (node.faces.kind === 'expression') go(node.faces.value);
        if (node.faces.kind !== 'list') return;
        for (const { shows, weight } of node.faces.faces) {
          if (!('from' in shows)) for (const term of shows) if (term.type === 'expression') go(term.value);
          go(weight);
        }
        return;
      case 'group': if (node.items.length === 1 && node.items[0].title === null) go(node.items[0].value); return;
      case 'label': go(node.of); return;
      case 'sign': case 'not': case 'in': go(node.value); return;
      case 'binary': go(node.left); go(node.right, node.operator === 'and' || node.operator === 'or' || node.operator === '??'); return;
      case 'check': go(node.total); go(node.target); go(node.step); return;
      case 'conditional': go(node.test); go(node.yes, true); go(node.no, true); return;
      case 'switch': go(node.value); node.cases.forEach(({ value }) => go(value, true)); return;
      case 'member': this.collectMember(node, env, found, late); return;
      case 'call': this.collectCall(node, env, found, late); return;
      default:
    }
  }

  private collectCall(node: CallNode, env: Env, found: Node[], late: boolean): void {
    const target = this.target(node, env);
    if (target?.is !== 'notation' && target?.is !== 'definition') return;
    const { info } = target;
    const bound = bind(node, info);
    const many = info.kind === 'one' && mainOf(bound, info).length > 1;
    for (const one of bound) {
      if (isInRegion(one, info) && !(many && one.parameter === info.parameters[0])) this.collect(one.value as Node, env, found, late);
    }
  }

  private collectMember(node: MemberNode, env: Env, found: Node[], late: boolean): void {
    if (this.path(node, env) !== null || this.isQuestion(node, env)) return;
    const key = nameKey(node.name);
    if (hasLine(this.linesOf(node.of, env), key)) return;
    if (MEMBERS.has(key)) this.collect(node.of, env, found, late);
    else this.collectCall(asCall(node), env, found, late);
  }

  /** `x.max`, where `x` is something that rolls at each use. */
  isQuestion({ name, of }: MemberNode, env: Env): boolean {
    if (!QUESTIONS.has(nameKey(name))) return false;
    if (of.type === 'member') return this.formulaOf(of, env) !== null;
    if (of.type !== 'name') return false;
    const binding = of.program ? undefined : find(env, of.name);
    return binding ? binding.is === 'definition' || binding.is === 'rolled' : this.book.find(of.name) !== undefined;
  }

  /** The lines of a part that is a source by itself. Each part is looked at once for the same names. */
  source(node: Node, env: Env): Lines | null {
    const known = env.known.get(node);
    if (known !== undefined) return known;
    const lines = env.current?.has(node) ? null : this.findSource(node, env);
    env.known.set(node, lines);
    return lines;
  }

  private findSource(node: Node, env: Env): Lines | null {
    switch (node.type) {
      case 'group': {
        const [first] = node.items;
        if (node.items.length === 1 && first.title === null) return null;
        return { names: node.items.flatMap(({ title }) => (title === null ? [] : [title])), inside: this.linesOf(first.value, env) };
      }
      case 'repeat': return { names: [], inside: this.linesOf(node.body, env) };
      case 'binary': return node.operator === '..' ? PLAIN : null;
      case 'name': {
        const binding = node.program ? undefined : find(env, node.name);
        if (binding?.is === 'value') return ofValue(binding.value);
        if (binding?.is === 'expected') return binding.lines;
        if (binding?.is === 'rolled') return this.linesOf(binding.node, binding.env);
        if (binding) return this.ofDefinition(binding, [], env);
        return this.ofProgram(node.name);
      }
      case 'block': {
        let inside = env;
        for (const declaration of node.declarations) {
          inside = declaration.parameters
            ? withDefinition(inside, declaration, infoOf(declaration, env.source.text))
            : withName(inside, declaration.name, { is: 'expected', lines: this.linesOf(declaration.value, inside) });
        }
        return this.linesOf(node.result, inside);
      }
      case 'call': return this.ofCall(node, env);
      case 'member': {
        const path = this.path(node, env);
        if (path !== null) return this.ofProgram(path);
        if (this.isQuestion(node, env)) return null;
        const key = nameKey(node.name);
        const lines = this.linesOf(node.of, env);
        if (hasLine(lines, key)) return picked(lines!, key);
        return MEMBERS.has(key) ? null : this.ofCall(asCall(node), env);
      }
      default: return null;
    }
  }

  private ofProgram(name: string): Lines | null {
    const value = this.book.value(name);
    return typeof value === 'object' ? this.ofFormula(value) : null;
  }

  /** What the program rolls by itself, with no text to read, has no lines that are known before it rolls. */
  private ofFormula({ formula: text }: ProgramFormula): Lines | null {
    if (text === undefined) return null;
    const known = this.formulas.get(text);
    if (known !== undefined) return known;
    // One that uses itself ends here.
    this.formulas.set(text, null);
    const { formula } = this.book.source(text, null);
    const lines = this.ofProgramText(formula, startOf({ text, formula, usedAt: null }));
    this.formulas.set(text, lines);
    return lines;
  }

  private ofProgramText(formula: { readonly start: number; readonly end: number } & Pick<Extract<Node, { type: 'block' }>, 'declarations' | 'result'>, env: Env): Lines | null {
    const { start, end, declarations, result } = formula;
    return this.findSource({ type: 'block', start, end, declarations, result }, env);
  }

  private ofCall(node: CallNode, env: Env): Lines | null {
    const target = this.target(node, env);
    if (!target) return null;
    if (target.is === 'program') return this.ofFormula(target.value);
    if (target.is === 'rolled') return this.linesOf(target.node, target.env);
    const { info } = target;
    const bound = bind(node, info);
    const main = mainOf(bound, info);
    if (info.kind === 'one' && main.length > 1) return PLAIN;
    if (target.is === 'definition') return this.ofDefinition(target, bound, env);
    if (info.name === 'repeat') {
      const body = bound.find(({ parameter }) => parameter.takes === 'rolled');
      return { names: [], inside: body ? this.linesOf(body.value as Node, env) : null };
    }
    if (info.kind !== 'dice') return null;
    const lines = main.length === 1 && info.lines ? this.linesOf(main[0], env) : null;
    switch (info.gives) {
      case 'same': return lines;
      case 'results': return lines ?? PLAIN;
      case 'piece': return info.name === 'reduce' ? null : lines?.inside ?? null;
      default: return null;
    }
  }

  private ofDefinition(definition: Definition, bound: readonly Bound[], env: Env): Lines | null {
    if (definition.lines !== undefined) return definition.lines;
    if (definition.busy) return null;
    definition.busy = true;
    const { declaration } = definition;
    let inside = definition.env;
    let same = true;
    for (const { name, kind } of declaration.parameters!) {
      const given = bound.find(({ parameter }) => parameter.name === name);
      if (kind === 'rolled' && given) {
        // What it gives can be another thing in each call.
        same = false;
        inside = withName(inside, name, { is: 'rolled', node: given.value as Node, env });
      } else {
        inside = withName(inside, name, { is: 'expected', lines: null });
      }
    }
    const lines = this.linesOf(declaration.value, inside);
    definition.busy = false;
    if (same) definition.lines = lines;
    return lines;
  }
}

/** What `.attack` gives: the line with that name, or the one of each line. */
function picked(lines: Lines, name: string): Lines | null {
  return lines.names.some((other) => nameKey(other) === name) ? lines.inside : { names: lines.names, inside: picked(lines.inside!, name) };
}
