/**
 * The reader: a text in, its tree and its errors out. It never throws, and goes on after an error.
 *
 * It follows `spec/grammar.md`, and `tests/agreement.test.ts` compares the two. What the grammar reads has no error here, and
 * what it refuses has at least one. The methods with "The grammar" in their comment read only what the grammar does. The others
 * find out what was meant when that is not enough.
 */
import { byPlace } from './errors.ts';
import type { Change, ErrorCode, FormulaError, Repair } from './errors.ts';
import { BY_NAME, nameKey } from './functions.ts';
import type { FunctionInfo } from './functions.ts';
import type {
  Argument, BinaryOperator, CallNode, Case, Comparator, Condition, ConditionWord, ConditionsNode, Declaration, DiceNode, Face,
  FaceTerm, Faces, Formula, GroupItem, LambdaNode, MissingNode, NameNode, Node, NumberNode, Parameter, Place, Program, TextNode,
} from './tree.ts';

export interface Reading {
  readonly formula: Formula;
  /** The errors, by their place. Empty when the formula is right. */
  readonly errors: readonly FormulaError[];
  readonly comments: readonly Place[];
}

/** How long a formula can be, and how many parentheses, brackets and braces can be inside each other. */
export const READING_LIMITS = { characters: 1000, levels: 50 } as const;

