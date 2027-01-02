# Decisions

Each decision has an id, `DT<n>`, that is never used again. Changing one is a new decision that names the old id.

| Id | Decision | Why |
| --- | --- | --- |
| DT1 | `x = ...` rolls once, and `x() = ...` rolls at each use | The parentheses show that something runs, as in a call |
| DT2 | The parentheses of a definition are optional when a statement uses it once, and required when it uses it twice or more | `attack + 2` is short, and `damage + damage` could be two rolls or one doubled |
| DT3 | Every operation has a full name, and the common ones have an alias | The short form is for who knows it, and the full one for who reads it |
| DT4 | `[ ]` joins dice in a set, and `( )` separates results | `2d6` is `[1d6, 1d6]`, so `[2d6, 1d8]kh` chooses a die, and `(2d6, 1d8)kh` a total |
| DT5 | The unnamed arguments of a call make a collection, and every other one has a name | `keepHighest(4d6, 3)` does not say whether the 3 is an amount or a piece |
| DT6 | A function with more than one set takes the main one unnamed, and the others by name | `wins(3d6, against: 2d6)` can be read without the manual |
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
| DT22 | Explosions and new rolls go in rounds, and not one die to its end | It is how dice are rolled at a table, and it can be asked of a person with real dice |
| DT23 | `until`, explosions and new rolls stop with an error after 1000 tries | With 100, `until(1d100, on: 1)` would fail in 37% of the rolls; with 1000, in 0.004% |
| DT24 | A result with symbols and numbers shows both | A star next to a total of 3 should not be hidden |
| DT25 | A number remembers its dice, and only `sum` forgets them | A natural 20 has to be found after the bonus was added |
| DT26 | In `max`, `min` and the others that sum up, a set that can have more than one die needs `[ ]` or `( )` | `2d6` is `[1d6, 1d6]`, so `max(4d6, 2d8)` could be the highest of six dice or of two totals |
| DT27 | A line of results goes in a function of dice as one piece, with its total | `keepHighest(3 # 4d6)` and `(3 # 4d6)kh1` have to be the same, and `[ ]` is what joins dice (DT4) |
| DT28 | Numbers are rounded to 10 places before they are compared or shown | `0.1 + 0.2 == 0.3` has to be true, and exact fractions do not hold a square root |
| DT29 | A count with failures can go below 0 | Nothing is lost, and `max(0, ...)` stops it |
| DT30 | A formula can declare the name of a function of the notation, and its own is used | A new function never breaks a formula that was saved before it |
| DT31 | The rules of one game are functions of a package, and not of the notation; `adv` and `dis` are general, and in the core | The rules of a game change on their own, and the specification should not follow them |
| DT32 | Only `;` ends a statement, and a line break is a space | The same formula works in one line or in many, and a long calculation can be broken anywhere |
| DT33 | Texts are compared with upper and lower case as the same | It follows DT16 |
| DT34 | The reader is made for an editor too: it goes on after an error, has places in the text as written, and gives the repair of each error | Changing a strict reader into a tolerant one later means writing it again |
| DT35 | The functions are one list of data, used by the reader, the errors, the completion and the tests | What is written twice stops being the same |
| DT36 | The help for editors is pure functions, with small adapters outside; it is born here, and goes to diceglot only after it works in a real editor | What enters the API of the engine is hard to change |
| DT37 | What the specification does not define is an error | An error can get a meaning in a minor version, and a wrong meaning cannot be taken back |
| DT38 | A name that holds results is a source of the widest region, also when it is read inside a branch | In `atk >= 15 ? atk : 0`, each line has to be compared with itself, and not open all the lines again |
| DT39 | Of the functions with the same name, the one of the formula comes first, then the one of the program, then the one of the notation | A new function of the notation never changes a saved formula (it widens DT30) |
| DT40 | A check in a calculation is an error, and only a condition uses it directly | `sum(3 # 1d20 + 5 vs 15)` could add the totals or count the hits |
| DT41 | `until` gives the value that passed, and `.tries` how many there were | It is what is wanted, and a list of 1000 tries does not fit in a result (it completes DT23) |
| DT42 | The aliases of letters are names in calls and in methods too | An alias is a second name of the same operation (DT3), and a variable cannot have one glued to it |
| DT43 | As a method, a condition takes all the unnamed arguments, and every parameter after it has a name | `6d10.count(8, 10)` has to be the same as `6d10c(8, 10)` |
| DT44 | `count` always has a condition, and `size` says how many there are | `6d10.count >= 8` was read as "are there 8 dice" |
| DT45 | `7-9` is refused as a case and after `in` | Books write ranges like that, and it would be -2 |
| DT46 | An operation of dice on a calculation, and a condition that no face can pass, are errors | `(2d20 + 5)kh1` and `3d6!56` did nothing, with no warning |
| DT47 | `.max`, `.min` and `.avg` answer only what needs no chances | The mean of `4d6kh3` needs the probabilities, which are out of this version |
| DT48 | The reserved words are the ones of today and a few of programming; a new word only means something in its place | A new reserved word would break the formulas that use it as a name |
| DT49 | The text is not changed before it is read; the signs of phones are in the grammar | The place of an error has to be right in the text as written, and quotes inside a text are part of it |
| DT50 | A label cannot be only spaces, and nothing unnamed comes after a named argument of a method | Both were read, and meant nothing that a person would want |
| DT51 | One die that comes from `at`, `first`, `last` or `each` has `.faces`, `.index` and `.label`, as in `map` | The size of the die that was chosen is a result in some games |
| DT52 | A repair is given only when it is surely right, and the checker says nothing about what it does not know | A wrong suggestion, or a right formula refused, costs more than a missing one |
| DT53 | The notation is Diceranto, and the repository and the npm package are `diceglot-diceranto` | It has the name of the other notations for diceglot. The specification does not depend on diceglot, and stays here while it is being written |
| DT54 | A random number becomes a face as in diceglot: `floor(random * n) + 1`, one number for each die, also with one face; weights are equal faces that repeat | The same random numbers have to give the same roll in any roller, and in the notations beside this one |
| DT55 | The dice that an operation adds go to the end of the set | It is the order in which they fall at a table, when they are rolled in rounds (DT22) |
| DT56 | `impossibleCondition` is only for what is written, and a calculated number that is too high passes nothing | `3d6!>=(1d8)` would fail in some rolls and not in others (it narrows DT46) |
| DT57 | Each piece that an operation goes through is a step, and a text that a formula makes has at most 1000 characters | Without it, a short formula could take many seconds, or all the memory |
| DT58 | The roller of this package does not know the engine: it asks for sides, and gives values | The engine can run it as the function of a call, and it can be tested alone, with dice that are given |
| DT59 | The notation for diceglot is in this package, and a formula is one call, whose function is the roller | The engine has the dice, the limits and the names, and this notation has rules that its tree does not say. One package has one version of the rules (it completes DT58) |
| DT60 | diceglot is a peer dependency, and only `src/notation.ts` imports it | The program and the notation have to use the same engine; the reader and the roller stay independent of it |
| DT61 | A saved formula with a table, or of another notation, is rolled by the engine, and gives totals with their dice | A function of the engine reaches only the tables and the names that are in its formula |
| DT62 | `engine.check` gives only the errors that are there with any names | It does not have the names, and the checker says nothing about what it does not know (DT52) |
| DT63 | For diceglot, a formula whose last operation is done after a sum takes nothing beside it without parentheses | In a list of parts, `1d20 vs 15` and `1d4` were read as `1d20 vs 15+1d4`, and `1d4` and `3 # 1d6` as `(1d4+3) # 1d6`: another formula, with no error |
