# The design of the reader

The reading, the errors and the list of functions are done, in `src/`. [The roller](roller.md) has its own page. The help for an editor is still a plan. The reader serves two: the engine, that needs a correct formula, and an editor, that needs help while the formula is still half written. So it is made for both from the start.

## One reading, two uses

| | For the engine | For an editor |
| --- | --- | --- |
| Input | a whole formula | any text, and where the cursor is |
| A mistake | stops at the first error | goes on after it, and gives them all |
| Output | the tree | the tree with holes, the errors, and what fits at the cursor |

It remembers what it read in each place, and stops at the limits of characters and of levels before it goes too deep.

There is one reader. The strict use is the same reading, that fails when there is an error. A formula has the same tree in both.

The errors by the meaning come after the reading, from the tree. The checker works out the shape of each part, such as a number, a set of dice or results. When it does not know, it says nothing: a formula that is right is never refused.

## What the reader gives

- **Places.** Every node and every error has `start` and `end`, in the text as it was written. They count as the strings of JavaScript do.
- **Holes.** A part that is missing is a node of the type `missing`, with the place where it goes. `keepHighest(4d6, ` is a call with one argument and a hole.
- **Errors with a repair.** An error has its code, its place, its values, and the changes that fix it, each one as a place and a new text. When there are two ways, as in `damage + damage`, it has both, and never chooses one. When no change is surely right, it has none: a wrong suggestion is worse than no suggestion.

## One list of functions

The functions are data: the name, the aliases, the kind, the parameters with their names and defaults, and the stage. The reader, the errors, the completion and the tests against [the tables of the specification](../spec/functions.md) use this one list. A program describes the functions that it adds in the same way, so they are completed too.

## Help for an editor

Pure functions, that know nothing of any editor, and that do not roll or wait for anything:

| Function | What it gives |
| --- | --- |
| `complete({ text, cursor, names })` | what fits at the cursor, and which part of the text it takes the place of |
| `describe({ text, cursor, names })` | the call around the cursor and its current parameter, or what the word there is |
| `check(text, names)` | the errors, with their repairs. It is done |

```ts
interface Completion {
  /** The part of the text that an item takes the place of. */
  from: number;
  to: number;
  items: CompletionItem[];
}

interface CompletionItem {
  /** The text to write. */
  insert: string;
  /** Where the cursor goes in it. The end when absent. */
  cursor?: number;
  kind: 'alias' | 'function' | 'method' | 'parameter' | 'condition' | 'keyword' | 'variable' | 'formula' | 'table';
  /** The name to show and to look for: `keepHighest`, for the alias `kh`. */
  name: string;
}
```

- An item has names, and no sentence: the program has the texts in its language. The package has the English ones apart.
- `names` are the variables, the saved formulas and the tables of the program. The ones that the formula declares come from the formula.
- The same text, cursor and names always give the same items, in the same order.

## Adapters

An adapter turns these answers into the ones of an editor, and has no rule of the notation. It is outside of the reader. The first one is for a real editor, to test the design before it is promised to anyone.

## Later, in diceglot

The three functions say nothing that is only of this notation. After they work here with an editor, their form can become an optional part of a notation in [diceglot](https://github.com/paulosincos/diceglot), so that every notation can have it. Nothing changes there until then.
