/** The specification against its own grammar: every example is read, or refused, as its table says. */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { grammarOf, parse, usesOf } from './peg.mjs';

const SPEC = new URL('../spec/', import.meta.url);
const pages = Object.fromEntries(readdirSync(SPEC).map((name) => [name, readFileSync(new URL(name, SPEC), 'utf8')]));
const rules = grammarOf(pages['grammar.md']);

/** The rows of all the tables of a page: `{ heading, cells: { column: text } }`. */
function rowsOf(page) {
  const rows = [];
  let heading = '';
  let columns = null;
  let fenced = false;
  for (const line of page.split('\n')) {
    if (line.startsWith('```')) fenced = !fenced;
    if (fenced) continue;
    if (line.startsWith('#')) heading = line.replace(/^#+ /, '');
    if (!line.startsWith('|')) { columns = null; continue; }
    const cells = line.slice(1, -1).split('|').map((cell) => cell.trim());
    if (!columns) columns = cells;
    else if (!/^-+$/.test(cells[0])) {
      assert.equal(cells.length, columns.length, `A row with another number of cells: ${line}`);
      rows.push({ heading, cells: Object.fromEntries(columns.map((name, i) => [name, cells[i]])) });
    }
  }
  return rows;
}

const formulasOf = (cell) => [...(cell ?? '').matchAll(/`([^`]+)`/g)].map((match) => match[1]);
const all = Object.entries(pages).flatMap(([page, text]) => rowsOf(text).map((row) => ({ page, ...row })));
const inColumn = (...names) => all.flatMap(({ page, heading, cells }) =>
  names.flatMap((name) => formulasOf(cells[name]).map((formula) => ({ page, heading, formula }))));

const reads = (formula) => {
  const { tree, far } = parse(rules, formula);
  assert.ok(tree, `\`${formula}\` is refused at ${far}: "${formula.slice(far)}"`);
  return tree;
};

test('every rule of the grammar exists and is used', () => {
  const used = new Set(['Formula', ...Object.values(rules).flatMap(usesOf)]);
  assert.deepEqual([...used].filter((name) => !rules[name]), []);
  assert.deepEqual(Object.keys(rules).filter((name) => !used.has(name)), []);
});

test('every formula of the specification is read', () => {
  const formulas = inColumn('Formula', 'Write', 'It is the same as');
  assert.ok(formulas.length > 200, `only ${formulas.length} were found`);
  for (const { formula } of formulas) reads(formula);
});

test('every formula of the README is read', () => {
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  const lines = /```text\n([\s\S]*?)```/.exec(readme)[1].trim().split('\n');
  for (const line of lines) reads(line.split(/ {3,}/)[0]);
});

test('what the grammar refuses is refused, and what the meaning refuses is read', () => {
  const refused = inColumn('Refused').filter(({ page }) => page === 'errors.md');
  const byGrammar = refused.filter(({ heading }) => heading === 'Refused by the grammar');
  const byMeaning = refused.filter(({ heading }) => heading === 'Refused by the meaning');
  assert.ok(byGrammar.length > 20 && byMeaning.length > 20);
  for (const { formula } of byGrammar) assert.ok(parse(rules, formula).tree === null, `\`${formula}\` is read`);
  for (const { formula } of byMeaning) reads(formula);
});

test('the codes of the errors are not repeated', () => {
  const codes = inColumn('Code').map(({ formula }) => formula);
  assert.equal(new Set(codes).size, codes.length);
});

const SIGNS = { '−': '-', '–': '-', '×': '*', '÷': '/', '≥': '>=', '≤': '<=', '≠': '!=' };
const plain = (text) => text.toLowerCase().replace(/[−–×÷≥≤≠]/g, (sign) => SIGNS[sign]);

/**
 * The structure of a formula, with its signs and aliases, and without the spaces, the rules that hold only one other,
 * and the parentheses around one value.
 */
function shapeOf(node) {
  const parts = [];
  let from = 0;
  for (const part of node.parts) {
    const at = node.text.indexOf(part.text, from);
    const between = plain(node.text.slice(from, at)).trim();
    if (between !== '') parts.push(between);
    if (part.rule !== '_' && part.text !== '') parts.push(shapeOf(part));
    from = at + part.text.length;
  }
  const rest = plain(node.text.slice(from)).trim();
  if (rest !== '') parts.push(rest);
  if (parts.length === 1) return parts[0];
  if (node.rule === 'Group' && parts.length === 3) return parts[1];
  return [node.rule, ...parts];
}

