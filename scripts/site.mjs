// Writes the site: one page of HTML for each page of `PAGES`. `npm run site` writes it in site/.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, posix, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Marked } from 'marked';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const REPOSITORY = 'https://github.com/paulosincos/diceglot-diceranto';
const read = (file) => readFileSync(resolve(ROOT, file), 'utf8');

/** The pages, in the order of the menu. A new one needs only its line here. */
export const PAGES = [
  { from: 'README.md', to: 'index.html', name: 'Diceranto' },
  { from: 'spec/README.md', to: 'spec/index.html', name: 'Overview', group: 'Specification' },
  { from: 'spec/grammar.md', to: 'spec/grammar.html', name: 'Grammar', group: 'Specification' },
  { from: 'spec/semantics.md', to: 'spec/semantics.html', name: 'Semantics', group: 'Specification' },
  { from: 'spec/functions.md', to: 'spec/functions.html', name: 'Functions', group: 'Specification' },
  { from: 'spec/errors.md', to: 'spec/errors.html', name: 'Errors', group: 'Specification' },
  { from: 'docs/engine.md', to: 'engine.html', name: 'In the engine', group: 'Project' },
  { from: 'docs/decisions.md', to: 'decisions.html', name: 'Decisions', group: 'Project' },
  { from: 'docs/reader.md', to: 'reader.html', name: 'Design of the reader', group: 'Project' },
  { from: 'docs/roller.md', to: 'roller.html', name: 'Design of the roller', group: 'Project' },
  { from: 'CHANGELOG.md', to: 'changelog.html', name: 'Changelog', group: 'Project' },
];

