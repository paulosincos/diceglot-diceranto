# The specification of Diceranto

**Status:** alpha. Until version 1.0.0, any version can change it.

1. [Grammar](grammar.md): which texts are formulas, and how they are read.
2. [Semantics](semantics.md): what a formula does.
3. [Functions](functions.md): the operations, their aliases and their arguments.
4. [Errors](errors.md): what is refused, and what to write instead.

[Decisions](../docs/decisions.md) says why it is like this.

## The ideas behind it

1. The simple case is short and in one line: `4d6kh3`, `2d6 + 3`.
2. Every operation has a full name, and the common ones have an alias. Both do the same.
3. What can mean two things is an error with a suggestion.
4. A sign and a word have one meaning everywhere.
5. The long case is made of the same parts as the short one.

## To conform

A **reader** conforms when it reads every formula that the grammar reads, with the same structure, refuses every other text, and gives the codes of the errors.

A **roller** conforms when it is a reader and does what the semantics and the functions say. One that has only [the core](functions.md#the-core) conforms to the core: it reads everything, and says which function it does not have (`functionNotHere`), before anything rolls.

A program can add functions and names of its own, and cannot add aliases or change the meaning of anything else here.

The examples of these pages are the first test of a reader. The same cases as data, with the tree of each formula, the code and the place of each error, and the result of given dice, will come later, so that a second reader can use them.

## Versions

A formula can be saved for years, so from 1.0.0 on:

- **A major version** can change the result of a formula, or refuse one that was read.
- **A minor version** only gives a meaning to what was an error: a new function, a new parameter with a default, a new member, a new alias that could not be read before. A new word means something only in its place, and is never reserved.
- **A patch** corrects the text or the program, where they did not do what the specification says.

The order of the draws is part of the result. A program should save the version next to a formula.

## Still open

Nothing in the core. The names of [the second stage](functions.md#after-the-core) can still change.

Out of this version: decks of cards, probabilities, and a memory between rolls.
