/** The tree of a formula. Every node has its place in the text, as it was written. */

/** Where something is in the text: from `start`, up to `end`, which is not part of it. */
export interface Place {
  readonly start: number;
  readonly end: number;
}

interface Of<T extends string> extends Place {
  readonly type: T;
}

export interface NumberNode extends Of<'number'> {
  readonly value: number;
}

export interface TextNode extends Of<'text'> {
  readonly value: string;
}

/** `$"{x} of fire"`: texts and expressions, in their order. */
export interface TemplateNode extends Of<'template'> {
  readonly parts: readonly Node[];
}

/** A name of the formula or of the program, or, with `program`, `@name`, only of the program. */
export interface NameNode extends Of<'name'> {
  readonly name: string;
  readonly program: boolean;
}

/** `[[Weapons#Damage]]`. The program reads what is inside. */
export interface TableNode extends Of<'table'> {
  readonly name: string;
}

export interface FixedFaces extends Of<'faces'> {
  readonly kind: 'number' | 'percent' | 'fate';
  /** The number of faces: 100 for `d%`, and 3 for `dF`. */
  readonly count: number;
}

export interface RolledFaces extends Of<'faces'> {
  readonly kind: 'expression';
  readonly value: Node;
}

export interface ListedFaces extends Of<'faces'> {
  readonly kind: 'list';
  readonly faces: readonly Face[];
}

export type Faces = FixedFaces | RolledFaces | ListedFaces;

/** One item in the list of faces: a range, or what one face shows. */
export interface Face extends Place {
  readonly shows: { readonly from: number; readonly to: number } | readonly FaceTerm[];
  readonly weight: Node | null;
}

export type FaceTerm =
  | (Of<'number'> & { readonly value: number })
  | (Of<'symbol'> & { readonly symbol: string; readonly times: number; readonly quoted: boolean })
  | (Of<'expression'> & { readonly value: Node });

export interface DiceNode extends Of<'dice'> {
  /** Null when it is left out: one die. */
  readonly amount: Node | null;
  readonly faces: Faces;
}

export interface SetNode extends Of<'set'> {
  readonly items: readonly Node[];
}

export interface GroupItem extends Place {
  readonly title: string | null;
  readonly value: Node;
}

/** `(...)`. With one item that has no title, it is only a pair of parentheses. */
export interface GroupNode extends Of<'group'> {
  readonly items: readonly GroupItem[];
}

export type Comparator = '==' | '!=' | '>' | '>=' | '<' | '<=';
export type ConditionWord = 'even' | 'odd' | 'highest' | 'lowest' | 'first';

export type Condition =
  | (Of<'compare'> & { readonly operator: Comparator; readonly value: Node })
  | (Of<'word'> & { readonly word: ConditionWord })
  /** Equal to the value, or in it when it is a range. */
  | (Of<'is'> & { readonly value: Node });

/** One or more conditions; any of them is enough. */
export interface ConditionsNode extends Of<'conditions'> {
  readonly conditions: readonly Condition[];
}

export interface LambdaNode extends Of<'lambda'> {
  readonly parameters: readonly string[];
  readonly body: Node;
}

export interface Argument extends Place {
  readonly name: string | null;
  readonly value: Node | ConditionsNode | LambdaNode;
}

/**
 * A call of a function, in any of its forms: `keepHighest(4d6, amount: 3)`, `4d6.keepHighest(3)` or `4d6kh3`. An alias has
 * the full name of its function, and its arguments have names.
 */
export interface CallNode extends Of<'call'> {
  readonly form: 'call' | 'method' | 'alias';
  readonly name: string;
  /** Where the name, or the alias, is written. */
  readonly at: Place;
  /** Only of the program: `@bless(3)`. */
  readonly program: boolean;
  /** What is before the dot or the alias; null in a call. */
  readonly of: Node | null;
  readonly args: readonly Argument[];
  /** The cases of `score { ... }`. */
  readonly cases: readonly Case[] | null;
}

/** `.name`, with nothing in parentheses: a member, the name of a line, or a method that needs nothing. */
export interface MemberNode extends Of<'member'> {
  readonly of: Node;
  readonly name: string;
  readonly at: Place;
}

export interface LabelNode extends Of<'label'> {
  readonly of: Node;
  readonly label: string;
}

export interface SignNode extends Of<'sign'> {
  readonly operator: '+' | '-';
  readonly value: Node;
}

export type BinaryOperator = '+' | '-' | '*' | '/' | '%' | '^' | '..' | 'and' | 'or' | '??' | Comparator;

export interface BinaryNode extends Of<'binary'> {
  readonly operator: BinaryOperator;
  readonly left: Node;
  readonly right: Node;
}

export interface NotNode extends Of<'not'> {
  readonly value: Node;
}

export interface InNode extends Of<'in'> {
  readonly value: Node;
  readonly list: Node;
}

/** `1d20 + 5 vs 15`. */
export interface CheckNode extends Of<'check'> {
  readonly total: Node;
  /** `>=` when none is written. */
  readonly operator: '>' | '>=' | '<' | '<=';
  readonly target: Node;
  readonly step: Node | null;
}

/** `3 # 1d20`. */
export interface RepeatNode extends Of<'repeat'> {
  readonly times: Node;
  readonly body: Node;
}

export interface ConditionalNode extends Of<'conditional'> {
  readonly test: Node;
  readonly yes: Node;
  readonly no: Node;
}

export interface Case extends Place {
  /** Null for `else`. */
  readonly test: Condition | null;
  readonly value: Node;
}

export interface SwitchNode extends Of<'switch'> {
  readonly value: Node;
  readonly cases: readonly Case[];
}

export interface Parameter extends Place {
  readonly name: string;
  /** `n`, `[dice]`, or `b()`, that the function rolls. */
  readonly kind: 'value' | 'set' | 'rolled';
  readonly standard: Node | null;
}

export interface Declaration extends Place {
  readonly name: string;
  readonly at: Place;
  /** Null for `x = ...`, which rolls at once; a list, that can be empty, for `x() = ...`. */
  readonly parameters: readonly Parameter[] | null;
  readonly value: Node;
}

export interface Program {
  readonly declarations: readonly Declaration[];
  readonly result: Node;
}

/** `{ a = 1d6; a * a }`. */
export interface BlockNode extends Of<'block'>, Program {}

/** What should be here and is not. A formula with one of these has an error. */
export type MissingNode = Of<'missing'>;

export type Node =
  | NumberNode | TextNode | TemplateNode | NameNode | TableNode | DiceNode | SetNode | GroupNode | CallNode | MemberNode
  | LabelNode | SignNode | BinaryNode | NotNode | InNode | CheckNode | RepeatNode | ConditionalNode | SwitchNode | BlockNode
  | MissingNode;

export interface Formula extends Of<'formula'>, Program {
  readonly title: string | null;
}