const escape = (text) => text.replace(/[&<>"]/g, (one) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[one]);
/** The same anchors as GitHub gives, so a link works in both. */
const slugOf = (text) => text.trim().toLowerCase().replace(/[^\p{L}\p{N}_\- ]/gu, '').replace(/ /g, '-');
const linkTo = (from, to) => posix.relative(posix.dirname(from), to);

/** The names of the rules of the grammar, and the codes of the errors, to link each use to its place. */
const RULES = new Set([...read('spec/grammar.md').matchAll(/^(\w+)\s*<-/gm)].map(([, name]) => name));
const CODES = new Set([...read('spec/errors.md').matchAll(/^\| `(\w+)` \|/gm)].map(([, code]) => code));

/** A block of the grammar: the texts and the notes with their color, and each name goes to its rule. */
const grammar = (text) =>
  text.replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|\[(?:\\.|[^\]\\])*\]|#[^\n]*|\w+(?:(?=\s*<-))?|[\s\S]/g, (piece, at) => {
    const safe = escape(piece);
    if (/^['"[]/.test(piece) && piece.length > 1) return `<span class="text">${safe}</span>`;
    if (piece.startsWith('#')) return `<span class="note">${safe}</span>`;
    if (!RULES.has(piece)) return safe;
    const isRule = /^\s*<-/.test(text.slice(at + piece.length)) && /(?:^|\n)$/.test(text.slice(0, at));
    return isRule ? `<b id="rule-${piece}">${safe}</b>` : `<a href="#rule-${piece}">${safe}</a>`;
  });

const contentOf = (page) => {
  const seen = new Map();
  const parts = [];
  const pathOf = (href) => {
    if (/^(?:[a-z]+:|#)/i.test(href)) return href;
    const [path, anchor] = href.split('#');
    const file = posix.join(posix.dirname(page.from), path);
    const target = PAGES.find(({ from }) => from === file);
    // A file that is not a page of the site is read on GitHub.
    return (target ? linkTo(page.to, target.to) : `${REPOSITORY}/blob/main/${file}`) + (anchor ? `#${anchor}` : '');
  };
  const marked = new Marked({
    renderer: {
      heading({ tokens, depth }) {
        const inside = this.parser.parseInline(tokens);
        const plain = this.parser.parseInline(tokens, this.parser.textRenderer);
        const slug = slugOf(plain);
        const times = seen.get(slug) ?? 0;
        seen.set(slug, times + 1);
        const id = times ? `${slug}-${times}` : slug;
        if (depth === 1) return `<h1 id="${id}">${inside}</h1>\n`;
        if (depth === 2) parts.push({ id, inside });
        return `<h${depth} id="${id}">${inside} <a class="anchor" href="#${id}" aria-label="Link to this part">#</a></h${depth}>\n`;
      },
      link({ href, tokens }) {
        return `<a href="${escape(pathOf(href))}">${this.parser.parseInline(tokens)}</a>`;
      },
      code({ text, lang }) {
        // It takes the focus so that the keyboard can scroll it.
        return `<pre tabindex="0"${lang ? ` class="${escape(lang)}"` : ''}><code>${lang === 'peg' ? grammar(text) : escape(text)}</code></pre>\n`;
      },
      codespan({ text }) {
        const code = `<code>${escape(text)}</code>`;
        return CODES.has(text) && page.from.startsWith('spec/') && page.from !== 'spec/errors.md' ? `<a href="${linkTo(page.to, 'spec/errors.html')}#${text}">${code}</a>` : code;
      },
      table({ header, rows }) {
        const line = (cells, tag) => cells.map(({ tokens }) => `<${tag}>${this.parser.parseInline(tokens)}</${tag}>`).join('');
        const idOf = ([first]) => (page.from === 'spec/errors.md' && CODES.has(first.text.replaceAll('`', '')) ? ` id="${first.text.replaceAll('`', '')}"` : '');
        return `<div class="table" tabindex="0"><table><thead><tr>${line(header, 'th')}</tr></thead><tbody>\n${rows.map((row) => `<tr${idOf(row)}>${line(row, 'td')}</tr>`).join('\n')}\n</tbody></table></div>\n`;
      },
    },
  });
  return { body: marked.parse(read(page.from)), parts };
};

const menuOf = (page, parts) => {
  const groups = [...new Set(PAGES.map(({ group }) => group).filter(Boolean))];
  const inPage = parts.length > 1 ? `<ul class="parts">${parts.map(({ id, inside }) => `<li><a href="#${id}">${inside.replace(/<\/?a\b[^>]*>/g, '')}</a></li>`).join('')}</ul>` : '';
  const item = (one) => (one === page ? `<li><a href="${posix.basename(one.to)}" aria-current="page">${one.name}</a>${inPage}</li>` : `<li><a href="${linkTo(page.to, one.to)}">${one.name}</a></li>`);
  return groups.map((group) => `<h2>${group}</h2>\n<ul>${PAGES.filter((one) => one.group === group).map(item).join('\n')}</ul>`).join('\n');
};

const htmlOf = (page, version) => {
  const { body, parts } = contentOf(page);
  const menu = menuOf(page, parts);
  const at = PAGES.indexOf(page);
  const near = [PAGES[at - 1], PAGES[at + 1]].map((one, i) => (one ? `<a href="${linkTo(page.to, one.to)}">${i ? `${one.name} →` : `← ${one.name}`}</a>` : '<span></span>')).join('\n');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${page.group ? `${page.name} · Diceranto` : 'Diceranto: one dice notation, made from many'}</title>
<meta name="description" content="${page.group === 'Specification' ? `The specification of Diceranto, a dice notation: ${page.name.toLowerCase()}.` : 'Diceranto, one dice notation made from many: the specification, and a reader for it.'}">
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path fill="#1a56db" d="M8 0l7 4v8l-7 4-7-4V4z"/><circle cx="8" cy="8" r="2" fill="#fff"/></svg>')}">
<link rel="stylesheet" href="${linkTo(page.to, 'style.css')}">
</head>
<body>
<a class="skip" href="#content">Skip to the text</a>
<header>
<a class="home" href="${linkTo(page.to, 'index.html')}">Diceranto</a>
<span class="version">main branch, after ${escape(version)}</span>
<a class="source" href="${REPOSITORY}">GitHub</a>
</header>
<div class="columns">
<nav class="wide" aria-label="Pages">
${menu}
</nav>
<details class="narrow"><summary>Pages</summary><nav aria-label="Pages">
${menu}
</nav></details>
<main id="content">
${body}<footer>
<nav class="near" aria-label="Next and previous">
${near}
</nav>
<a href="${REPOSITORY}/blob/main/${page.from}">This page on GitHub</a>
</footer>
</main>
</div>
</body>
</html>
`;
};

/** Writes the site in a folder, which is emptied first. */
export const writeSite = (folder) => {
  const { version } = JSON.parse(read('package.json'));
  rmSync(folder, { recursive: true, force: true });
  for (const page of PAGES) {
    const file = resolve(folder, page.to);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, htmlOf(page, version));
  }
  writeFileSync(resolve(folder, 'style.css'), read('scripts/site.css'));
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) writeSite(resolve(ROOT, 'site'));
