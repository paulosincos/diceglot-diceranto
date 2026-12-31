// The site has every page of the specification, and no link in it is broken.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PAGES, writeSite } from '../scripts/site.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const folder = mkdtempSync(join(tmpdir(), 'diceranto-site-'));
after(() => rmSync(folder, { recursive: true, force: true }));
writeSite(folder);
const html = (file) => readFileSync(file, 'utf8');
const idsOf = (text) => [...text.matchAll(/ id="([^"]+)"/g)].map(([, id]) => id);

test('every page of the specification and of the documentation is in the site', () => {
  for (const place of ['spec', 'docs']) {
    for (const file of readdirSync(join(root, place)).filter((name) => name.endsWith('.md'))) {
      assert.ok(PAGES.some(({ from }) => from === `${place}/${file}`), `${place}/${file}`);
    }
  }
});

test('every link of the site goes to something', () => {
  let links = 0;
  for (const { to } of PAGES) {
    const file = resolve(folder, to);
    const text = html(file);
    for (const [, href] of text.matchAll(/ href="([^"]+)"/g)) {
      const inHere = /^https:\/\/github\.com\/paulosincos\/diceglot-diceranto\/blob\/main\/([^#]+)/.exec(href);
      if (inHere) assert.ok(existsSync(join(root, inHere[1])), `${to}: ${href}`);
      if (/^(?:https?|data):/.test(href)) continue;
      const [path, anchor] = href.split('#');
      const target = path ? resolve(dirname(file), path) : file;
      assert.ok(existsSync(target), `${to}: ${href}`);
      if (anchor) assert.ok(idsOf(html(target)).includes(decodeURIComponent(anchor)), `${to}: ${href}`);
      links++;
    }
  }
  assert.ok(links > 400, `only ${links} links`);
});

test('no page has two parts with the same id', () => {
  for (const { to } of PAGES) {
    const ids = idsOf(html(resolve(folder, to)));
    assert.equal(new Set(ids).size, ids.length, to);
  }
});