test('the order of the operators is the one of the table', () => {
  const rows = all.filter(({ cells }) => cells['It is the same as']);
  assert.ok(rows.length >= 7);
  for (const { cells } of rows) {
    const [written] = formulasOf(cells.Formula);
    const [same] = formulasOf(cells['It is the same as']);
    assert.deepEqual(shapeOf(reads(written)), shapeOf(reads(same)), `${written} and ${same}`);
  }
  for (const [one, other] of [['1 + 2', '1 - 2'], ['4d6kh3', '4d6kl3'], ['3d6!6', '3d6!=6'], ['1 < 2', '1 <= 2'], ['4d6r1', '4d6ro1']]) {
    assert.notDeepEqual(shapeOf(reads(one)), shapeOf(reads(other)), `${one} and ${other}`);
  }
  assert.notDeepEqual(shapeOf(reads('2^3^2')), shapeOf(reads('(2^3)^2')));
  assert.notDeepEqual(shapeOf(reads('-2^2')), shapeOf(reads('(-2)^2')));
  assert.notDeepEqual(shapeOf(reads('3 # 1d20 + 5')), shapeOf(reads('(3 # 1d20) + 5')));
});

test('the signs of phones and editors are the plain ones', () => {
  assert.deepEqual(shapeOf(reads('4d6 ≥ 3 − 1')), shapeOf(reads('4d6 >= 3 - 1')));
  assert.deepEqual(shapeOf(reads('2d6 × 3 ÷ 2')), shapeOf(reads('2d6 * 3 / 2')));
  reads('“Sneak attack”: 2d6 × 2');
  reads('(1d6).note("the “best” one")');
});

/** The texts of a rule, and of the rules that it uses, up to `stop`. */
function textsOf(node, stop) {
  if (node.type === 'text') return [node.text];
  if (node.type === 'rule') return stop.includes(node.name) ? [] : textsOf(rules[node.name], stop);
  if (node.type === 'not' || node.type === 'and') return [];
  return [node.of ?? []].flat().flatMap((of) => textsOf(of, stop));
}

test('the aliases of the grammar are the ones in the table of the functions', () => {
  const stop = ['Amount', 'Bound', 'Target', 'Open', 'Comparator'];
  const grammar = new Set([...textsOf(rules.Suffix, stop), ...textsOf(rules.CountSuffix, stop)].flatMap((alias) => {
    return { ro: ['r', 'o'], uo: ['u', 'o'] }[alias] ?? [alias];
  }));
  const table = new Set(all.filter(({ page, heading }) => page === 'functions.md' && heading === 'Aliases')
    .flatMap(({ cells }) => formulasOf(cells.Alias)).filter((alias) => alias !== '#')
    .flatMap((alias) => (/^!/.test(alias) ? [...alias] : [alias])));
  assert.deepEqual([...grammar].sort(), [...table].sort());
  const named = all.filter(({ page, heading }) => page === 'functions.md' && heading === 'Aliases').flatMap(({ cells }) => formulasOf(cells.Function).slice(0, 1));
  assert.equal(new Set(named).size, named.length, 'two aliases have the same function');
});

const signatures = all.filter(({ page, cells }) => page === 'functions.md' && cells.Function && cells.Formula !== undefined && cells['What it does'])
  .flatMap(({ cells }) => formulasOf(cells.Function)).map((text) => /^(\w+)\(/.exec(text)[1]);

test('every function can be called, and has one kind', () => {
  assert.ok(signatures.length > 80);
  for (const name of signatures) reads(`${name}(1)`);
  const kinds = all.filter(({ page, heading }) => page === 'functions.md' && heading === 'Kinds').flatMap(({ cells }) => formulasOf(cells.Functions));
  assert.equal(new Set(kinds).size, kinds.length);
  assert.deepEqual([...kinds].sort(), [...signatures].sort());
});

test('every code that a page names is in the tables of the errors', () => {
  const codes = new Set(inColumn('Code').map(({ formula }) => formula));
  codes.add('functionNotHere');
  for (const [page, text] of Object.entries(pages)) {
    for (const [, code] of text.matchAll(/\(`([a-z]+[A-Z]\w*|limit)`\)/g)) assert.ok(codes.has(code), `${page} names ${code}`);
  }
});

test('the links between the pages have a target', () => {
  const slug = (heading) => heading.toLowerCase().replace(/[^\p{L}\p{N} -]/gu, '').replaceAll(' ', '-');
  for (const [page, text] of Object.entries(pages)) {
    for (const [, file, anchor] of text.replace(/```[\s\S]*?```/g, '').matchAll(/\]\(([\w./-]*)(?:#([\w-]+))?\)/g)) {
      const target = file === '' ? text : readFileSync(new URL(file, SPEC), 'utf8');
      const slugs = [...target.matchAll(/^#+ (.+)$/gm)].map((match) => slug(match[1]));
      if (anchor) assert.ok(slugs.includes(anchor), `${page} links to ${file}#${anchor}`);
    }
  }
});
