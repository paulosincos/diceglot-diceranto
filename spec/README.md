# The specification of Diceranto

**Status:** draft. Nothing here is stable until version 1.0.0.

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

A **roller** conforms when it is a reader and does what the semantics and the functions say. One that has only [the core](functions.md#the-core) conforms to the core: it reads everything, and says which function it does not have.

A program can add functions and names of its own, and cannot add aliases or change the meaning of anything here.

## Still open

- The order of the draws of an explosion: one die to its end and then the next, or a round of all of them at a time.
- What a program shows for the symbols of a roll that also has numbers.
- Decks of cards, probabilities, and a memory between rolls are out of this version.
