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
  const { tree, far, text } = parse(rules, formula);
  assert.ok(tree, `\`${formula}\` is refused at ${far}: "${text.slice(far)}"`);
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
  for (const { formula } of byGrammar) assert.equal(parse(rules, formula).tree, null, `\`${formula}\` is read`);
  for (const { formula } of byMeaning) reads(formula);
});

test('the codes of the errors are not repeated', () => {
  const codes = inColumn('Code').map(({ formula }) => formula);
  assert.equal(new Set(codes).size, codes.length);
});

/** The structure of a formula, without the rules that hold only one other and the parentheses around one value. */
function shapeOf(node) {
  const parts = node.parts.filter(({ rule, text }) => text !== '' && !['_', 'WordChar'].includes(rule));
  if (parts.length === 0) return node.text.toLowerCase();
  const inside = parts.map(shapeOf);
  const passes = ['Formula', 'Program', 'Expression', 'Conditional', 'Fallback', 'Choice', 'Repeat', 'Or', 'And', 'Comparison',
    'Range', 'Sum', 'Product', 'Power', 'Value', 'Head', 'Rolled', 'Plain', 'Group', 'GroupItem', 'Number', 'Loose', 'Digits'];
  if (parts.length === 1 && passes.includes(node.rule)) return inside[0];
  if (['Not', 'Unary'].includes(node.rule) && !/^(not\b|[-+])/i.test(node.text)) return inside[0];
  return [node.rule, ...inside];
}

test('the order of the operators is the one of the table', () => {
  const rows = all.filter(({ cells }) => cells['It is the same as']);
  assert.ok(rows.length >= 7);
  for (const { cells } of rows) {
    const [written] = formulasOf(cells.Formula);
    const [same] = formulasOf(cells['It is the same as']);
    assert.deepEqual(shapeOf(reads(written)), shapeOf(reads(same)), `${written} and ${same}`);
  }
  assert.notDeepEqual(shapeOf(reads('2^3^2')), shapeOf(reads('(2^3)^2')));
  assert.notDeepEqual(shapeOf(reads('-2^2')), shapeOf(reads('(-2)^2')));
  assert.notDeepEqual(shapeOf(reads('3 # 1d20 + 5')), shapeOf(reads('(3 # 1d20) + 5')));
});

test('the signs of phones and editors are the plain ones', () => {
  assert.deepEqual(shapeOf(reads('4d6 ≥ 3 − 1')), shapeOf(reads('4d6 >= 3 - 1')));
  reads('“Sneak attack”: 2d6 × 2');
});

test('every alias of the grammar is in the table of the functions', () => {
  const known = new Set(formulasOf(all.filter(({ heading }) => heading === 'Aliases').map(({ cells }) => cells.Alias).join(' ')));
  for (const alias of ['kh', 'kl', 'km', 'dh', 'dl', 'k', '!', '!!', '!p', '!!p', 'r', 'u', 'o', 'mi', 'ma', 'crit', 'fumble', 'sa', 'sd', 'c', 'f']) {
    assert.ok(known.has(alias), `${alias} has no function`);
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
