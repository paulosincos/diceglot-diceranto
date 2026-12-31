# Decisions

Each decision has an id, `DT<n>`, that is never used again. Changing one is a new decision that names the old id.

| Id | Decision | Why |
| --- | --- | --- |
| DT1 | `x = ...` rolls once, and `x() = ...` rolls at each use | The parentheses show that something runs, as in a call |
| DT2 | The parentheses of a definition are optional when a statement uses it once, and required when it uses it twice or more | `attack + 2` is short, and `damage + damage` could be two rolls or one doubled |
| DT3 | Every operation has a full name, and the common ones have an alias | The short form is for who knows it, and the full one for who reads it |
| DT4 | `[ ]` joins dice in a set, and `( )` separates results | `2d6` is `[1d6, 1d6]`, so `[2d6, 1d8]kh` chooses a die, and `(2d6, 1d8)kh` a total |
| DT5 | The unnamed arguments of a call make a collection, and every other one has a name | `keepHighest(4d6, 3)` does not say whether the 3 is an amount or a piece |
| DT6 | A function with more than one set takes the main one unnamed, and the others by name | `wild(1d8!, wild: 1d6!)` can be read without the manual |
| DT7 | A comparison is of the total, and `c` counts | It is what the sign means in mathematics |
| DT8 | `>` leaves the number out, and `>=` has it | The same |
| DT9 | An operation acts only on the dice that the ones before it left | It is what reading from left to right says |
| DT10 | A calculation with results runs once for each line, and rolls its dice again in each one | Three attacks with a bonus of `1d4` roll three bonuses; a variable gives the other option |
| DT11 | Two lists go in pairs, and different sizes are an error | All the combinations would multiply the results with no warning |
| DT12 | A loose word in the faces of a die is a text | `d[yes, no]` is the common case |
| DT13 | A comma glued between two numbers is refused in calls, sets, groups and cases | It is a decimal comma in many languages |
| DT14 | A condition is glued to its alias, and a space there is refused | A space would change the roll with no warning |
| DT15 | Every statement but the last is a declaration | A roll that is lost is a mistake |
| DT16 | Upper and lower case are the same, also in declared names | Phones write the first letter in upper case |
| DT17 | Halves are rounded up, also below 0: `round(-2.5)` is -2 | It is what diceglot does today |
| DT18 | A symbol is worth 0 in a sum, and is counted apart | A roll can have numbers and symbols, and none is lost |
| DT19 | The grammar is a PEG, in the specification, and the tests run it on every example | A grammar that is only prose is not checked by anything |
| DT20 | The whole grammar is defined from the start, and the functions come in stages | A formula of a later stage is refused by name, and never read as something else |
| DT21 | No function, alias or page has the name of a product or of a game of a company | The specification is independent of them |
