/** Which argument goes to which parameter, in a call that has no error. */
import { nameKey } from './functions.ts';
import type { FunctionInfo, ParameterInfo } from './functions.ts';
import type { Argument, CallNode, MemberNode, Node } from './tree.ts';

export type Given = Argument['value'];

/** One argument, with its parameter, in the order of the text. */
export interface Bound {
  readonly parameter: ParameterInfo;
  readonly value: Given;
}

const known = new WeakMap<CallNode, { readonly info: FunctionInfo; readonly bound: readonly Bound[] }>();

/** The parameter that an unnamed argument of a function of dice can go to: a condition, that cannot be a die. */
const isCondition = (value: Given): boolean => value.type === 'conditions' || (value.type === 'binary' && value.operator === '..');

export function bind(node: CallNode, info: FunctionInfo): readonly Bound[] {
  const before = known.get(node);
  if (before?.info === info) return before.bound;
  const { parameters, kind } = info;
  const [first, ...others] = parameters;
  const bound: Bound[] = node.of && first ? [{ parameter: first, value: node.of }] : [];
  const second = others.find(({ takes }) => takes !== 'cases');
  const condition = others.find(({ takes }) => takes === 'condition');
  let place = 0;
  for (const { name, value } of node.args) {
    const parameter = name !== null ? parameters.find((one) => nameKey(one.name) === nameKey(name))
      : node.of ? second
      : kind === 'places' ? parameters[place++]
      : kind === 'dice' && condition && isCondition(value) ? condition
      : first;
    if (parameter) bound.push({ parameter, value });
  }
  known.set(node, { info, bound });
  return bound;
}

export const valuesFor = (bound: readonly Bound[], name: string): Given[] =>
  bound.filter(({ parameter }) => parameter.name === name).map(({ value }) => value);

/** The nodes for the first parameter: the dice, or the values to work on. */
export const mainOf = (bound: readonly Bound[], info: FunctionInfo): Node[] =>
  (info.parameters.length === 0 ? [] : valuesFor(bound, info.parameters[0].name)) as Node[];

/**
 * Whether an argument is part of the region around the call. The others are regions of their own, or conditions, or run inside
 * the function.
 */
export function isInRegion({ parameter }: Bound, info: FunctionInfo): boolean {
  if (parameter.takes !== 'value' && parameter.takes !== 'text') return false;
  return !(info.name === 'slice' && parameter.name === 'places');
}

const methods = new WeakMap<MemberNode, CallNode>();

/** `4d6.size`, as `4d6.size()`. */
export function asCall(node: MemberNode): CallNode {
  let call = methods.get(node);
  if (!call) methods.set(node, call = { ...node, type: 'call', form: 'method', program: false, args: [], cases: null });
  return call;
}

/** `hero.attack()`, as `hero.attack`. */
export const asMember = (node: CallNode): MemberNode => ({ type: 'member', start: node.start, end: node.end, of: node.of!, name: node.name, at: node.at });

/** The path that a member is, as `hp.max`, and what is before its first dot. Null when that is not a name. */
export function pathOf(node: MemberNode): { readonly name: string; readonly first: string; readonly program: boolean } | null {
  let path = '';
  let of: Node = node;
  while (of.type === 'member') {
    path = `.${of.name}${path}`;
    of = of.of;
  }
  return of.type === 'name' ? { name: of.name + path, first: of.name, program: of.program } : null;
}

/** What is inside a pair of parentheses that only holds one value. */
export function plain(node: Node): Node {
  let inside = node;
  while (inside.type === 'group' && inside.items.length === 1 && inside.items[0].title === null) inside = inside.items[0].value;
  return inside;
}

/** The questions to a definition, that rolls nothing. */
export const QUESTIONS: ReadonlySet<string> = new Set(['max', 'min', 'avg']);

/** What a value can have after a dot, before the functions. */
export const MEMBERS: ReadonlySet<string> = new Set([
  'total', 'target', 'passed', 'margin', 'steps', 'dice', 'iscritical', 'isfumble', 'note', 'tries', 'faces', 'index', 'label',
]);
