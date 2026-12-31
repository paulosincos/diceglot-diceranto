/** Runs the grammar of the specification: a small interpreter of parsing expression grammars. */

/** The rules in the `peg` blocks of a page, as `{ name: expression }`. */
export function grammarOf(markdown) {
  const source = [...markdown.matchAll(/```peg\n([\s\S]*?)```/g)].map((block) => block[1]).join('\n');
  const heads = [...source.matchAll(/^(\w+) +<- /gm)];
  const rules = {};
  heads.forEach((head, i) => {
    if (rules[head[1]]) throw new Error(`Two rules named ${head[1]}`);
    rules[head[1]] = readRule(source.slice(head.index + head[0].length, heads[i + 1]?.index), head[1]);
  });
  return rules;
}

const TOKEN = /\s*(?:'((?:\\.|[^'\\])*)'|(\[(?:\\.|[^\]\\])*\])|(\w+)|([/()*+?&!.]))/y;

function readRule(text, rule) {
  let at = 0;
  const peek = () => {
    TOKEN.lastIndex = at;
    const token = TOKEN.exec(text);
    if (!token && text.slice(at).trim() !== '') throw new Error(`${rule}: cannot read "${text.slice(at)}"`);
    return token;
  };
  const sign = (s) => {
    const token = peek();
    if (token?.[4] !== s) return false;
    at = TOKEN.lastIndex;
    return true;
  };
  const choice = () => {
    const of = [sequence()];
    while (sign('/')) of.push(sequence());
    return of.length === 1 ? of[0] : { type: 'choice', of };
  };
  const sequence = () => {
    const of = [];
    for (let token = peek(); token && token[4] !== '/' && token[4] !== ')'; token = peek()) of.push(prefix());
    return of.length === 1 ? of[0] : { type: 'sequence', of };
  };
  const prefix = () => {
    if (sign('&')) return { type: 'and', of: suffix() };
    if (sign('!')) return { type: 'not', of: suffix() };
    return suffix();
  };
  const suffix = () => {
    let of = atom();
    for (;;) {
      if (sign('?')) of = { type: 'optional', of };
      else if (sign('*')) of = { type: 'many', of, least: 0 };
      else if (sign('+')) of = { type: 'many', of, least: 1 };
      else return of;
    }
  };
  const atom = () => {
    const token = peek();
    if (!token) throw new Error(`${rule}: ends early`);
    at = TOKEN.lastIndex;
    if (token[1] !== undefined) return { type: 'text', text: token[1].replace(/\\(.)/g, '$1').toLowerCase() };
    if (token[2]) return { type: 'class', test: new RegExp(token[2], 'uy') };
    if (token[3]) return { type: 'rule', name: token[3] };
    if (token[4] === '.') return { type: 'class', test: /[\s\S]/uy };
    if (token[4] === '(') {
      const inside = choice();
      if (!sign(')')) throw new Error(`${rule}: expected )`);
      return inside;
    }
    throw new Error(`${rule}: unexpected ${token[4]}`);
  };
  const tree = choice();
  if (peek()) throw new Error(`${rule}: cannot read "${text.slice(at)}"`);
  return tree;
}

/** The names of the rules that an expression uses. */
export function usesOf(node) {
  if (node.type === 'rule') return [node.name];
  return [node.of ?? []].flat().flatMap(usesOf);
}

const PLAIN = { '−': '-', '–': '-', '×': '*', '÷': '/', '≥': '>=', '≤': '<=', '≠': '!=', '“': '"', '”': '"' };

export const plain = (text) => text.normalize('NFC').replace(/[−–×÷≥≤≠“”]/g, (sign) => PLAIN[sign]);

/** Reads a formula: its tree of rules, or null with `far`, how far the reading went. */
export function parse(rules, written, start = 'Formula') {
  const text = plain(written);
  const memo = new Map();
  let far = 0;
  const failed = null;

  const run = (node, at) => {
    switch (node.type) {
      case 'text': {
        if (text.slice(at, at + node.text.length).toLowerCase() !== node.text) return failed;
        far = Math.max(far, at + node.text.length);
        return { end: at + node.text.length, found: [] };
      }
      case 'class': {
        node.test.lastIndex = at;
        const match = node.test.exec(text);
        if (!match) return failed;
        far = Math.max(far, at + match[0].length);
        return { end: at + match[0].length, found: [] };
      }
      case 'sequence': {
        const found = [];
        for (const part of node.of) {
          const read = run(part, at);
          if (!read) return failed;
          at = read.end;
          found.push(...read.found);
        }
        return { end: at, found };
      }
      case 'choice': {
        for (const part of node.of) {
          const read = run(part, at);
          if (read) return read;
        }
        return failed;
      }
      case 'optional': return run(node.of, at) ?? { end: at, found: [] };
      case 'many': {
        const found = [];
        let count = 0;
        for (let read = run(node.of, at); read && read.end > at; read = run(node.of, at)) {
          at = read.end;
          found.push(...read.found);
          count++;
        }
        return count >= node.least ? { end: at, found } : failed;
      }
      case 'and': return run(node.of, at) ? { end: at, found: [] } : failed;
      case 'not': return run(node.of, at) ? failed : { end: at, found: [] };
      default: return rule(node.name, at);
    }
  };

  const rule = (name, at) => {
    const key = `${name} ${at}`;
    if (memo.has(key)) {
      const known = memo.get(key);
      if (known === undefined) throw new Error(`${name} starts with itself`);
      return known;
    }
    memo.set(key, undefined);
    if (!rules[name]) throw new Error(`No rule named ${name}`);
    const read = run(rules[name], at);
    const result = read && { end: read.end, found: [{ rule: name, text: text.slice(at, read.end), parts: read.found }] };
    memo.set(key, result);
    return result;
  };

  const read = rule(start, 0);
  return { tree: read?.found[0] ?? null, far, text };
}
