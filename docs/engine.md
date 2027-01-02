# In the engine

`diceranto` is a notation for [diceglot](https://github.com/paulosincos/diceglot). Give it to an engine, alone or with others:

```ts
import { createEngine } from 'diceglot';
import { diceranto } from 'diceglot-diceranto';

const engine = createEngine({
  notation: diceranto,
  resolve: (name) => (name === 'str' ? 3 : name === 'attack' ? { formula: '1d20 + str', notation: 'diceranto' } : undefined),
});
engine.roll('attack + 2', { random: () => 0.5 }).total; // → 16
engine.roll('attack.max').total; // → 23
```

It needs diceglot 2.7.0 or later.

## How it works

A formula is one call of a function, and the function is [the roller](roller.md) of this package. The engine throws the dice, gives the names and rolls the tables. So the seeds, the real dice, the limits and the names that come later work as in any notation, and the same random numbers give the same roll as `roll` does.

## What the result has

| In the formula | In the result |
| --- | --- |
| a total | a number |
| `3 # 1d6`, `(attack: 1d20, damage: 2d6)` | a list, with the names as labels |
| only symbols | a tally |
| symbols with a total | a number, and the note `diceranto/symbols` |
| a check, as `1d20 + 5 vs 15` | its total, and the note `diceranto/checkPassed` or `diceranto/checkFailed`, with `total`, `operator`, `target`, `margin` and `steps` |
| `note(...)` | the note `diceranto/note` |
| no line, as `0 # 1d6` | an empty text |
| a last comment, `// stealth` | `comment` |

A die that is not in a line that is kept is shown as dropped. The dice are together after the formula, and not beside each term.

## Errors

An error is a `DiceError`. Its code is the one of [the errors](../spec/errors.md) after `diceranto/`, as in `diceranto/spaceBeforeAlias`. Its `vars` have the values of the error, its place (`start` and `end`), and `write`: the formula with each repair made.

- `engine.check` does not know the names of the program, so it gives only the errors that are there with any names. `attack + attack` is an error only when it rolls. The `check` of this package takes the names, and finds it before.
- The place is in the formula that was read. In an error inside a saved formula, it is where the name is used.

## Tables and other notations

The engine gives a function only the tables and the names that are in the formula. So a saved formula that has a table, or that is of another notation, is rolled by the engine, at any depth. This has three limits:

- **A part of it has to have a name first.** `attack.damage`, where `attack` has a table, is the error `diceranto/savedInPath`. Write `x = attack; x.damage`.
- **What it gives is a total with its dice, and not a set of dice.** `loot.kh1` is an error, as it is for any calculation.
- **At most 10 can be one inside the other**, as in any notation of the engine. More is the error `namesTooDeep`, and one that is inside itself is `selfRef`. The saved formulas that the roller rolls by itself have only [its own limit](../spec/semantics.md#limits), and there the two are `diceranto/limit`.

A cell of a table is rolled when it is a formula and the program has all of its names. If not, it is a text: `gold`, `2d6 goblins`.

## A list of parts

For `edit`, a formula of this notation is one part, and not one for each term of its sum.

- **A number of the program can change**, and the dice stay.
- **A part that is added at the end** rolls its own dice, and the ones before it stay. This is not so for a formula with a table: all its dice are thrown again.
- **A part whose text changed** throws its dice again, and so do the parts after it.
- **A part with something that is done after a sum**, as `vs`, `>`, `? :`, `??` or `#`, goes in parentheses. With `3 # 1d6` and `1d4` the formula is `(3 # 1d6)+1d4`. A check beside another part is the error `diceranto/checkAsNumber`: to add a die to the total of a check, change the text of the part.
- **`preview`** says `unknown: true` for a part that will be rolled, and does not say how many dice it has.

## What it does not do yet

- **The average** answers what `.avg` does. The mean of `4d6kh3` needs the chances of each total ([DT47](decisions.md)).
