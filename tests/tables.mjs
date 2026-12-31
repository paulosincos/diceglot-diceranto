/** The tables of the specification, for the tests. */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { grammarOf } from './peg.mjs';

export const SPEC = new URL('../spec/', import.meta.url);
export const pages = Object.fromEntries(readdirSync(SPEC).map((name) => [name, readFileSync(new URL(name, SPEC), 'utf8')]));
export const rules = grammarOf(pages['grammar.md']);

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

export const formulasOf = (cell) => [...(cell ?? '').matchAll(/`([^`]+)`/g)].map((match) => match[1]);
export const all = Object.entries(pages).flatMap(([page, text]) => rowsOf(text).map((row) => ({ page, ...row })));
export const inColumn = (...names) => all.flatMap(({ page, heading, cells }) =>
  names.flatMap((name) => formulasOf(cells[name]).map((formula) => ({ page, heading, formula }))));
