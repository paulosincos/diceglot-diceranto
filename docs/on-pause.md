# On pause

Since 2027-01-02 nobody is working on this project. [diceglot](https://github.com/paulosincos/diceglot), the engine that it was being joined to, is going to have a major version, and the work done for version 2 of the engine may not fit it. This page has what is needed to go on, or to start again.

## What is done

| What | Where |
| --- | --- |
| The specification, the reader and the checker | `main`, and on npm as `0.1.0-alpha.1` |
| The roller of [the core](../spec/functions.md#the-core), with no engine | `main`, not on npm |
| The notation for the engine, in three commits | the branch [`feat/notation`](https://github.com/paulosincos/diceglot-diceranto/tree/feat/notation), not merged |
| What the engine needs for it | [paulosincos/diceglot#20](https://github.com/paulosincos/diceglot/pull/20), closed and not merged |

The branch cannot be merged as it is. It asks for diceglot `^2.7.0`, which was never released, so `npm ci` fails. To try it, make a package of the last commit of that pull request, `e2011bd`. Its own branch is gone, and GitHub keeps the commit:

```sh
git clone https://github.com/paulosincos/diceglot && cd diceglot
git fetch origin pull/20/head && git checkout e2011bd
npm ci && npm run build && npm pack
```

Then, in `feat/notation`, run `npm install --no-save` with the file that it made. With it, the 77 tests of the branch passed on 2027-01-02.

## What the notation needs from the engine

These are the needs, and not the way that version 2 would have answered them. The next version can have a better one.

1. **One function rolls the whole formula.** The notation has rules that the tree of the engine does not say, so its formula is one call, and the function is the roller (DT59 in the branch). The engine gives the dice, the limits, the names and the tables. Version 2 has this.
2. **A function asks what a name is:** a number, or the text and the notation of a saved formula, with nothing rolled. It was `ctx.resolve(name)`, in the pull request. The record of the roll has to say which names were asked for, so that an edit sees when one changed.
3. **A package has error codes of its own**, with their types, as in `diceranto/spaceBeforeAlias`. This notation has about a hundred. It was in the pull request too.
4. **A formula can say that it takes nothing beside it without parentheses.** It is `closed`, in diceglot 2.6.0. Without it, `1d20 vs 15` and a new `1d4` are read as `1d20 vs 15+1d4`.
5. **A list of parts works when one call reads the whole sum.** It does since diceglot 2.5.2.

With a new engine, look at these too. They are limits that the notation took from version 2, and the page `docs/engine.md` of the branch explains them:

- A function reaches only the tables and the names that are written in its formula. So a saved formula with a table, or of another notation, is rolled by the engine: it gives a total and not a set of dice, and `attack.damage` of it is an error.
- The result has no place for a check, for symbols with a total, or for lines. They are notes and lists.
- The dice are together after the formula, and not beside each term.
- In an edit, a part whose text changed throws its dice again, and so do the parts after it. A new part beside a formula with a table throws all of the dice again.
- `preview` does not say how many dice a new part has.

## What is left to do

**First, and it needs no engine:**

- In `main`, `attack + attack`, where `attack` is a saved formula of the program, rolls twice. [The semantics](../spec/semantics.md) say that it is the error `definitionUsedTwice`. The first commit of the branch, `45725dd`, corrects it and can be merged alone.
- Look again at the decisions DT50 to DT58 in [Decisions](decisions.md), and at DT59 to DT63 in the branch. They were made while the code was written.

**To join the engine:**

- Choose between the branch and a new start, when the next version of diceglot has its final API. The reader, the checker and the roller do not know the engine, so they stay in both cases. Only `src/notation.ts` of the branch imports it.
- Correct the version of diceglot in `package.json`, in the lock file, in the changelog and in `docs/engine.md`.
- Publish `0.1.0-alpha.2`. It is the first version with the roller, and the first that the workflow `publish.yml` publishes: the alpha before it was published by hand.
- Put the notation in the playground of diceglot.

**After that:**

- Help for editors, `complete` and `describe`, with a first adapter. [The design](reader.md#help-for-an-editor) is written, and no code is.
- The 24 functions of [the second stage](../spec/functions.md#after-the-core). They are read, and give `functionNotHere`.
- [The functions that a program adds](../spec/functions.md#functions-of-a-program). They are not rolled yet, and the package with the rules of games (DT31) needs them.
- The examples as data, for a second reader, as [the specification](../spec/README.md#to-conform) promises.
- A guide of the syntax on the site, for who only wants to roll.
- The mean of formulas such as `4d6kh3`, which needs the chances of each total (DT47). It is out of this version, with decks of cards and a memory between rolls.
