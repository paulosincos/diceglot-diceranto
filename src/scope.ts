/** What a name is while a formula rolls, or while the parts that give results are looked for. */
import { nameKey } from './functions.ts';
import type { FunctionInfo } from './functions.ts';
import type { Source } from './program.ts';
import type { Declaration, Node } from './tree.ts';
import type { SingleValue, Value } from './values.ts';

/** What gives results: the names of its lines, and what is inside of each line when it has lines too. */
export interface Lines {
  readonly names: readonly string[];
  readonly inside: Lines | null;
}

/** Something that rolls when it is used, in the place where it was written. */
export interface Rolled {
  readonly is: 'rolled';
  readonly node: Node;
  readonly env: Env;
}

export interface Definition {
  readonly is: 'definition';
  readonly declaration: Declaration;
  readonly info: FunctionInfo;
  /** What its body sees: the names before it, and itself. */
  env: Env;
  /** The lines that it gives, once they are known. */
  lines?: Lines | null;
  /** While its lines are being looked for, so that one that calls itself ends. */
  busy?: boolean;
}

export type Binding =
  | { readonly is: 'value'; readonly value: Value }
  /** A value that did not roll yet. */
  | { readonly is: 'expected'; readonly lines: Lines | null }
  | Definition
  | Rolled;

/** The names, from the last one to the first. A definition keeps the ones before it, so they are never changed. */
export interface Scope {
  readonly key: string;
  readonly binding: Binding;
  readonly outside: Scope | null;
}

export interface Env {
  readonly source: Source;
  readonly scope: Scope | null;
  /** In a region that runs once for each line: the value of this line, for each part that gives results. */
  readonly current: ReadonlyMap<Node, SingleValue> | null;
  /** The parts that give results, that were already looked for with these names. */
  readonly known: Map<Node, Lines | null>;
  /** The same, for whole regions. */
  readonly regions: Map<Node, Lines | null>;
}

export const startOf = (source: Source): Env => ({ source, scope: null, current: null, known: new Map(), regions: new Map() });

/** For a line: the parts that already have their value do not give results any more. */
export const withCurrent = (env: Env, current: ReadonlyMap<Node, SingleValue>): Env => ({
  ...env, current: env.current ? new Map([...env.current, ...current]) : current, known: new Map(), regions: new Map(),
});

export function withName(env: Env, name: string, binding: Binding): Env {
  return { ...env, scope: { key: nameKey(name), binding, outside: env.scope }, known: new Map(), regions: new Map() };
}

/** A definition sees itself. */
export function withDefinition(env: Env, declaration: Declaration, info: FunctionInfo): Env {
  const definition: Definition = { is: 'definition', declaration, info, env };
  definition.env = withName(env, declaration.name, definition);
  return definition.env;
}

export function find(env: Env, name: string): Binding | undefined {
  const key = nameKey(name);
  for (let scope = env.scope; scope; scope = scope.outside) if (scope.key === key) return scope.binding;
  return undefined;
}
