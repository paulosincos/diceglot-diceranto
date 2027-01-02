# AGENTS.md

Rules for coding agents and for people.

## Where things are

- `spec/`: the specification of the notation. It is the source of truth, and the code follows it.
- `docs/decisions.md` (`DT<n>`): why things are as they are.
- `docs/on-pause.md`: the project is on pause. It says what is done, what is left, and what the notation needs from the engine. Read it before you go on.
- `docs/reader.md`: the design of the code.
- `src/reader.ts`: reads the text, and gives the tree and the errors of the grammar. `src/checker.ts`: the errors by the meaning. `src/roller.ts`: rolls, and [its page](docs/roller.md) says what the other files do. `src/functions.ts`: the list of functions. `src/messages.ts`: the codes and their English texts.
- `tests/`: they run the grammar of `spec/grammar.md` on every example of the specification, and compare the reader with it.
- `scripts/site.mjs`: writes the site from the pages of `spec/` and `docs/`, with `npm run site`. A new page needs its line in `PAGES`. The main branch goes to GitHub Pages.

## The specification

- Change the specification first, and the code after it.
- The `peg` blocks of `spec/grammar.md` are the grammar. There is no copy of it.
- In a table, the tests read the formulas in the columns `Formula`, `Refused`, `Write` and `It is the same as`. A new rule needs an example in one of them.
- The results of dice in the tables are worked out by hand, and the tests roll them. When the two are not the same, work it out again before you change one of them.
- A new error needs its row in `spec/errors.md`, with what is refused and what to write.
- Changing a decision is a new one that names the old id. The ids are not used again.
- What can mean two things is refused, with a suggestion in `spec/errors.md`.
- One word has one meaning in all of the notation, also in the names of arguments.
- No name of a product, or of a game of a company, in a function, an alias or a page. Write the examples yourself, and do not copy them.

## The code

- What the grammar reads has no error in the reader, and what it refuses has one. `tests/agreement.test.ts` proves it, with the trees.
- The reader never throws, and never takes long. Do not read the same part twice to guess what was meant: nested texts would take a time that doubles at each level.
- A repair has to be surely right. If it is not, give none.
- The checker never refuses a formula that is right. When it does not know, the shape is `unknown`.
- What the roller does is in `spec/semantics.md` or `spec/functions.md`. When it needs a choice that they do not say, write it there first.
- An operation that goes through dice or lines counts them with `step`. A short formula must not take long.
- A function, an alias or an error is in the specification and in the code in the same change. The tests compare the two.

## Commits

- Everything here is in plain English: short sentences and common words. Commits follow Conventional Commits.
- Before a commit: `npm run check && npm run lint && npm test`.
- A change that people can notice has a line under `## Unreleased` in `CHANGELOG.md`.
- Nothing private goes in this repository: names of people, paths of a computer, or conversations, links to them included.
- Only the maintainer merges, changes the version, publishes or releases.
