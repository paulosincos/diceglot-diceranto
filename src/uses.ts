/** What a formula uses of the program: the names that it does not declare, and the tables. */
import { MEMBERS, pathOf, QUESTIONS } from './calls.ts';
import { childrenOf } from './checker.ts';
import { BY_NAME, nameKey } from './functions.ts';
import type { Argument, Formula, Node, Place } from './tree.ts';

export interface Use extends Place {
  readonly kind: 'name' | 'table';
  /** The name, a path as `hero.attack`, or everything between the brackets of a table. */
  readonly name: string;
}

type Hidden = ReadonlySet<string>;

const adding = (hidden: Hidden, names: readonly string[]): Hidden => new Set([...hidden, ...names.map(nameKey)]);

/** Each one once, in the order of the text. */
export function usesOf(formula: Formula): Use[] {
  const uses = new Map<string, Use>();
  const add = (kind: Use['kind'], name: string, { start, end }: Place): void => {
    const key = `${kind} ${kind === 'name' ? nameKey(name) : name}`;
    if (!uses.has(key)) uses.set(key, { kind, name, start, end });
  };
  const argument = ({ value }: Argument, hidden: Hidden): void => {
    if (value.type === 'lambda') visit(value.body, adding(hidden, value.parameters));
    else if (value.type === 'conditions') for (const part of childrenOf(value)) visit(part, hidden);
    else visit(value, hidden);
  };
  const program = ({ declarations, result }: Pick<Formula, 'declarations' | 'result'>, outside: Hidden): void => {
    let hidden = outside;
    for (const { name, parameters, value } of declarations) {
      let inside = hidden;
      if (parameters) {
        inside = adding(hidden, [name]);
        for (const parameter of parameters) {
          if (parameter.standard) visit(parameter.standard, inside);
          inside = adding(inside, [parameter.name]);
        }
      }
      visit(value, inside);
      hidden = adding(hidden, [name]);
    }
    visit(result, hidden);
  };
  const visit = (node: Node, hidden: Hidden): void => {
    switch (node.type) {
      case 'table': add('table', node.name, node); return;
      case 'name': if (node.program || !hidden.has(nameKey(node.name))) add('name', node.name, node); return;
      case 'member': {
        const path = pathOf(node);
        if (!path) break;
        if (!path.program && hidden.has(nameKey(path.first))) return;
        const last = nameKey(node.name);
        // In `attack.max` and `attack.floor` the name is `attack`, and in `hero.attack` it is all of it. Only the program knows.
        if (MEMBERS.has(last) || QUESTIONS.has(last) || BY_NAME.has(last)) break;
        add('name', path.name, node);
        return;
      }
      case 'call': {
        if (node.form === 'call' && node.args.length === 0 && !BY_NAME.has(nameKey(node.name)) && (node.program || !hidden.has(nameKey(node.name)))) add('name', node.name, node);
        const path = node.form === 'method' && node.args.length === 0 && node.of && !BY_NAME.has(nameKey(node.name)) ? pathOf({ ...node, type: 'member', of: node.of }) : null;
        if (path && (path.program || !hidden.has(nameKey(path.first)))) add('name', path.name, node);
        else if (node.of) visit(node.of, hidden);
        for (const one of node.args) argument(one, hidden);
        for (const { test, value } of node.cases ?? []) {
          if (test) for (const part of childrenOf(test)) visit(part, hidden);
          visit(value, hidden);
        }
        return;
      }
      case 'block': program(node, hidden); return;
      default:
    }
    for (const part of childrenOf(node)) visit(part, hidden);
  };
  program(formula, new Set());
  return [...uses.values()].sort((a, b) => a.start - b.start);
}
