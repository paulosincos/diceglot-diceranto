# AGENTS.md

Rules for coding agents and for people.

## Where things are

- `spec/`: the specification of the notation. It is the source of truth, and the code follows it.
- `docs/decisions.md` (`DT<n>`): why things are as they are.
- `docs/reader.md`: the design of the code.
- `tests/`: they run the grammar of `spec/grammar.md` on every example of the specification.

## The specification

- Change the specification first, and the code after it.
- The `peg` blocks of `spec/grammar.md` are the grammar. There is no copy of it.
- In a table, the tests read the formulas in the columns `Formula`, `Refused`, `Write` and `It is the same as`. A new rule needs an example in one of them.
- The results of dice in the tables are worked out by hand, and no test checks them until there is a roller. Work them out twice.
- A new error needs its row in `spec/errors.md`, with what is refused and what to write.
- Changing a decision is a new one that names the old id. The ids are not used again.
- What can mean two things is refused, with a suggestion in `spec/errors.md`.
- One word has one meaning in all of the notation, also in the names of arguments.
- No name of a product, or of a game of a company, in a function, an alias or a page. Write the examples yourself, and do not copy them.

## Commits

- Everything here is in plain English: short sentences and common words. Commits follow Conventional Commits.
- Before a commit: `npm test`.
- A change that people can notice has a line under `## Unreleased` in `CHANGELOG.md`.
- Nothing private goes in this repository: names of people, paths of a computer, or conversations, links to them included.
- Only the maintainer merges, changes the version, publishes or releases.