const WORD = /[\p{L}_][\p{L}\p{M}\p{N}_]*/uy;
const RUN = /[\p{L}\p{M}\p{N}_]+/uy;
const DIGITS = /[0-9]+/y;
const LOOSE = /[0-9]+(?:\.[0-9]+)?/y;
const GAP = /[ \t\r\n\u00A0]+/y;
const COMPARATOR = /==|!=|≠|>=|<=|≥|≤|>|</y;
const FOREIGN_COMPARATOR = /===|!==|<>|=<|=>|=(?!=)/y;
const NOT_A_COMMENT = /\/\/[ \t]*[+\-(]*[0-9]/y;
const LIKE_NUMBER = /[+\-(]*d?[0-9]/iy;
const TIMES_WORD = /(?:times(?=[ \t])|x(?=[0-9 \t(]|d[0-9]))/iy;
const OPERATOR_WORD = /(mod|div|plus|minus)(?=[ \t]+[\p{L}0-9(])/iuy;
const OPERATOR_WORDS = { mod: '%', div: '/', plus: '+', minus: '-' } as const;
const NUMBER_PLUS = /([0-9]+)\+(?=[ \t]*[:,)}])/y;
const DECLARES = /:=|[-+*/]=(?!=)|=(?![=<>])/y;
const CUT_ALIAS = /(!{1,2}p?o?|ro?|k|crit|fumble|mi|ma|c)([ \t]+)(?=(==|!=|>=|<=|[<>≥≤≠])|[0-9(])/iy;
const LOOSE_VALUE = /(?:!{1,2}p?o?|ro?|k|crit|fumble|mi|ma|c)(?:==|!=|>=|<=|[<>≥≤≠])?(-?@?[\p{L}_][\p{L}\p{M}\p{N}_]*)/iuy;
const TITLE_WORDS = /(\p{L}[\p{L}\p{M}'’]*(?:(?:[ \t]+|-)\p{L}[\p{L}\p{M}'’]*)*?)[ \t]+(?=[0-9]|d[0-9%])/iuy;
const LAST_WORDS = /\p{L}[\p{L}\p{M}\p{N}_'’ ,.-]*$/uy;
const CHOOSE_WORDS = /(?:(keep|drop)[ \t]+)?(?:the[ \t]+)?(?:(highest|lowest)(?![\p{L}(])(?:[ \t]+([0-9]+))?|(?<=(?:keep|drop)[ \t]+)([0-9]+))/iuy;
const ADVANTAGE = /(?:with[ \t]+)?(adv|dis)(?:advantage)?(?![\p{L}\p{N}_])/iuy;
/** Aliases as they are written, up to a parenthesis or to the end of the word. It finds them without reading what is inside. */
const ALIASES = ((): RegExp => {
  const sign = '(?:==|!=|>=|<=|[<>≥≤≠])';
  const number = '[-−–]?[0-9]+(?:\\.[0-9]+)?';
  const target = `(?:${sign}${number}|[0-9]+(?:\\.\\.[0-9]+)?)`;
  const one = `(?:(?:k[hlm]|d[hl])[0-9]*|k(?:${sign}${number}|[0-9]*)|(?:!!?p?o?(?!=)|ro?)${target}?|uo?|m[ia]${number}|(?:crit|fumble)${target}|s[ad])`;
  const open = `(?:k[hlm]?|d[hl]|!!?p?o?|ro?|m[ia]|crit|fumble|c)${sign}?\\(`;
  return new RegExp(`(?=[!\\p{L}])${one}*(?:${open}|(?:c${target}(?:f${target})?)?(?![\\p{L}\\p{M}\\p{N}_]))`, 'iuy');
})();
const KNOWN_CHARACTER = /[\p{L}\p{M}\p{N}_\s"“”„«»'’@()[\]{}.,:;+\-−–*×/÷%^=!<>≥≤≠?#]/u;

const PLACE_WORDS = new Set(['even', 'odd', 'highest', 'lowest', 'first', 'step']);
const CONDITION_WORDS = new Set(['even', 'odd', 'highest', 'lowest', 'first']);
/** The words that go on with an expression, after a value. */
const CONTINUES = new Set(['and', 'or', 'in', 'vs', 'switch', 'else', 'step', 'then']);
const FOREIGN_WORDS = new Set(['if', 'then', 'for', 'while', 'return', 'let', 'var', 'true', 'false', 'nothing']);
const RESERVED = new Set(['and', 'or', 'not', 'in', 'vs', 'switch', 'else', 'd', ...FOREIGN_WORDS]);

const AMOUNT_ALIASES = [['kh', 'keepHighest'], ['kl', 'keepLowest'], ['km', 'keepMiddle'], ['dh', 'dropHighest'], ['dl', 'dropLowest']] as const;
const AMOUNT_FUNCTIONS = new Set<string>(AMOUNT_ALIASES.map(([, name]) => name));
/** What people from other notations write, and the aliases that do it here. */
const FOREIGN_ALIASES: Readonly<Record<string, readonly string[]>> = {
  x: ['!', ' * '], e: ['!'], ex: ['!'], rr: ['r'], min: ['mi'], max: ['ma'], h: ['kh'], l: ['kl', 'dl'],
};
const PLAIN_SIGN: Readonly<Record<string, Comparator>> = { '≠': '!=', '≥': '>=', '≤': '<=' };
const FOREIGN_SIGN: Readonly<Record<string, Comparator>> = { '===': '==', '!==': '!=', '<>': '!=', '=<': '<=', '=>': '>=', '=': '==' };
const CLOSES: Readonly<Record<string, string>> = { '(': ')', '[': ']', '{': '}' };

const change = (start: number, end: number, text: string): Change => ({ start, end, text });
const repair = (...changes: Change[]): Repair => ({ changes: changes.sort((a, b) => a.start - b.start) });

/** The name of a function that explodes: `!`, `!!`, `!p` or `!!p`, with `o` at the end or not. */
function explosionOf(alias: string): string {
  const compound = alias.startsWith('!!');
  const penetrate = alias.includes('p');
  return (compound ? (penetrate ? 'compoundPenetrate' : 'compound') : penetrate ? 'penetrate' : 'explode') + (alias.endsWith('o') ? 'Once' : '');
}

/** Whether a function works with one unnamed argument, so that it can go around a value. */
const takesOne = ({ parameters: [first, ...others] }: FunctionInfo): boolean => first !== undefined && others.every(({ standard }) => standard !== undefined);

/** Whether an alias can go right after it. */
function isRolled(node: Node): boolean {
  return node.type === 'dice' || node.type === 'set' || node.type === 'group' || (node.type === 'call' && node.name !== 'count');
}

/** Reads any text. */
export function read(text: string): Reading {
  return new Reader(text).read();
}

interface Open {
  readonly sign: string;
  readonly at: number;
}

interface Known {
  readonly end: number;
  readonly value: Argument['value'];
  readonly errors: readonly FormulaError[];
}

class Reader {
  private readonly text: string;
  private at = 0;
  private errors: FormulaError[] = [];
  private readonly comments = new Map<number, Place>();
  /** The parentheses, brackets and braces around this place. */
  private readonly open: Open[] = [];
  /** The named arguments that were read already, by their place. Without it, some nested calls would take a time that doubles at each level. */
  private readonly known = new Map<number, Known>();
  /** The names declared so far, to guess what was meant. */
  private readonly declared = new Map<string, 'value' | 'function'>();
  /** The name that is being declared. */
  private declaring = '';
  private titled = false;
  private statement = 0;
  private beginning = 0;
  private stopped = false;

  constructor(text: string) {
    this.text = text;
  }

  read(): Reading {
    let title: string | null = null;
    let program: Program = { declarations: [], result: { type: 'missing', start: 0, end: 0 } };
    if (this.text.length > READING_LIMITS.characters) {
      this.stop(0, READING_LIMITS.characters);
    } else {
      this.skip();
      this.beginning = this.at;
      this.command();
      title = this.title();
      this.titled = title !== null;
      this.skip();
      program = this.program('');
    }
    const errors = [...this.errors].sort(byPlace).filter((error, i, sorted) => i === 0 || error.start !== sorted[i - 1].start);
    return {
      formula: { type: 'formula', start: 0, end: this.text.length, title, ...program },
      errors,
      comments: [...this.comments.values()].sort((a, b) => a.start - b.start),
    };
  }

  /** `/roll 1d6`, as in a chat. */
  private command(): void {
    const found = this.match(/\/[\p{L}]+[ \t]+(?=[^ ])/uy);
    if (!found) return;
    const end = this.at + found[0].length;
    this.fail('unexpected', this.at, this.at + found[0].trimEnd().length, [repair(change(this.at, end, ''))]);
    this.at = end;
    this.beginning = end;
  }

  // The text.

  private has(sign: string, at = this.at): boolean {
    return this.text.slice(at, at + sign.length).toLowerCase() === sign;
  }

  private take(sign: string): boolean {
    if (!this.has(sign)) return false;
    this.at += sign.length;
    return true;
  }

  private match(pattern: RegExp, at = this.at): RegExpExecArray | null {
    pattern.lastIndex = at;
    return pattern.exec(this.text);
  }

  private wordEnds(at = this.at): boolean {
    return !this.match(RUN, at);
  }

  private takeWord(word: string): boolean {
    if (!this.has(word) || !this.wordEnds(this.at + word.length)) return false;
    this.at += word.length;
    return true;
  }

  private takeMinus(): boolean {
    return this.take('-') || this.take('−') || this.take('–');
  }

  private slice(place: Place): string {
    return this.text.slice(place.start, place.end);
  }

  /** Goes over the spaces and the comments. */
  private skip(): void {
    for (;;) {
      const gap = this.match(GAP);
      if (gap) {
        this.at += gap[0].length;
        continue;
      }
      const start = this.at;
      if (this.has('/*')) {
        const end = this.text.indexOf('*/', start + 2);
        if (end < 0) return;
        this.at = end + 2;
      } else if (this.has('//') && !this.match(NOT_A_COMMENT)) {
        const end = this.text.indexOf('\n', start);
        this.at = end < 0 ? this.text.length : end;
      } else {
        return;
      }
      this.comments.set(start, { start, end: this.at });
    }
  }

  /** Goes over the spaces, only when `then` finds what it looks for after them. */
  private after<T>(then: () => T | null | false): T | null {
    const before = this.at;
    this.skip();
    const found = then();
    if (found === null || found === false) {
      this.at = before;
      return null;
    }
    return found;
  }

  private ahead(test: () => boolean): boolean {
    const before = this.at;
    this.skip();
    const found = test();
    this.at = before;
    return found;
  }

  // The errors.

  private fail(code: ErrorCode, start: number, end: number, repairs: readonly Repair[] = [], values: Record<string, string | number> = {}): void {
    if (this.stopped) return;
    if ((code === 'unexpected' || code === 'unfinished') && this.errors.some((error) => error.start <= start && start <= error.end)) return;
    this.errors.push({ code, start, end, values: { part: this.text.slice(start, end), ...values }, repairs });
  }

  private stop(start: number, number: number): void {
    this.fail('limit', start, this.text.length, [], { part: '', number });
    this.stopped = true;
    this.at = this.text.length;
  }

  private missing(): MissingNode {
    return { type: 'missing', start: this.at, end: this.at };
  }

  /** Reads without a promise: what it read, its errors, and nothing changed in the reader but the place. */
  private attempt<T>(run: () => T): { value: T; errors: FormulaError[] } {
    const { errors } = this;
    this.errors = [];
    const value = run();
    const found = this.errors;
    this.errors = errors;
    return { value, errors: found };
  }

  // What is inside parentheses, brackets and braces.

  /** Reads the sign that opens, what is inside, and the sign that closes. */
  private inside(sign: string, run: () => void): void {
    const open = { sign, at: this.at };
    this.at += sign.length;
    this.open.push(open);
    if (this.open.length > READING_LIMITS.levels) this.stop(open.at, READING_LIMITS.levels);
    else run();
    const close = CLOSES[sign];
    const end = this.at;
    this.skip();
    this.open.pop();
    if (this.take(close)) return;
    this.at = end;
    this.fail('unclosed', open.at, open.at + sign.length, [repair(change(end, end, close))]);
  }

  /** Reads what is between commas, up to the sign that closes. */
  private items(close: string, item: () => void, trailing = false): void {
    for (;;) {
      this.skip();
      item();
      const end = this.at;
      this.skip();
      if (this.text[this.at] !== ',' && !this.closed(close)) this.stuck();
      if (this.text[this.at] !== ',') {
        if (this.closed(close)) this.at = end;
        return;
      }
      this.at++;
      if (trailing && this.ahead(() => this.has(close))) return;
    }
  }

  /** Whether the list ends here, with its own sign or because it was not closed. */
  private closed(close: string): boolean {
    const c = this.text[this.at];
    return c === undefined || c === close || c === ';' || this.open.some(({ sign }) => CLOSES[sign] === c);
  }

  /** Something that no other error explains. Goes on to the next comma, semicolon or closing sign. */
  private stuck(): void {
    const start = this.at;
    const length = this.match(RUN)?.[0].length ?? (this.has('..') ? 2 : this.match(COMPARATOR)?.[0].length ?? 1);
    this.fail(KNOWN_CHARACTER.test(this.text[start]) ? 'unexpected' : 'strangeCharacter', start, start + length);
    this.at = start + length;
    for (let level = 0; this.at < this.text.length; this.at++) {
      const c = this.text[this.at];
      if (level === 0 && (c === ',' || c === ';' || this.open.some(({ sign }) => CLOSES[sign] === c))) return;
      if (c in CLOSES) level++;
      else if (level > 0 && Object.values(CLOSES).includes(c)) level--;
    }
  }

  /** The place after the sign that closes the one here, or -1. */
  private matching(at: number): number {
    let level = 0;
    for (let i = at; i < this.text.length; i++) {
      const c = this.text[i];
      if (c === '"') {
        const end = this.text.indexOf('"', i + 1);
        if (end < 0) return -1;
        i = end;
      } else if (c === '(' || c === '[' || c === '{') {
        level++;
      } else if ((c === ')' || c === ']' || c === '}') && --level === 0) {
        return i + 1;
      }
    }
    return -1;
  }

  // Statements.

  /** The statements, up to the end or to the sign that closes the block. */
  private program(close: '' | '}'): Program {
    const declarations: Declaration[] = [];
    const results: Node[] = [];
    let ended = true;
    let last = this.at;
    const outside = this.statement;
    for (;;) {
      this.skip();
      const c = this.text[this.at];
      if (c === undefined || (close !== '' && this.closed(';') && c !== ';')) break;
      if (c === ';') {
        this.fail('unexpected', this.at, this.at + 1, [repair(change(this.at, this.at + 1, ''))]);
        this.at++;
        continue;
      }
      if (!ended) this.missingSemicolon(last);
      this.statement = this.at;
      this.foreignStart();
      if (this.declares()) declarations.push(this.declaration());
      else results.push(this.sentence());
      last = this.at;
      this.skip();
      ended = this.take(';');
      if (ended || this.statementEnds()) continue;
      if (this.text[this.at] === ',') {
        // Only before a declaration: any other list was read already.
        this.fail('missingSemicolon', this.at, this.at + 1, [repair(change(this.at, this.at + 1, ';'))], { part: this.match(WORD, this.at + 1)?.[0] ?? ',' });
        this.at++;
        ended = true;
      } else {
        this.stuck();
        if (this.text[this.at] === ',') this.at++;
        ended = true;
      }
    }
    this.statement = outside;
    this.at = Math.max(last, Math.min(this.at, this.text.length));
    const final = declarations[declarations.length - 1];
    const all = [...results];
    // The result has to be the last statement.
    const result = final && all.length > 0 && all[all.length - 1].start < final.start ? undefined : results.pop();
    if (results.length > 0) {
      const list = `(${all.map((node) => this.slice(node)).join(', ')})`;
      const repairs = declarations.length === 0 ? [repair(change(all[0].start, all[all.length - 1].end, list))] : [];
      const right = !all.some((node) => this.hasError(node));
      for (const thrown of results) {
        // When it has another error, that one is what has to change.
        if (!this.hasError(thrown)) this.fail('rollThrownAway', thrown.start, thrown.end, right ? repairs : []);
      }
    }
    if (result) return { declarations, result };
    const hole: MissingNode = { type: 'missing', start: last, end: last };
    if (final) {
      const again = final.parameters?.some(({ standard }) => standard === null) ? [] : [repair(change(last, last, `; ${final.name}`))];
      if (!this.hasError(final)) this.fail('noResult', final.start, final.end, again);
    } else {
      this.fail('unfinished', this.at, this.at);
    }
    return { declarations, result: hole };
  }

  private hasError({ start, end }: Place): boolean {
    const after = end + (this.match(/\s*/y, end)?.[0].length ?? 0);
    return this.errors.some((error) => error.start >= start && error.start <= after);
  }

  /** Whether what comes after a statement can only be a new one, or the end. */
  private statementEnds(): boolean {
    const c = this.text[this.at];
    if (c === undefined || this.open.some(({ sign }) => CLOSES[sign] === c)) return true;
    return this.declares() || this.valueStarts();
  }

  private missingSemicolon(end: number): void {
    if (this.errors.some((error) => error.start === this.at)) return;
    const next = this.match(RUN)?.[0] ?? this.text[this.at];
    this.fail('missingSemicolon', this.at, this.at + next.length, [repair(change(end, end, ';'))]);
  }

  /** `let x = `, `return x`, `int x = `. */
  private foreignStart(): void {
    const word = this.match(/[\p{L}_][\p{L}\p{M}\p{N}_]*[ \t]+(?=[\p{L}_])/uy);
    if (!word) return;
    const end = this.at + word[0].length;
    if (/^return/i.test(word[0]) ? this.declares() : !this.declares(end)) return;
    this.fail('foreignWord', this.at, this.at + word[0].trimEnd().length, [repair(change(this.at, end, ''))]);
    this.at = end;
    this.statement = end;
  }

  /** An expression as a statement, or a list with no parentheses. */
  private sentence(): Node {
    const first = this.expression();
    if (this.open.length > 0 && this.open[this.open.length - 1].sign !== '{') return first;
    const listed: GroupItem[] = [{ start: first.start, end: first.end, title: null, value: first }];
    const comma = this.at + (this.match(GAP)?.[0].length ?? 0);
    // `x = 1d6, x + 1` has a wrong sign, and not a list.
    const names = this.text.slice(comma).match(new RegExp(WORD.source, 'gu')) ?? [];
    if (this.declaring !== '' && names.some((name) => nameKey(name) === this.declaring)) return first;
    while (this.after(() => this.text[this.at] === ',' && !this.declares(this.at + 1 + (this.match(GAP, this.at + 1)?.[0].length ?? 0)) && ++this.at)) {
      this.skip();
      const from = this.at;
      const title = this.title();
      if (title !== null) this.skip();
      const value = this.expression();
      listed.push({ start: from, end: this.at, title, value });
    }
    if (listed.length === 1) return first;
    const titled = this.titled && listed.some(({ title }) => title !== null);
    const start = titled ? this.beginning : first.start;
    const end = this.at;
    // `2d6r1,2`: the comma goes on with the list of the alias.
    const digits = /[0-9]+$/.exec(this.text.slice(start, comma));
    const glued = first.type === 'call' && first.form === 'alias' && digits && this.match(/,[ \t]*[0-9]+(?:,[ \t]*[0-9]+)*/y, comma);
    const repairs = glued && comma + glued[0].length === end
      ? [repair(change(comma - digits[0].length, end, `(${[digits[0], ...glued[0].split(',').slice(1)].map((n) => n.trim()).join(', ')})`))]
      : this.text[this.statement - 1] === '{' && this.text[end] === '}'
        ? [repair(change(this.statement - 1, this.statement, '['), change(end, end + 1, ']'))]
        : [repair(change(start, start, '('), change(end, end, ')'))];
    this.fail('looseComma', comma, comma + 1, repairs);
    return { type: 'group', start: first.start, end, items: listed };
  }

  private declares(at = this.at): boolean {
    return this.signOfDeclaration(at) !== null;
  }

  /** The place of the `=` of a declaration that starts here, or null. */
  private signOfDeclaration(at: number): number | null {
    const word = this.match(WORD, at);
    if (!word) return null;
    let end = at + word[0].length;
    if (this.text[end] === '(') end = this.matching(end);
    if (end < 0) return null;
    const before = this.at;
    this.at = end;
    this.skip();
    const found = this.match(DECLARES) || (this.has('=>') && this.text[before + word[0].length] === '(') ? this.at : null;
    this.at = before;
    return found;
  }

  private declaration(): Declaration {
    const start = this.at;
    const equals = this.signOfDeclaration(start)!;
    const name = this.newName();
    const at = { start, end: this.at };
    const parameters = this.text[this.at] === '(' ? this.parameters() : null;
    this.at = equals;
    const sign = this.match(DECLARES)?.[0] ?? '=>';
    if (sign === '=>') {
      this.fail('foreignSign', this.at, this.at + 2, [repair(change(this.at, this.at + 2, '='))]);
    } else if (sign !== '=') {
      const plain = sign === ':=' ? [repair(change(this.at, this.at + 2, '='))] : [];
      this.fail('changedVariable', start, this.at + 2, plain, { part: sign });
    }
    this.at += sign.length;
    this.skip();
    this.declared.set(nameKey(name), parameters ? 'function' : 'value');
    const outside = { statement: this.statement, declaring: this.declaring };
    this.statement = this.at;
    this.declaring = nameKey(name);
    const value = this.sentence();
    Object.assign(this, outside);
    return { start, end: this.at, name, at, parameters, value };
  }

  /** A name that is declared here. */
  private newName(): string {
    const word = this.match(WORD);
    if (!word) {
      this.fail('unfinished', this.at, this.at);
      return '';
    }
    const start = this.at;
    this.at += word[0].length;
    const key = nameKey(word[0]);
    if (RESERVED.has(key) || PLACE_WORDS.has(key) || /^d[0-9]/.test(key) || key === 'df') this.fail('reservedName', start, this.at);
    return word[0];
  }

  private parameters(): Parameter[] {
    const list: Parameter[] = [];
    this.inside('(', () => {
      if (this.ahead(() => this.has(')'))) return;
      this.items(')', () => {
        const start = this.at;
        if (this.text[start] === '[') {
          let name = '';
          this.inside('[', () => {
            this.skip();
            name = this.newName();
          });
          if (list.some(({ kind }) => kind !== 'set')) this.fail('setAfterValue', start, this.at);
          list.push({ start, end: this.at, name, kind: 'set', standard: null });
          return;
        }
        const name = this.newName();
        if (this.text[this.at] === '(') {
          this.inside('(', () => undefined);
          list.push({ start, end: this.at, name, kind: 'rolled', standard: null });
          return;
        }
        const standard = this.after(() => (this.take(':') || this.equalsForColon()) && (this.skip(), this.expression()));
        list.push({ start, end: this.at, name, kind: 'value', standard });
      });
    });
    return list;
  }

  /** `n = 1` in a parameter or an argument, where it is `n: 1`. */
  private equalsForColon(): boolean {
    if (!this.match(/=(?![=<>])/y)) return false;
    const space = /[ \t]*$/.exec(this.text.slice(0, this.at))![0].length;
    this.fail('singleEquals', this.at, this.at + 1, [repair(change(this.at - space, this.at + 1, ':'))]);
    this.at++;
    return true;
  }

  // Titles.

  /** `Attack:`, or null and nothing read. */
  private title(): string | null {
    const start = this.at;
    const single = this.text[start] === "'";
    const { value, errors } = this.attempt(() => {
      const word = this.match(WORD);
      if (word) this.at += word[0].length;
      return word ? word[0] : this.quoted()?.value ?? null;
    });
    if (value !== null && this.after(() => this.text[this.at] === ':' && this.text[this.at + 1] !== '=' && ++this.at)) {
      if (!single || errors.length > 0) this.errors.push(...errors);
      return value;
    }
    this.at = start;
    return this.looseTitle();
  }

  /** `(attack = 1d20)`, where it is `attack: 1d20`. */
  private titleWithEquals(): string | null {
    const word = this.match(WORD)?.[0];
    const start = this.at;
    this.at += word?.length ?? 0;
    if (word && this.after(() => this.equalsForColon())) return word;
    this.at = start;
    return null;
  }

  /** `Attack 1d20`. */
  private looseTitle(): string | null {
    const start = this.at;
    const found = this.match(TITLE_WORDS);
    if (!found) return null;
    const words = found[1].split(/[ \t]+/).map(nameKey);
    if (words.some((word) => RESERVED.has(word) || PLACE_WORDS.has(word) || BY_NAME.has(word) || this.declared.has(word) || word === 'x')) return null;
    const dice = /^d/i.test(this.text.slice(start + found[0].length));
    if (dice && words.length === 1) return null;
    this.at += found[1].length;
    this.fail('titleWithoutColon', start, this.at, [this.asTitle(start, this.at)]);
    return found[1];
  }

  private asTitle(start: number, end: number): Repair {
    const words = this.text.slice(start, end);
    return repair(change(start, end, /^[\p{L}\p{M}\p{N}_]+$/u.test(words) ? `${words}:` : `"${words}":`));
  }

  // Expressions, from the last to be done to the first.

  private expression(): Node {
    const test = this.fallback();
    if (!this.after(() => this.has('?') && !this.has('??') && this.take('?'))) return test;
    this.skip();
    const yes = this.expression();
    let no: Node;
    if (this.after(() => this.take(':'))) {
      this.skip();
      no = this.expression();
    } else {
      this.fail('missingBranch', yes.end, yes.end, [repair(change(this.at, this.at, ' : 0'))]);
      no = this.missing();
    }
    return { type: 'conditional', start: test.start, end: this.at, test, yes, no };
  }

  private binary(operator: BinaryOperator, left: Node, right: Node): Node {
    return { type: 'binary', start: left.start, end: Math.max(right.end, left.end), operator, left, right };
  }

  private fallback(): Node {
    let left = this.choice();
    while (this.after(() => this.take('??'))) {
      this.skip();
      left = this.binary('??', left, this.choice());
    }
    return left;
  }

  private choice(): Node {
    let value = this.repeat();
    while (this.after(() => this.takeWord('switch'))) {
      const start = this.at;
      this.skip();
      if (this.text[this.at] === '{') {
        value = { type: 'switch', start: value.start, cases: this.cases(), value, end: this.at };
      } else {
        this.at = start;
        this.fail('unfinished', start, start);
      }
    }
    return value;
  }

  private repeat(): Node {
    if (this.has('not') && this.wordEnds(this.at + 3)) return this.or();
    if (this.text[this.at] === '!' && this.text[this.at + 1] !== '=') return this.or();
    const times = this.sum();
    if (!this.after(() => this.take('#'))) return this.or(times);
    this.skip();
    const body = this.repeat();
    return { type: 'repeat', start: times.start, end: this.at, times, body };
  }

  /** `||` and `&&`, that are `or` and `and` here. */
  private foreignPair(sign: string, word: string): boolean {
    if (!this.has(sign)) return false;
    this.fail('foreignSign', this.at, this.at + 2, [repair(change(this.at, this.at + 2, word))]);
    this.at += 2;
    return true;
  }

  private or(first?: Node): Node {
    let left = this.and(first);
    while (this.after(() => this.takeWord('or') || this.foreignPair('||', 'or'))) {
      this.skip();
      left = this.binary('or', left, this.and());
    }
    return left;
  }

  private and(first?: Node): Node {
    let left = this.not(first);
    while (this.after(() => this.takeWord('and') || this.foreignPair('&&', 'and'))) {
      this.skip();
      left = this.binary('and', left, this.not());
    }
    return left;
  }

  private not(first?: Node): Node {
    if (first) return this.comparison(first);
    const start = this.at;
    if (!this.takeWord('not')) {
      if (this.text[start] !== '!' || this.text[start + 1] === '=') return this.comparison(this.sum());
      this.fail('foreignSign', start, start + 1, [repair(change(start, start + 1, 'not '))]);
      this.at++;
    }
    this.skip();
    const value = this.not();
    return { type: 'not', start, end: this.at, value };
  }

  /** The grammar: a comparator, plain or not. */
  private comparator(): Comparator | null {
    const sign = this.match(COMPARATOR)?.[0];
    if (!sign) return null;
    this.at += sign.length;
    return PLAIN_SIGN[sign] ?? (sign as Comparator);
  }

  /** A comparator in an expression, where the ones of programming languages come too. */
  private comparing(): Comparator | null {
    const foreign = this.match(FOREIGN_COMPARATOR)?.[0];
    if (!foreign) return this.comparator();
    const sign = FOREIGN_SIGN[foreign];
    this.fail(foreign === '=' ? 'singleEquals' : 'foreignSign', this.at, this.at + foreign.length, [repair(change(this.at, this.at + foreign.length, sign))]);
    this.at += foreign.length;
    return sign;
  }

  private comparison(first: Node): Node {
    let left = this.range(first);
    let middle: Node | null = null;
    for (;;) {
      const end = this.at;
      this.skip();
      const start = this.at;
      const operator = this.comparing();
      const word = operator ? null : this.takeWord('in') ? 'in' : this.takeWord('vs') ? 'vs' : null;
      if (!operator && !word) {
        this.at = end;
        return left;
      }
      const twice = middle !== null;
      if (twice) {
        const simple = middle!.type === 'number' || middle!.type === 'name';
        const { type, start: from } = left;
        const between = type === 'binary' && left.operator === '<=' && operator === '<=' && left.left.type === 'number' ? this.match(/[ \t]*([0-9]+)/y) : null;
        const again = simple && operator ? [repair(change(middle!.end, start, ` and ${this.slice(middle!)} `))]
          : between && type === 'binary' ? [repair(change(from, this.at + between[0].length, `${this.slice(middle!)} in ${this.slice(left.left)}..${between[1]}`))] : [];
        this.fail('twoComparisons', start, this.at, again);
      }
      this.skip();
      if (operator) {
        const right: Node = this.failures(left, end) ?? this.range(this.sum());
        const next: Node = right.type === 'call' && right.of === left ? right : this.binary(operator, twice ? middle! : left, right);
        left = twice ? this.binary('and', left, next) : next;
        middle = right;
      } else if (word === 'in') {
        const list = this.span() ?? this.range(this.sum());
        left = { type: 'in', start: left.start, end: list.end, value: left, list };
        middle = list;
      } else {
        left = this.check(left);
        middle = left;
      }
    }
  }

  /** `6d10>8f1`: a count with no `c`. */
  private failures(left: Node, end: number): Node | null {
    const found = this.match(/([0-9]+)f(?=[0-9(<>=!≥≤≠])/iy);
    if (!found || (left.type !== 'dice' && left.type !== 'set' && left.type !== 'call')) return null;
    const start = this.at;
    this.at = end;
    const operator = this.after(() => this.comparator())!;
    this.at = start + found[1].length;
    const value = this.numberAt(start, this.at);
    this.fail('failWithoutCount', this.at, this.at + 1, [repair(change(end, start, `c${operator === '==' ? '' : operator}`))]);
    const on: ConditionsNode = this.conditions(start, [{ type: 'compare', start, end: this.at, operator, value }]);
    this.at++;
    const fail = this.target();
    const args = [this.argumentOf('on', on), ...(fail ? [this.argumentOf('fail', fail)] : [])];
    return { type: 'call', start: left.start, end: this.at, form: 'alias', name: 'count', at: { start: end, end: start }, program: false, of: left, args, cases: null };
  }

  private check(total: Node): Node {
    const wrong = this.match(/==|!=|≠/y);
    if (wrong) {
      this.fail('unexpected', this.at, this.at + wrong[0].length);
      this.at += wrong[0].length;
      this.skip();
    }
    const operator = (this.comparator() ?? '>=') as '>' | '>=' | '<' | '<=';
    this.skip();
    const target = this.range(this.sum());
    const step = this.after(() => this.takeWord('step') && (this.skip(), this.range(this.sum())));
    return { type: 'check', start: total.start, end: this.at, total, operator, target, step };
  }

  /** `7-9`, where books mean a range. */
  private span(): Node | null {
    const start = this.at;
    const from = this.match(LOOSE);
    if (!from) return null;
    this.at += from[0].length;
    const left = this.numberAt(start, this.at);
    this.skip();
    if (this.takeMinus()) {
      this.skip();
      const to = this.match(LOOSE);
      if (to && this.wordEnds(this.at + to[0].length)) {
        const right = this.numberAt(this.at, this.at + to[0].length);
        this.at = right.end;
        this.fail('rangeWithMinus', start, this.at, [repair(change(left.end, right.start, '..'))]);
        return this.binary('..', left, right);
      }
    }
    this.at = start;
    return null;
  }

  private range(left: Node): Node {
    if (!this.after(() => this.take('..'))) return left;
    this.skip();
    return this.binary('..', left, this.sum());
  }

  private sum(): Node {
    let left = this.product();
    for (;;) {
      const operator = this.after(() => (this.plusAfterNumber(left) ? null : this.take('+') ? '+' : this.takeMinus() ? '-' : null));
      if (!operator) return left;
      this.skip();
      left = this.binary(operator, left, this.product());
    }
  }

  /** `6d10c8+`, which is `6d10c>=8`. */
  private plusAfterNumber(left: Node): boolean {
    if (this.text[this.at] !== '+' || left.type !== 'call' || left.form !== 'alias') return false;
    const number = /([0-9]+)\+$/.exec(this.text.slice(left.start, this.at + 1));
    const plus = this.at;
    this.at++;
    this.skip();
    const ends = this.at === this.text.length || /[,;)\]}]/.test(this.text[this.at]);
    this.at = plus;
    const last = left.args[left.args.length - 1]?.value;
    if (!number || !ends || last?.type !== 'conditions') return false;
    const start = plus - number[1].length;
    this.fail('plusAfterNumber', start, plus + 1, [repair(change(start, start, '>='), change(plus, plus + 1, ''))], { number: number[1] });
    this.at = plus + 1;
    return false;
  }

  private product(): Node {
    let left = this.unary();
    for (;;) {
      const end = this.at;
      this.skip();
      const start = this.at;
      let operator: '*' | '/' | '%' | null = null;
      if (this.has('//') || this.has('/*')) {
        left = this.division(left);
        continue;
      }
      if (this.take('*') || this.take('×')) operator = '*';
      else if (this.take('/') || this.take('÷')) operator = '/';
      else if (this.take('%')) operator = '%';
      if (operator) {
        this.skip();
        left = this.binary(operator, left, this.unary());
        continue;
      }
      const more = this.beside(left, end);
      if (!more) {
        if (this.at === start) this.at = end;
        return left;
      }
      left = more;
    }
  }

  /** `7 // 2`, that the grammar does not take as a comment, and `/*` that does not end. */
  private division(left: Node): Node {
    const start = this.at;
    if (this.has('/*')) {
      this.fail('unclosed', start, start + 2, [repair(change(this.text.length, this.text.length, ' */'))]);
      this.at = this.text.length;
      return left;
    }
    this.at += 2;
    this.skip();
    const right = this.unary();
    const line = this.text.indexOf('\n', start);
    const end = line < 0 ? this.text.length : line;
    this.fail('commentLikeDivision', start, right.end, [
      repair(change(left.start, left.start, 'floor('), change(start, start + 2, '/'), change(right.end, right.end, ')')),
      repair(change(start, start + 2, '/*'), change(end, end, ' */')),
    ]);
    return this.binary('/', left, right);
  }

  private unary(): Node {
    const start = this.at;
    const operator = this.take('+') ? '+' : this.takeMinus() ? '-' : null;
    if (operator) {
      this.skip();
      const value = this.unary();
      return { type: 'sign', start, end: this.at, operator, value };
    }
    const base = this.value();
    const power = this.after(() => {
      if (this.take('^')) return true;
      if (!this.has('**')) return false;
      this.fail('foreignSign', this.at, this.at + 2, [repair(change(this.at, this.at + 2, '^'))]);
      this.at += 2;
      return true;
    });
    if (!power) return base;
    this.skip();
    return this.binary('^', base, this.unary());
  }

  // Two values with nothing between them.

  private valueStarts(): boolean {
    const word = this.match(WORD)?.[0];
    if (word) return !CONTINUES.has(nameKey(word));
    return this.match(/[0-9("“„«'@]|\[\[|\$["“]|\.[0-9]/y) !== null;
  }

  /** What follows a value, when it is not a sign of the grammar. The value with it, or null when it is of someone else. */
  private beside(left: Node, end: number): Node | null {
    const start = this.at;
    const c = this.text[start];
    if (c === undefined) return null;
    if (c === ')' || c === ']' || c === '}') {
      if (this.open.some(({ sign }) => CLOSES[sign] === c)) return null;
      const without = repair(change(start, start + 1, ''));
      this.fail('unopened', start, start + 1, c === ')' ? [repair(change(this.statement, this.statement, '(')), without] : [without]);
      this.at++;
      return left;
    }
    if (!KNOWN_CHARACTER.test(c) && !this.has('$"') && !this.has('$“') && !this.has('&&') && !this.has('||')) {
      this.fail('strangeCharacter', start, start + 1);
      this.at++;
      this.skip();
      return this.valueStarts() ? this.binary('*', left, this.unary()) : left;
    }
    if (!this.valueStarts()) return null;
    const statement = this.open.length === 0 || this.open[this.open.length - 1].sign === '{';
    const first = this.match(WORD)?.[0];
    const again = first !== undefined && this.declaring !== '' && nameKey(first) === this.declaring;
    if (statement && (again || this.declares() || (start > end && this.text.slice(end, start).includes('\n')))) return null;

    const times = this.match(TIMES_WORD);
    if (times && !this.declared.has('x')) {
      this.at += times[0].length;
      this.skip();
      const by = (sign: string): Repair => repair(change(end, this.at, ` ${sign} `));
      this.fail('timesSign', start, start + times[0].length, left.type === 'number' ? [by('#'), by('*')] : [by('*')]);
      return this.binary('*', left, this.unary());
    }
    const operator = this.match(OPERATOR_WORD);
    if (operator && !this.declared.has(nameKey(operator[1]))) {
      const word = operator[1].toLowerCase() as keyof typeof OPERATOR_WORDS;
      this.at += word.length;
      this.skip();
      const right = this.unary();
      const sign = change(start, start + word.length, OPERATOR_WORDS[word]);
      this.fail('foreignWord', start, start + word.length, [word === 'div' ? repair(change(left.start, left.start, 'floor('), sign, change(right.end, right.end, ')')) : repair(sign)]);
      return this.binary(OPERATOR_WORDS[word], left, right);
    }
    const glued = first && /^(and|or|in|vs|step)[0-9]/i.exec(first);
    if (glued) {
      this.fail('unexpected', start, start + first.length, [repair(change(start + glued[1].length, start + glued[1].length, ' '))]);
      return null;
    }
    return this.functionAfter(left, end) ?? this.looseWords(left, end) ?? this.noOperator(left, end);
  }

  /** `1d20 adv`, `4d6 drop lowest`. */
  private functionAfter(left: Node, end: number): Node | null {
    const start = this.at;
    const choose = this.match(CHOOSE_WORDS);
    if (choose) {
      const [all, what = 'keep', written, number, alone] = choose as unknown as [string, ...(string | undefined)[]];
      const amount = number ?? alone;
      const side = written ?? (/^k/i.test(what) ? 'highest' : 'lowest');
      const alias = what[0].toLowerCase() + side[0].toLowerCase();
      this.at += all.length;
      this.fail('functionAfterDice', start, this.at, isRolled(left) ? [repair(change(end, this.at, alias + (amount ?? '')))] : []);
      const args = amount ? [this.argumentOf('amount', this.numberAt(this.at - amount.length, this.at))] : [];
      return this.aliasCall(left, AMOUNT_ALIASES.find(([name]) => name === alias)![1], start, start + what.length, args);
    }
    const advantage = this.match(ADVANTAGE);
    const word = advantage ?? this.match(WORD);
    if (!word) return null;
    const after = start + word[0].length;
    const info = BY_NAME.get(nameKey(advantage ? advantage[1] : word[0]));
    if (!info || this.text[after] === '(' || word[0].length === 1) return null;
    this.at = after;
    const around = repair(change(left.start, left.start, `${info.name}(`), change(end, after, ')'));
    this.fail('functionAfterDice', start, after, takesOne(info) && isRolled(left) ? [around] : []);
    return {
      type: 'call', start: left.start, end: after, form: 'call', name: info.name, at: { start, end: after }, program: false, of: null,
      args: [{ start: left.start, end: left.end, name: null, value: left }], cases: null,
    };
  }

  /** `1d20 stealth`: words up to the end. */
  private looseWords(left: Node, end: number): Node | null {
    const start = this.at;
    const word = this.match(WORD)?.[0];
    if (word && FOREIGN_WORDS.has(nameKey(word))) {
      this.fail('foreignWord', start, start + word.length);
      this.at += word.length;
      return left;
    }
    const label = this.match(/\(([\p{L}\p{M} ]+)\)/uy);
    if (label && !this.declared.has(nameKey(label[1]))) {
      this.at += label[0].length;
      this.fail('looseText', start, this.at, [repair(change(end, this.at, `[${label[1]}]`))], { part: label[1] });
      return { type: 'label', start: left.start, end: this.at, of: left, label: label[1] };
    }
    const words = this.match(LAST_WORDS) ?? this.match(/["“„«][^"“”„«»]*["”“»]\s*$/uy);
    if (!words || start === end || this.open.length > 0) return null;
    const repairs = [repair(change(start, start, '// '))];
    if (left.type === 'number' && word?.length === words[0].trim().length) repairs.push(repair(change(end, start, ' * ')));
    if (isRolled(left) && word) repairs.push(repair(change(end, start + words[0].trimEnd().length, `[${words[0].trimEnd()}]`)));
    this.at = this.text.length;
    this.fail('looseText', start, start + words[0].trimEnd().length, repairs);
    return left;
  }

  private noOperator(left: Node, end: number): Node {
    const start = this.at;
    const digit = /[0-9]/.test(this.text[start]);
    const text = /["“„«']/.test(this.text[start]);
    const signs = text ? [] : left.type === 'number' && !digit ? ['*', '#'] : digit && left.type !== 'number' ? ['+', '*'] : ['*'];
    const length = this.match(RUN)?.[0].length ?? 1;
    this.fail(text ? 'unexpected' : 'missingOperator', start, start + length, signs.map((sign) => repair(change(end, start, ` ${sign} `))));
    return this.binary('*', left, this.unary());
  }

  // Values.

  private value(): Node {
    let value = this.head();
    const glued = this.match(RUN)?.[0];
    if (glued && CONTINUES.has(nameKey(glued)) && this.at > value.start) {
      this.fail('unexpected', this.at, this.at + glued.length, [repair(change(this.at, this.at, ' '))]);
    }
    for (;;) {
      const before = this.at;
      this.skip();
      if (this.text[this.at] === '[' && this.text[this.at + 1] !== '[') {
        value = this.label(value, before);
      } else if (this.text[this.at] === '.' && this.text[this.at + 1] !== '.') {
        value = this.member(value);
      } else {
        this.at = before;
        return value;
      }
    }
  }

  private label(of: Node, before: number): Node {
    const start = this.at;
    const closed = this.match(/\[([^[\]\n]*)\]/y);
    this.at++;
    this.skip();
    const number = this.match(LIKE_NUMBER) !== null;
    this.at = start;
    if (!closed || closed[1].trim() === '') {
      if (!closed && !/^\[[^\]\n]*\]/.test(this.text.slice(start))) this.fail('unclosed', start, start + 1, [repair(change(this.text.length, this.text.length, ']'))]);
      else this.fail('unexpected', start, start + 1);
      const end = this.matching(start);
      this.at = end < 0 ? this.text.length : end;
      return of;
    }
    const label = closed[1].trim();
    this.at += closed[0].length;
    if (number) {
      const { end } = this;
      if (/^[-+]?[0-9]+$/.test(label)) {
        this.fail('labelLikeIndex', start, end, [repair(change(before, end, `.at(${label})`))], { part: label });
      } else {
        this.fail('labelLikeRoll', start, end, [
          repair(change(before, end, ` + ${label}`)),
          repair(change(of.start, of.start, '['), change(before, end, `, ${label}]`)),
        ], { part: label });
      }
    }
    const labelled: Node = { type: 'label', start: of.start, end: this.at, of, label };
    const from = this.at;
    const moved = this.match(ALIASES) ? this.suffixes(of) : of;
    if (moved === of) {
      this.at = from;
      return labelled;
    }
    const alias = this.text.slice(from, this.at);
    this.fail('aliasAfterLabel', from, this.at, [repair(change(before, before, alias), change(from, this.at, ''))]);
    return { ...labelled, end: this.at };
  }

  /** The place where the reading is, for a node that ends here. */
  private get end(): number {
    return this.at;
  }

  private member(of: Node): Node {
    const start = this.at;
    this.at++;
    const from = this.at;
    if (this.takeWord('score')) {
      const at = { start: from, end: this.at };
      const cases = this.after(() => this.text[this.at] === '{' && this.cases());
      if (cases) return { type: 'call', start: of.start, end: this.at, form: 'method', name: 'score', at, program: false, of, args: [], cases };
      this.at = from;
    }
    const word = this.match(WORD);
    if (word) this.at += word[0].length;
    const name = word ? word[0] : this.quoted()?.value;
    if (name === undefined) {
      const digits = this.match(DIGITS);
      if (digits) {
        this.at += digits[0].length;
        this.fail('unexpected', start, this.at, [repair(change(start, this.at, `.at(${digits[0]})`))]);
      } else {
        this.fail('unfinished', from, from);
      }
      return { type: 'member', start: of.start, end: this.at, of, name: '', at: { start: from, end: this.at } };
    }
    const at = { start: from, end: this.at };
    if (this.spaceBeforeCall(name) || this.text[this.at] === '(') {
      const args = this.args();
      return this.rolled({ type: 'call', start: of.start, end: this.at, form: 'method', name, at, program: false, of, args, cases: null });
    }
    return this.afterName({ type: 'member', start: of.start, end: this.at, of, name, at });
  }

  /** `floor (7 / 2)`: goes over the space. */
  private spaceBeforeCall(name: string): boolean {
    const gap = this.match(/[ \t]+(?=\()/y);
    if (!gap) return false;
    const end = this.at + gap[0].length;
    this.fail('spaceBeforeCall', this.at, end, [repair(change(this.at, end, ''))], { part: name });
    this.at = end;
    return true;
  }

  /** `x!`, where an alias cannot go. */
  private afterName(name: Node): Node {
    if (this.text[this.at] !== '!' || this.text[this.at + 1] === '=') return name;
    const start = this.at;
    const { value: call } = this.attempt(() => this.suffixes(name));
    if (this.at === start) this.at++;
    const repairs = [repair(change(name.start, name.start, '('), change(name.end, name.end, ')'))];
    if (call.type === 'call' && call.of === name && call.args.length === 0) repairs.push(repair(change(start, this.at, `.${call.name}`)));
    this.fail('aliasOnName', start, this.at, repairs);
    return call;
  }

  private numberAt(start: number, end: number): NumberNode {
    return { type: 'number', start, end, value: Number(this.text.slice(start, end).replace(/^[−–]/, '-')) };
  }

  private head(): Node {
    const start = this.at;
    const c = this.text[start];
    if (c === undefined) return this.nothing();
    if (c >= '0' && c <= '9') return this.numberOrDice();
    const word = this.match(WORD)?.[0];
    if (word) return this.wordValue(word);
    switch (c) {
      case '(': return this.groupOrDice();
      case '[': return this.bracket();
      case '{': return this.block();
      case '@': return this.programName();
      case '"': case '“': case '„': case '«': case "'": return this.quoted()!;
      case '$': if (this.has('$"') || this.has('$“')) return this.template(); break;
      case '.':
        if (this.match(/\.[0-9]+/y)) {
          this.at += this.match(/\.[0-9]+/y)![0].length;
          this.fail('missingZero', start, this.at, [repair(change(start, start, '0'))]);
          return { type: 'number', start, end: this.at, value: Number(this.text.slice(start, this.at)) };
        }
        break;
      case '/':
        if (this.has('/*')) {
          this.fail('unclosed', start, start + 2, [repair(change(this.text.length, this.text.length, ' */'))]);
          this.at = this.text.length;
          return this.missing();
        }
        if (this.has('//')) {
          const line = this.text.indexOf('\n', start);
          this.at = line < 0 ? this.text.length : line;
          this.fail('commentLikeDivision', start, this.at, [repair(change(start, start + 2, '/*'), change(this.at, this.at, ' */'))]);
          this.skip();
          return this.head();
        }
        break;
      case ')': case ']': case '}':
        if (this.open.some(({ sign }) => CLOSES[sign] === c)) break;
        this.fail('unopened', start, start + 1, [repair(change(start, start + 1, ''))]);
        this.at++;
        this.skip();
        return this.head();
      default:
    }
    if (KNOWN_CHARACTER.test(c) || this.has('&&') || this.has('||')) return this.nothing();
    const repairs = this.match(/.[\p{L}_]/uy) ? [repair(change(start, start + 1, ''))] : [];
    this.fail('strangeCharacter', start, start + 1, repairs);
    this.at++;
    this.skip();
    return this.head();
  }

  private nothing(): MissingNode {
    this.fail('unfinished', this.at, this.at);
    return this.missing();
  }

  /** Whether faces come after a `d`. */
  private facesAhead(at: number): boolean {
    return this.match(/[%f0-9([]/iy, at) !== null;
  }

  private numberOrDice(): Node {
    const start = this.at;
    const digits = this.match(DIGITS)![0];
    const after = start + digits.length;
    if (this.has('d', after)) {
      const amount = this.numberAt(start, after);
      const gap = this.match(/d([ \t]+)(?=[0-9%([]|f(?![\p{L}\p{N}_]))/iuy, after);
      if (gap || this.facesAhead(after + 1)) {
        this.at = after + (gap ? gap[0].length : 1);
        if (gap) this.fail('spaceInDice', after + 1, this.at, [repair(change(after + 1, this.at, ''))], { part: `${digits}d${this.match(/[0-9%]+|f/iy)?.[0] ?? ''}` });
        return this.rolled(this.dice(amount, start));
      }
      const word = this.match(RUN, after)![0];
      const faces = word.slice(1);
      if (faces === '') {
        this.at = after + 1;
        this.fail('unfinished', this.at, this.at);
        return { type: 'dice', start, end: this.at, amount, faces: { type: 'faces', start: this.at, end: this.at, kind: 'expression', value: this.missing() } };
      }
      if (this.declared.has(nameKey(faces)) || (faces.length === 1 && !this.declared.has(nameKey(word)))) {
        this.at = after + 1;
        const name = this.nameAt(faces);
        this.fail('amountInParentheses', name.start, name.end, [repair(change(name.start, name.start, '('), change(name.end, name.end, ')'))]);
        return { type: 'dice', start, end: this.at, amount, faces: { type: 'faces', start: name.start, end: name.end, kind: 'expression', value: name } };
      }
    }
    const number = this.match(LOOSE)![0];
    this.at += number.length;
    const node = this.numberAt(start, this.at);
    const space = number === digits && this.match(/([ \t]+)d([ \t]+(?=[0-9%]))?(?=[0-9%([]|f(?![\p{L}\p{N}_]))/iuy);
    if (space) {
      const end = this.at + space[1].length;
      const second = space[2]?.length ?? 0;
      this.fail('spaceInDice', this.at, end, [repair(change(this.at, end, ''), change(end + 1, end + 1 + second, ''))], { part: `${digits}d${this.match(/[0-9%]+|f/iy, end + 1 + second)?.[0] ?? ''}` });
      this.at = end + 1 + second;
      return this.rolled(this.dice(node, start));
    }
    return this.gluedComma(node);
  }

  /** `7,5`: a decimal number, or a list. */
  private gluedComma(node: NumberNode): Node {
    const decimals = this.match(/,([0-9]+)/y);
    if (!decimals) return node;
    const comma = this.at;
    const end = comma + decimals[0].length;
    const point = repair(change(comma, comma + 1, '.'));
    const inList = this.open.length > 0;
    const whole = !this.slice(node).includes('.');
    // `1,000` is a thousand for some, and one for others.
    const thousand = whole && decimals[1].length === 3 && !inList ? [repair(change(comma, comma + 1, ''))] : [];
    this.fail('gluedComma', node.start, end, [...thousand, ...(whole ? [point] : []), ...(inList ? [repair(change(comma + 1, comma + 1, ' '))] : [])]);
    if (inList || !whole) return node;
    this.at = end;
    return { ...node, end, value: Number(`${this.slice(node)}.${decimals[1]}`) };
  }

  private nameAt(word: string, program = false, start = this.at): NameNode {
    this.at += word.length;
    return { type: 'name', start, end: this.at, name: word, program };
  }

  private wordValue(word: string): Node {
    const start = this.at;
    const key = nameKey(word);
    if (this.has('d')) {
      const dice = this.bareDice(word);
      if (dice) return dice;
    }
    if (RESERVED.has(key)) return this.reservedValue(word, key);
    const info = BY_NAME.get(key);
    const after = start + word.length;
    if (this.text[after] === '(') {
      this.at = after;
      const args = this.args();
      return this.rolled({ type: 'call', start, end: this.at, form: 'call', name: word, at: { start, end: after }, program: false, of: null, args, cases: null });
    }
    const declared = this.declared.get(key);
    if (this.match(/[ \t]+\(/y, after) && declared !== 'value') {
      this.at = after;
      this.spaceBeforeCall(word);
      const args = this.args();
      return this.rolled({ type: 'call', start, end: this.at, form: 'call', name: word, at: { start, end: after }, program: false, of: null, args, cases: null });
    }
    const gap = this.match(/[ \t]+(?=[\p{L}0-9(@"“$])/uy, after);
    const next = gap && this.match(WORD, after + gap[0].length)?.[0];
    if (gap && !declared && !(next && CONTINUES.has(nameKey(next)))) {
      if (info) {
        this.at = after + gap[0].length;
        const from = this.at;
        const before = this.errors.length;
        const value = this.sum();
        // `adv 1d20 + 5` can be `adv(1d20) + 5` too.
        let shorter: Node = value;
        while (shorter.type === 'binary' && /^[-+*/%]$/.test(shorter.operator)) shorter = shorter.left;
        const around = ({ end }: Place): Repair => repair(change(after, from, '('), change(end, end, ')'));
        this.fail('callWithoutParentheses', start, after, this.errors.length > before ? [] : [around(shorter), ...(shorter === value ? [] : [around(value)])]);
        return {
          type: 'call', start, end: this.at, form: 'call', name: word, at: { start, end: after }, program: false, of: null,
          args: [{ start: value.start, end: value.end, name: null, value }], cases: null,
        };
      }
    }
    if (PLACE_WORDS.has(key)) {
      this.fail('reservedName', start, after);
      this.at = after;
      return { type: 'missing', start, end: after };
    }
    const name = this.nameAt(word);
    const dice = this.match(/([ \t]+)d(?=[0-9%([]|f(?![\p{L}\p{N}_]))/iuy);
    if (dice && declared !== 'function') {
      const end = this.at + dice[1].length;
      const repairs = [repair(change(start, start, '('), change(name.end, end, ')'))];
      if (start === this.beginning) repairs.push(this.asTitle(start, name.end));
      this.fail('amountInParentheses', start, name.end, repairs);
      this.at = end + 1;
      return this.rolled(this.dice(name, start));
    }
    return this.afterName(name);
  }

  /** `d20kh1`, `dF`, or null and nothing read: `dex` is a name. */
  private bareDice(word: string): Node | null {
    const start = this.at;
    const fate = this.has('df') && this.wordEnds(start + 2);
    const gap = word.length === 1 ? this.match(/d([ \t]+)(?=[0-9%])/iy) : null;
    if (gap) {
      const end = start + gap[0].length;
      this.fail('spaceInDice', start + 1, end, [repair(change(start + 1, end, ''))], { part: `d${this.match(/[0-9%]+/y, end)![0]}` });
      this.at = end;
      return this.rolled(this.dice(null, start));
    }
    if (!fate && !this.match(/d[%0-9([]/iy)) return null;
    this.at++;
    return this.rolled(this.dice(null, start));
  }

  private reservedValue(word: string, key: string): Node {
    const start = this.at;
    const end = start + word.length;
    if (key === 'if') return this.ifValue(end);
    if (key === 'true' || key === 'false') {
      const value = key === 'true' ? 1 : 0;
      this.at = end;
      this.fail('foreignWord', start, end, [repair(change(start, end, String(value)))]);
      return { type: 'number', start, end, value };
    }
    if (key === 'd') {
      this.at = end;
      this.fail('reservedName', start, end);
      return { type: 'missing', start, end };
    }
    if (!FOREIGN_WORDS.has(key)) {
      if (key !== 'not') return this.nothing();
      this.fail('unexpected', start, end);
      this.at = end;
      this.skip();
      return this.unary();
    }
    this.at = end;
    this.fail('foreignWord', start, end);
    if (key === 'nothing' || !this.ahead(() => this.valueStarts())) return { type: 'missing', start, end };
    this.skip();
    return this.head();
  }

  /** `if (a) b else c`, `if a then b else c`, `if(a, b, c)`. */
  private ifValue(end: number): Node {
    const start = this.at;
    const before = this.errors.length;
    this.at = end;
    this.skip();
    const parts: Node[] = [];
    if (this.text[this.at] === '(') {
      this.inside('(', () => this.items(')', () => parts.push(this.expression())));
    } else {
      parts.push(this.expression());
    }
    if (parts.length === 1) {
      this.after(() => this.takeWord('then'));
      this.skip();
      parts.push(this.expression());
      if (this.after(() => this.takeWord('else'))) {
        this.skip();
        parts.push(this.expression());
      }
    }
    // Nothing is read after a limit.
    while (parts.length < 2) parts.push(this.missing());
    const [test, yes, no] = parts as [Node, Node, Node?];
    let text = `${this.slice(test)} ? ${this.slice(yes)} : ${no ? this.slice(no) : '0'}`;
    if (start !== this.statement) text = `(${text})`;
    const right = this.errors.length === before && parts.length <= 3;
    this.fail('foreignWord', start, end, right ? [repair(change(start, this.at, text))] : []);
    return { type: 'conditional', start, end: this.at, test, yes, no: no ?? this.missing() };
  }

  private programName(): Node {
    const start = this.at;
    this.at++;
    const word = this.match(WORD)?.[0];
    if (!word) {
      const text = this.quoted();
      if (!text) this.fail('unfinished', this.at, this.at);
      return { type: 'name', start, end: this.at, name: text?.value ?? '', program: true };
    }
    const name = this.nameAt(word, true, start);
    if (this.spaceBeforeCall(word) || this.text[this.at] === '(') {
      const args = this.args();
      return this.rolled({ type: 'call', start, end: this.at, form: 'call', name: word, at: { start, end: name.end }, program: true, of: null, args, cases: null });
    }
    return this.afterName(name);
  }

  private groupOrDice(): Node {
    const start = this.at;
    const items: GroupItem[] = [];
    this.inside('(', () => this.items(')', () => {
      const from = this.at;
      const title = this.title() ?? this.titleWithEquals();
      if (title !== null) this.skip();
      const value = this.expression();
      items.push({ start: from, end: this.at, title, value });
    }));
    const group: Node = { type: 'group', start, end: this.at, items };
    if (this.has('d') && this.facesAhead(this.at + 1)) {
      this.at++;
      return this.rolled(this.dice(group, start));
    }
    const gap = this.match(/([ \t]+)d(?=[0-9%]|f(?![\p{L}\p{N}_]))/iuy);
    if (gap) {
      const end = this.at + gap[1].length;
      this.fail('spaceInDice', this.at, end, [repair(change(this.at, end, ''))], { part: `(...)d${this.match(/[0-9%]+|f/iy, end + 1)![0]}` });
      this.at = end + 1;
      return this.rolled(this.dice(group, start));
    }
    return this.rolled(group);
  }

  private bracket(): Node {
    const start = this.at;
    if (this.text[start + 1] === '[') {
      this.at += 2;
      const empty = this.ahead(() => this.has(']'));
      const name = this.match(/([^[\]\n]+)\]\]/y);
      if (name && !empty) {
        this.at += name[0].length;
        return { type: 'table', start, end: this.at, name: name[1].trim() };
      }
      this.at = start;
    }
    const before = this.match(/\[([\p{L}_][\p{L}\p{M}\p{N}_ ]*)\][ \t]*(?=[\p{L}_0-9(@])/uy);
    if (before) {
      const after = start + before[0].length;
      const next = this.match(WORD, after)?.[0];
      this.at = start + before[0].trimEnd().length;
      const alias = after === this.at && this.match(ALIASES) !== null;
      if (!alias && !(next && CONTINUES.has(nameKey(next)))) {
        this.at = after;
        const of = this.value();
        const label = before[1].trim();
        this.fail('labelBeforeValue', start, start + before[0].trimEnd().length, [repair(change(start, after, ''), change(of.end, of.end, `[${label}]`))], { part: label });
        return { type: 'label', start, end: this.at, of, label };
      }
      this.at = start;
    }
    const items: Node[] = [];
    this.inside('[', () => this.items(']', () => items.push(this.expression())));
    if (this.text[start + 1] === '[') {
      const [first] = items;
      const flat = first?.type === 'set' && this.text[first.end - 1] === ']'
        ? [repair(change(first.start, first.start + 1, ''), change(first.end - 1, first.end, ''))]
        : [];
      this.fail('setLikeTable', start, start + 2, flat);
    }
    return this.rolled({ type: 'set', start, end: this.at, items });
  }

  private block(): Node {
    const start = this.at;
    let program: Program = { declarations: [], result: this.missing() };
    this.inside('{', () => { program = this.program('}'); });
    return { type: 'block', start, end: this.at, ...program };
  }

  // Texts.

  /** A text in any quotes, or null and nothing read. */
  private quoted(): TextNode | null {
    const start = this.at;
    const quote = this.text[start];
    let value = '';
    if (quote === '"') {
      this.at++;
      while (this.at < this.text.length && this.text[this.at] !== '"') {
        if (this.text[this.at] === '\\') this.escape('"\\');
        value += this.text[this.at] ?? '';
        this.at++;
      }
      this.closeText('"', start, 1);
      return { type: 'text', start, end: this.at, value };
    }
    const closes = quote === '“' ? '”' : quote === '„' ? '“”' : quote === '«' ? '»' : quote === "'" ? "'’" : '';
    if (closes === '') return null;
    const end = this.match(new RegExp(`[^${closes}]*`, 'y'), start + 1)![0].length + start + 1;
    value = this.text.slice(start + 1, end);
    this.at = end;
    this.closeText(closes, start, 1);
    if (quote === "'") {
      const inside = value.replace(/["\\]/g, '\\$&');
      this.fail('singleQuotes', start, this.at, end < this.text.length ? [repair(change(start, this.at, `"${inside}"`))] : []);
    }
    return { type: 'text', start, end: this.at, value };
  }

  private closeText(closes: string, start: number, length: number): void {
    const c = this.text[this.at];
    if (c !== undefined && closes.includes(c)) this.at++;
    else this.fail('unclosed', start, start + length, [repair(change(this.at, this.at, closes[0]))]);
  }

  /** Goes over a `\`, up to what it escapes. */
  private escape(allowed: string): void {
    const start = this.at;
    const next = this.text[start + 1];
    if (next !== undefined && allowed.includes(next)) this.at++;
    else this.fail('unknownEscape', start, start + (next === undefined ? 1 : 2), [repair(change(start, start, '\\'))]);
  }

  private template(): Node {
    const start = this.at;
    const close = this.text[start + 1] === '"' ? '"' : '”';
    const parts: Node[] = [];
    this.at += 2;
    let from = this.at;
    let value = '';
    const flush = (): void => {
      if (value !== '') parts.push({ type: 'text', start: from, end: this.at, value });
      value = '';
    };
    while (this.at < this.text.length && this.text[this.at] !== close) {
      const c = this.text[this.at];
      if (c === '{') {
        flush();
        this.inside('{', () => {
          this.skip();
          parts.push(this.expression());
          this.skip();
          if (this.at < this.text.length && !this.closed('}')) this.stuck();
        });
        from = this.at;
        continue;
      }
      if (c === '}') this.fail('unexpected', this.at, this.at + 1, [repair(change(this.at, this.at, '\\'))]);
      if (c === '\\') this.escape('"\\{}');
      value += this.text[this.at] ?? '';
      this.at++;
    }
    flush();
    this.closeText(close, start, 2);
    return { type: 'template', start, end: this.at, parts };
  }

  // Dice.

  /** The dice, with the reading right after the `d`. */
  private dice(amount: Node | null, start: number): DiceNode {
    const faces = this.faces();
    return { type: 'dice', start, end: this.at, amount, faces };
  }

  private faces(): Faces {
    const start = this.at;
    const fixed = (kind: 'number' | 'percent' | 'fate', count: number): Faces => ({ type: 'faces', start, end: this.at, kind, count });
    if (this.take('%')) return fixed('percent', 100);
    if (this.take('f')) return fixed('fate', 3);
    const digits = this.match(DIGITS);
    if (digits) {
      this.at += digits[0].length;
      return fixed('number', Number(digits[0]));
    }
    if (this.text[start] === '(') return { type: 'faces', start, value: this.parenthesis(), end: this.at, kind: 'expression' };
    const faces: Face[] = [];
    this.inside('[', () => this.items(']', () => faces.push(this.face())));
    return { type: 'faces', start, end: this.at, kind: 'list', faces };
  }

  /** `( Expression )`. */
  private parenthesis(): Node {
    let value: Node = this.missing();
    this.inside('(', () => {
      this.skip();
      value = this.expression();
      this.skip();
      if (this.at < this.text.length && !this.closed(')')) this.stuck();
    });
    return value;
  }

  /** The grammar: `Whole`. */
  private whole(): NumberNode | null {
    const start = this.at;
    this.takeMinus();
    const digits = this.match(DIGITS);
    if (!digits) {
      this.at = start;
      return null;
    }
    this.at += digits[0].length;
    return this.numberAt(start, this.at);
  }

  private face(): Face {
    const start = this.at;
    const from = this.whole();
    let shows: Face['shows'] | null = null;
    if (from) {
      const to = this.after(() => {
        const dots = this.take('..');
        const sign = this.at;
        if (!dots && !this.takeMinus()) return null;
        this.skip();
        const last = this.whole();
        if (last && !dots) this.fail('rangeWithMinus', start, last.end, [repair(change(from.end, last.start, '..'))]);
        if (dots && !last) this.fail('unfinished', this.at, this.at);
        if (!last && !dots) this.at = sign;
        return last;
      });
      if (to) shows = { from: from.value, to: to.value };
      else this.at = start;
    }
    if (!shows) {
      const terms = [this.faceTerm()];
      while (this.after(() => this.take('+'))) {
        this.skip();
        terms.push(this.faceTerm());
      }
      shows = terms;
    }
    const weight = this.after(() => {
      if (!this.take(':')) return null;
      this.skip();
      const digits = this.match(DIGITS);
      if (!digits) return this.text[this.at] === '(' ? this.parenthesis() : this.nothing();
      this.at += digits[0].length;
      return this.numberAt(this.at - digits[0].length, this.at);
    });
    return { start, end: this.at, shows, weight };
  }

  private faceTerm(): FaceTerm {
    const start = this.at;
    const number = this.whole();
    if (number) return number;
    if (this.text[start] === '(') return { type: 'expression', start, value: this.parenthesis(), end: this.at };
    const word = this.match(WORD)?.[0];
    if (word) this.at += word.length;
    const symbol = word ?? this.quoted()?.value;
    if (symbol === undefined) return { type: 'expression', start, value: this.nothing(), end: this.at };
    const times = this.after(() => {
      if (!this.take('*') && !this.take('×')) return null;
      this.skip();
      const digits = this.match(DIGITS);
      if (!digits) return this.nothing() && 1;
      this.at += digits[0].length;
      return Number(digits[0]);
    });
    return { type: 'symbol', start, end: this.at, symbol, times: times ?? 1, quoted: word === undefined };
  }

  // Aliases of operations.

  private argumentOf(name: string, value: Argument['value']): Argument {
    return { start: value.start, end: value.end, name, value };
  }

  private aliasCall(of: Node, name: string, start: number, end: number, args: readonly Argument[]): CallNode {
    return { type: 'call', start: of.start, end: this.at, form: 'alias', name, at: { start, end }, program: false, of, args, cases: null };
  }

  /** The grammar: one alias but `c`, or null and nothing read. */
  private suffix(of: Node): CallNode | null {
    const start = this.at;
    const none = (): null => {
      this.at = start;
      return null;
    };
    for (const [alias, name] of AMOUNT_ALIASES) {
      if (!this.take(alias)) continue;
      const end = this.at;
      const amount = this.amount();
      return this.aliasCall(of, name, start, end, amount ? [this.argumentOf('amount', amount)] : []);
    }
    if (this.take('k')) {
      const end = this.at;
      if (this.match(COMPARATOR)) {
        const on = this.target();
        return on ? this.aliasCall(of, 'keep', start, end, [this.argumentOf('on', on)]) : none();
      }
      const amount = this.amount();
      if (!amount && !this.noComparator()) return none();
      return this.aliasCall(of, 'keepHighest', start, end, amount ? [this.argumentOf('amount', amount)] : []);
    }
    const open = this.match(/!!?p?o?|ro?/iy)?.[0].toLowerCase();
    if (open) {
      this.at += open.length;
      const end = this.at;
      if (open.startsWith('!') && this.text[this.at] === '=') return none();
      const on = this.target();
      if (!on && !this.noComparator()) return none();
      const name = open.startsWith('!') ? explosionOf(open) : open === 'ro' ? 'rerollOnce' : 'reroll';
      return this.aliasCall(of, name, start, end, on ? [this.argumentOf('on', on)] : []);
    }
    for (const [alias, name] of [['uo', 'rerollRepeatedOnce'], ['u', 'rerollRepeated'], ['sa', 'sortUp'], ['sd', 'sortDown']] as const) {
      if (this.take(alias)) return this.aliasCall(of, name, start, this.at, []);
    }
    for (const [alias, name] of [['mi', 'atLeast'], ['ma', 'atMost']] as const) {
      if (!this.take(alias)) continue;
      const end = this.at;
      const value = this.bound();
      return value ? this.aliasCall(of, name, start, end, [this.argumentOf('value', value)]) : none();
    }
    for (const [alias, name] of [['crit', 'critical'], ['fumble', 'fumble']] as const) {
      if (!this.take(alias)) continue;
      const end = this.at;
      const on = this.target();
      return on ? this.aliasCall(of, name, start, end, [this.argumentOf('on', on)]) : none();
    }
    return null;
  }

  /** The grammar: `CountSuffix`. */
  private count(of: Node): CallNode | null {
    const start = this.at;
    if (!this.take('c')) return null;
    const end = this.at;
    const on = this.target();
    if (!on) {
      this.at = start;
      return null;
    }
    const args = [this.argumentOf('on', on)];
    const before = this.at;
    if (this.take('f')) {
      const fail = this.target();
      if (fail) args.push(this.argumentOf('fail', fail));
      else this.at = before;
    }
    return this.aliasCall(of, 'count', start, end, args);
  }

  /** The grammar: all the aliases that follow. */
  private suffixes(of: Node): Node {
    let node = of;
    for (let next = this.suffix(node); next; next = this.suffix(node)) node = next;
    return this.count(node) ?? node;
  }

  /** The grammar: `Amount`. */
  private amount(): Node | null {
    const digits = this.match(DIGITS);
    if (digits) {
      this.at += digits[0].length;
      return this.numberAt(this.at - digits[0].length, this.at);
    }
    return this.text[this.at] === '(' ? this.parenthesis() : null;
  }

  /** The grammar: `Edge`, a number that can be below 0. */
  private edge(): NumberNode | null {
    const start = this.at;
    this.takeMinus();
    const number = this.match(LOOSE);
    if (!number) {
      this.at = start;
      return null;
    }
    this.at += number[0].length;
    return this.numberAt(start, this.at);
  }

  /** The grammar: `Bound`. */
  private bound(): Node | null {
    return this.edge() ?? (this.text[this.at] === '(' ? this.parenthesis() : null);
  }

  private conditions(start: number, conditions: readonly Condition[]): ConditionsNode {
    return { type: 'conditions', start, end: this.at, conditions };
  }

  /** The grammar: `Target`, or null and nothing read. */
  private target(): ConditionsNode | null {
    const start = this.at;
    const operator = this.comparator();
    if (operator) {
      const value = this.bound();
      if (value) return this.conditions(start, [{ type: 'compare', start, end: this.at, operator, value }]);
      this.at = start;
      return null;
    }
    if (this.text[start] === '(') return this.targets();
    const range = this.match(/([0-9]+)\.\.([0-9]+)/y);
    if (range) {
      this.at += range[0].length;
      const left = this.numberAt(start, start + range[1].length);
      const value = this.binary('..', left, this.numberAt(left.end + 2, this.at));
      return this.conditions(start, [{ type: 'is', start, end: this.at, value }]);
    }
    const digits = this.match(DIGITS);
    if (!digits) return null;
    this.at += digits[0].length;
    return this.conditions(start, [{ type: 'is', start, end: this.at, value: this.numberAt(start, this.at) }]);
  }

  private targets(): ConditionsNode {
    const start = this.at;
    const list: Condition[] = [];
    this.inside('(', () => this.items(')', () => list.push(this.listed())));
    return this.conditions(start, list);
  }

  /** The grammar: `&(_ [,)])`. */
  private itemEnds(): boolean {
    return this.ahead(() => this.has(',') || this.has(')'));
  }

  /** The grammar: `Listed`. */
  private listed(): Condition {
    const start = this.at;
    const operator = this.comparator();
    if (operator) this.skip();
    const edge = this.edge();
    if (edge) {
      const to = operator ? null : this.after(() => this.take('..') && (this.skip(), this.edge()));
      const value = to ? this.binary('..', edge, to) : edge;
      if (this.itemEnds()) return operator ? { type: 'compare', start, end: this.at, operator, value } : { type: 'is', start, end: this.at, value };
    }
    this.at = start;
    return this.condition();
  }

  private conditionWord(): Condition | null {
    const word = this.match(WORD)?.[0].toLowerCase();
    if (!word || !CONDITION_WORDS.has(word) || this.text[this.at + word.length] === '(') return null;
    const start = this.at;
    this.at += word.length;
    return { type: 'word', start, end: this.at, word: word as ConditionWord };
  }

  /** `8+`, which is `>= 8`. */
  private numberWithPlus(): Condition | null {
    const found = this.match(NUMBER_PLUS);
    if (!found) return null;
    const start = this.at;
    this.at += found[0].length;
    this.fail('plusAfterNumber', start, this.at, [repair(change(start, this.at, `>= ${found[1]}`))], { number: found[1] });
    return { type: 'compare', start, end: this.at, operator: '>=', value: this.numberAt(start, this.at - 1) };
  }

  private condition(): Condition {
    const start = this.at;
    const operator = this.comparator();
    if (operator) this.skip();
    const word = operator ? null : this.conditionWord() ?? this.numberWithPlus();
    if (word) return word;
    const value = this.range(this.sum());
    return operator ? { type: 'compare', start, end: this.at, operator, value } : { type: 'is', start, end: this.at, value };
  }

  /** The grammar: whether an alias with no condition can end here. */
  private noComparator(): boolean {
    return !this.ahead(() => this.match(COMPARATOR) !== null);
  }

  /** The aliases after dice, a set, a group or a call, and what is wrong with them. */
  private rolled(head: Node): Node {
    let node = head;
    for (;;) {
      const before = this.at;
      node = this.suffixes(node);
      if (node !== head && this.at > before && this.ahead(() => this.has('..'))) {
        this.skip();
        this.fail('unexpected', this.at, this.at + 2, [repair(change(node.start, node.start, '('), change(node.end, node.end, ')'))]);
        this.at = node.end;
        return node;
      }
      const more = this.trouble(node);
      if (!more) return node;
      node = more;
    }
  }

  /** What comes after the aliases, when it looks like one more. The node with it, or null when it is of someone else. */
  private trouble(node: Node): Node | null {
    const start = this.at;
    const last = node.type === 'call' && node.form === 'alias' && node.end === start ? node : null;
    const gap = this.match(/[ \t]+/y)?.[0].length;
    if (gap) return this.spacedAlias(node, last, gap);
    if (this.wordEnds() && !(this.text[start] === '!' && this.text[start + 1] !== '=')) return null;
    if (last?.name === 'count') {
      if (this.suffix(node) && this.wordEnds()) {
        const alias = this.text.slice(start, this.at);
        this.fail('aliasAfterCount', start, this.at, [repair(change(last.at.start, last.at.start, alias), change(start, this.at, ''))]);
        return { ...node, end: this.at };
      }
      this.at = start;
    }
    const cut = this.match(CUT_ALIAS);
    if (cut) return this.cutAlias(node, cut[1].toLowerCase(), cut[2].length, cut[3] !== undefined);
    if (this.match(/x(?=[ \t(])/iy)) return null;

    const word = this.match(RUN)?.[0] ?? '';
    const letters = /^\p{L}*/u.exec(word)![0].toLowerCase();
    const rest = (): Node => {
      this.at += Math.max(1, word.length);
      this.target();
      return { ...node, end: this.at };
    };
    const swap = (length: number, texts: readonly string[]): Repair[] => texts.map((text) => repair(change(start, start + length, text)));
    if (letters === 'd' || letters === 'cs' || letters === 'cf') {
      const texts = { d: [word === 'd' ? 'dl1' : 'dl'], cs: ['c', 'crit'], cf: ['fumble'] }[letters];
      this.fail('aliasWithTwoMeanings', start, start + letters.length, swap(letters.length, texts));
      return rest();
    }
    if (letters === 'f') {
      this.at++;
      const target = this.target();
      this.fail('failWithoutCount', start, this.at);
      if (target) return { ...node, end: this.at };
      this.at = start;
      return rest();
    }
    const advantage = this.match(ADVANTAGE);
    if (advantage) {
      const name = advantage[1].toLowerCase();
      this.fail('functionAfterDice', start, start + word.length, [repair(change(node.start, node.start, `${name}(`), change(start, start + word.length, ')'))]);
      return rest();
    }
    if (word === letters && (letters === 'max' || letters === 'min')) {
      this.fail('unknownAlias', start, start + 3, swap(3, [letters === 'max' ? 'kh' : 'kl']));
      return rest();
    }
    const foreign = FOREIGN_ALIASES[letters];
    if (foreign && word.length > letters.length) {
      this.fail('unknownAlias', start, start + word.length, swap(letters.length, foreign));
      return rest();
    }
    if (last && last.args.length === 0 && word !== '' && (AMOUNT_FUNCTIONS.has(last.name) || /^(explode|compound|penetrate|reroll)/.test(last.name))) {
      this.at += word.length;
      this.fail('valueInParentheses', start, this.at, [repair(change(start, start, '('), change(this.at, this.at, ')'))]);
      return { ...node, end: this.at };
    }
    const loose = this.match(LOOSE_VALUE);
    if (loose && (/[=<>≥≤≠]/.test(loose[0]) || (/^[!c]/i.test(loose[0]) && !BY_NAME.has(letters)))) {
      this.at += loose[0].length;
      const from = this.at - loose[1].length;
      this.fail('valueInParentheses', from, this.at, [repair(change(from, from, '('), change(this.at, this.at, ')'))]);
      return { ...node, end: this.at };
    }
    this.fail('unknownAlias', start, start + Math.max(1, word.length));
    return rest();
  }

  /** `4d6 kh3`, `2d20kh 1`. */
  private spacedAlias(node: Node, last: CallNode | null, gap: number): Node | null {
    const start = this.at;
    const glue = [repair(change(start, start + gap, ''))];
    this.at += gap;
    if (last && last.args.length === 0 && /[0-9]/.test(this.text[this.at] ?? '')) {
      const name = AMOUNT_FUNCTIONS.has(last.name) ? 'amount' : 'on';
      const value = name === 'amount' ? this.amount() : this.target();
      if (value && this.wordEnds() && last.name !== 'sortUp' && last.name !== 'sortDown') {
        this.fail('spaceBeforeAlias', start, this.at, glue, { part: this.text.slice(start + gap, this.at) });
        return { ...last, end: this.at, args: [this.argumentOf(name, value)] };
      }
      this.at = start + gap;
    }
    if (last?.name !== 'count' && this.match(ALIASES)) {
      const value = this.suffixes(node);
      if (value !== node) {
        this.fail('spaceBeforeAlias', start, this.at, glue, { part: this.text.slice(start + gap, this.at) });
        return value;
      }
    }
    this.at = start;
    return null;
  }

  /** `3d6! >= 10`, `6d10c > 7`, `6d10c 8`: an alias with a space before its condition. */
  private cutAlias(node: Node, alias: string, gap: number, compared: boolean): Node {
    const start = this.at;
    const end = start + alias.length;
    const optional = alias.startsWith('!') || alias.startsWith('r') || alias === 'k';
    this.at = end + gap;
    const signed = this.comparator();
    const sign = this.at;
    const space = signed ? this.match(/[ \t]*/y)![0].length : 0;
    this.at += space;
    // What comes after an alias that can be alone is read later, as a part of the comparison.
    const value = optional ? null : signed ? this.bound() : this.target();
    if (optional) this.at = this.text[this.at] === '(' ? Math.max(this.at, this.matching(this.at)) : this.at + (this.match(LOOSE)?.[0].length ?? 0);
    const literal = this.at > sign + space && this.wordEnds();
    const glue = [change(end, end + gap, ''), ...(space > 0 ? [change(sign, sign + space, '')] : [])];
    const repairs = [
      ...(literal ? [repair(...glue)] : []),
      ...(optional ? [repair(change(node.start, node.start, '('), change(end, end, ')'))] : []),
    ];
    this.fail(compared ? 'spaceBeforeCondition' : 'spaceBeforeAlias', start, this.at, repairs);
    const name = alias.startsWith('!') ? explosionOf(alias) : alias === 'k' ? 'keepHighest' : BY_NAME.get(alias)!.name;
    if (optional || !value) {
      this.at = end;
      return this.aliasCall(node, name, start, end, []);
    }
    const condition = value.type === 'conditions' ? value : this.conditions(value.start, [{ type: 'compare', start: value.start, end: value.end, operator: signed!, value }]);
    return this.aliasCall(node, name, start, end, [this.argumentOf(alias.startsWith('m') ? 'value' : 'on', alias.startsWith('m') ? value : condition)]);
  }

  // Calls.

  private args(): Argument[] {
    const list: Argument[] = [];
    this.inside('(', () => {
      if (this.ahead(() => this.has(')'))) return;
      this.items(')', () => list.push(this.argument()));
    });
    return list;
  }

  private argument(): Argument {
    const start = this.at;
    const word = this.match(WORD)?.[0];
    if (word) {
      this.at += word.length;
      if (this.after(() => this.take(':') || this.equalsForColon())) {
        this.skip();
        const value = this.namedValue();
        return { start, end: this.at, name: word, value };
      }
      this.at = start;
    }
    const value = this.argumentValue();
    return { start, end: this.at, name: null, value };
  }

  /** After a name, a list in parentheses can be of conditions. */
  private namedValue(): Argument['value'] {
    const start = this.at;
    if (this.text[start] !== '(') return this.argumentValue();
    const known = this.known.get(start);
    if (known) {
      this.at = known.end;
      this.errors.push(...known.errors);
      return known.value;
    }
    let read: { value: Argument['value']; errors: FormulaError[] } = this.attempt(() => this.argumentValue());
    let end = this.at;
    if (read.errors.length > 0 || !this.itemEnds()) {
      this.at = start;
      const listed = this.attempt(() => this.targets());
      if (listed.errors.length === 0) {
        read = listed;
        end = this.at;
      }
    }
    this.at = end;
    this.known.set(start, { end, ...read });
    this.errors.push(...read.errors);
    return read.value;
  }

  private argumentValue(): Argument['value'] {
    const start = this.at;
    if (this.match(COMPARATOR) || this.match(NUMBER_PLUS) || this.conditionAhead()) return this.conditions(start, [this.condition()]);
    return this.lambda() ?? this.expression();
  }

  private conditionAhead(): boolean {
    const start = this.at;
    const found = this.conditionWord() !== null && this.itemEnds();
    this.at = start;
    return found;
  }

  /** `x => x + 1`, `(a, b) => a * b`, or null and nothing read. */
  private lambda(): LambdaNode | null {
    const start = this.at;
    const word = this.match(WORD)?.[0];
    const end = word ? start + word.length : this.text[start] === '(' ? this.matching(start) : -1;
    if (end < 0) return null;
    if (!word && !/^\([\s\p{L}\p{M}\p{N}_,]*\)$/u.test(this.text.slice(start, end))) return null;
    this.at = end;
    if (!this.after(() => this.take('=>'))) {
      this.at = start;
      return null;
    }
    const arrow = this.at;
    const parameters: string[] = [];
    this.at = start;
    if (word) parameters.push(this.newName());
    else this.inside('(', () => this.items(')', () => parameters.push(this.newName())));
    this.at = arrow;
    this.skip();
    const body = this.expression();
    return { type: 'lambda', start, end: this.at, parameters, body };
  }

  // Cases.

  private cases(): Case[] {
    const list: Case[] = [];
    this.inside('{', () => this.items('}', () => {
      const start = this.at;
      let test: Condition | null = null;
      if (!this.takeWord('else')) {
        const span = this.match(COMPARATOR) ? null : this.span();
        if (span) {
          test = { type: 'is', start, end: this.at, value: span };
        } else {
          const word = this.match(WORD)?.[0].toLowerCase();
          if ((word === 'highest' || word === 'lowest' || word === 'first') && this.text[start + word.length] !== '(') {
            this.fail('reservedName', start, start + word.length);
          }
          test = this.condition();
        }
      }
      if (this.after(() => this.take(':'))) {
        this.skip();
        const value = this.expression();
        list.push({ start, end: this.at, test, value });
      } else {
        this.fail('unfinished', this.at, this.at);
        list.push({ start, end: this.at, test, value: this.missing() });
      }
    }, true));
    return list;
  }
}
