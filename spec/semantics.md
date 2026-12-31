# Semantics

This page says what a formula does, once [the grammar](grammar.md) has read it.

In the tables with a column of dice, those are the numbers that fall, in the order of [the draws](#the-order-of-the-draws). The names in parentheses, as (`notWhole`), are the codes of [the errors](errors.md).

**What this page does not define is an error**, and never a choice of the program. An error can get a meaning later, and no saved formula breaks.

## Values

| Value | What it is |
| --- | --- |
| number | a real number; nothing is rounded unless a function rounds it |
| text | a sequence of characters |
| set | pieces in order; as a number, the sum of the pieces that are kept |
| results | a list of values, each one a **line**; a line can have a name |
| check | what `vs` gives: a total, a target, and whether it passed |
| definition | a calculation that was not rolled yet |
| nothing | what is missing, such as the first pair of a roll with no pairs |

A **piece** is a die, or a calculation that went into a set. It has a value, its faces when it is a die, its place in the set, labels, and marks: out, critical, fumble.

- **Conditions:** true is 1 and false is 0. A number is false when it is 0, and a check when it did not pass. A text, results or nothing are not conditions (`notACondition`).
- **Decimals:** a number is rounded to 10 places after the point before it is compared, rounded by a function, tested to be whole, or shown. So `0.1 + 0.2 == 0.3` is true.
- **Texts:** two texts are the same when they are the same as names are, so upper and lower case do not matter. A text in a calculation, or compared with a number, is an error (`textAsNumber`). In a template and in `note`, a number is written as a result shows it.
- **Nothing** can only be shown, or go to the left of `??`. Anywhere else it is an error (`nothingThere`).

### The dice behind a number

A number remembers the dice whose values make it: in `atk = 1d20crit20 + 5`, `atk.dice` is the set of them, and `atk.isCritical` asks whether one that is kept has the mark.

- Each die is there once, also in `atk + atk`.
- The dice of a condition, of an amount or of faces, and of a value that was not chosen, are not there. In `max(1d20, 1d8)` it is only the die that won.
- A comparison, `and`, `or`, `not` and `in` give a number with no dice. `count`, `size`, `all` and `any` keep the dice of the set, and a check has the ones of its total.
- `sum` gives a number that forgets its dice. A program still shows them, but the formula cannot ask for them.

### Notes

A number can carry notes, texts that go with it to the result and do not change the calculation. In a calculation they are all kept, in the order of the formula, and each one is there once. `.note` gives them as one text, with a comma between them, or nothing.

## Dice

- An amount and a number of faces are whole numbers (`notWhole`). The amount is 0 or more, and the faces 1 or more.
- A die of listed faces takes each one with the chance of its weight. A weight is a whole number, 0 or more, and one of them at least is above 0.
- The highest and the lowest face of a die are the ones of its numbers that can fall.
- A face that is a text is a **symbol**. It is worth 0 in a sum, and the result counts it apart. `sword*2` is the symbol twice, and `shield + sword` is both. As a condition, `"sword"` is true for a die that shows it at least once, so `count` counts dice, and not symbols.

`2d6` is the alias of `[1d6, 1d6]`.

## Sets and groups

**Square brackets join, and parentheses separate.**

| Formula | Dice | Result |
| --- | --- | --- |
| `[2d6, 1d8]kh` | 4, 2, 7 | 7, the highest of three dice |
| `(2d6, 1d8)kh` | 4, 2, 5 | 6, the highest of two totals |

What goes into a set:

| Formula | The pieces |
| --- | --- |
| `[2d6, 1d8]` | three dice |
| `[2d6!, 1d8]` | the dice, with the ones that the explosions added |
| `[2d6kh1, 1d8]` | only the dice that are kept go in |
| `[1d20 + 5, 1d20 + 3]` | a calculation is one piece, with its total |
| `[3 # 1d6, 1d8]` | the pieces of each line go in |

A group with one value and no name is only a pair of parentheses: `(4d6)kh3` is `4d6kh3`. A group with a name, or with two or more values, gives results.

A label belongs to the value right before it: in `1d20 + 5[magic]` it is of the 5, and `(1d20 + 5)[magic]` is of the total. A value can have several. A label of a set is of each of its pieces, and one of results is of each line.

A named line is read by its name: `r = (attack: 1d20 + 5, damage: 2d6 + 3)`, and then `r.attack`. Two lines cannot have the same name (`nameTwice`).

A set can be empty: its sum and its size are 0, `all` is 1 and `any` is 0, and `max`, `min`, `median`, `first`, `last` and `reduce` give nothing.

## Operations on a set

Operations act from left to right. Each one acts only on the pieces that the ones before it left, and the pieces that it adds are kept.

| Formula | Dice | Result |
| --- | --- | --- |
| `4d6kh3` | 3, 6, 1, 4 | 13 |
| `4d6dl1kh2` | 3, 6, 1, 4 | 10 |
| `4d6kh1!` | 3, 6, 1, 4, 2 | 8: only the 6 explodes |
| `3d6!` | 6, 2, 6, 6, 1, 4 | 25: two dice explode, then one of the new ones |
| `6d10c>=8f1` | 9, 1, 8, 3, 10, 1 | 1: three count, and two are failures |
| `3d10c>=8f1` | 9, 1, 1 | -1: it can go below 0, and `max(0, 3d10c>=8f1)` stops there |

- Between equal pieces, the first one that fell is kept, or dropped, first.
- A piece that is out stays in the result, marked.
- The dice that an operation adds go to the end of the set, in the order in which they fall. A new roll stays in the place of the old one.
- The values of an operation, as an amount or the number of a condition, are worked out once, before it acts. `highest` and `lowest` look at the pieces as they are then.
- On results, an operation of the ones [also for lines](functions.md#lists) acts on the lines, by their totals: `(4d6, 3d8)kh1`, `(3 # 1d20 + 5)c>=15`. It does not act inside each line. Every other one is an error (`onlyForDice`).
- Exploding and rolling again need dice: a set with a piece that is a calculation is an error (`onlyForDice`).
- An operation of dice on a calculation alone is an error, because it has nothing to choose from (`calculationAsDice`). `(2d20 + 5)kh1` would be the sum of both dice, and what was meant is `2d20kh1 + 5`.
- A condition that no face of the dice can pass is an error (`impossibleCondition`): `3d6!56` was meant as `3d6!(5, 6)`. This is for what is written in the formula: when a number that was calculated is too high, nothing passes.
- `highest` and `lowest` are also for lines, by their totals. `first` is only for dice, and `until` has none of the three (`onlyForDice`).

## Calculations

| Operator | What it does |
| --- | --- |
| `+` `-` `*` | as in mathematics |
| `/` | a division that is not rounded; by 0 it is an error |
| `%` | the rest of a division, with the sign of the divisor: `-7 % 3` is 2 |
| `^` | a power |
| `==` `!=` `>` `>=` `<` `<=` | compare two values, and give 1 or 0; between texts, only `==` and `!=` |
| `x in 2..5` | whether it is between them, both included, also when it is not whole |
| `x in (1, 3)` | whether it is one of them; on the right goes a range, a group or a name that holds results (`listAfterIn`) |
| `and` `or` `not` | give 1 or 0; the right side runs only when the left one does not decide |
| `a..b` | as a value, the whole numbers from `a` up to `b`, as results; backwards it is an error (`rangeBackwards`) |
| `a ? b : c` | only the branch that is chosen runs |
| `a ?? b` | `b` only when `a` is nothing |

A result that is not a finite number is an error (`notANumber`).

**A comparison is of the total.** `6d10 >= 8` gives 1 or 0. A program should show a hint to the form that counts dice, `6d10c>=8`.

### `vs`

`1d20 + 5 vs 15` gives a check:

| Member | What it is |
| --- | --- |
| `.total` `.target` | the two sides |
| `.passed` | 1 when it passed, and 0 when it did not |
| `.margin` | the total less the target; with `<` and `<=`, the target less the total |
| `.steps` | with `step n`, the margin divided by `n`, cut to a whole number; with no step, nothing |

With no sign, `vs` means `>=`, so an equal value passes. `1d100 vs <= 50` passes at 50 or below.

- As a condition, a check is whether it passed: `1d20 + 5 vs 15 ? 2d6 + 3 : 0`.
- In a calculation, a comparison or a sum it is an error (`checkAsNumber`), because it could be the total or a success. `.total` and `.passed` say which: `atk = 3 # 1d20 + 5 vs 15; sum(atk.passed)`.
- What only chooses a line, such as `adv`, `max` or `kh`, compares the totals, and gives the check that it chose.

### `switch`

The first case whose condition is true gives the value, and only that case runs. A case that is a text is true for the same text, and for dice that show that symbol.

- When every case is written as a text, the number goes on, with the text as a note. If no case is true, there is no note.
- When none is, the value of the case takes the place of the number, and `else` is required (`missingElse`).
- Both kinds in the same `switch` are an error (`mixedCases`).

| Formula | Dice | Result |
| --- | --- | --- |
| `2d6 switch { >= 10: "success", >= 7: "partial" }` | 5, 3 | 8, with the note "partial" |
| `1d6 switch { 1: 0, 2..5: 1, else: 2 }` | 6 | 2 |
| `res = 2d6 switch { >= 7: "hit", else: "miss" }; res.note == "hit" ? 1d8 : 0` | 5, 3, 6 | 6 |

## Declarations

| Formula | Dice | Result |
| --- | --- | --- |
| `x = 1d6; x + x` | 4 | 8 |
| `x() = 1d6; x() + x()` | 4, 2 | 6 |
| `x() = 1d6; x + 2` | 4 | 6 |
| `x() = 2d6; x.max` | none | 12 |

- `x = ...` runs once, at the declaration, and `x` is that value from then on. It cannot be called (`callOfValue`).
- `x() = ...` is a definition: it runs at each use. With parameters, `f(n) = ...`, it is a function.

**The parentheses of a definition with no parameters are optional when a statement uses it once.** When a statement can roll it twice or more, every use needs them, because `x + x` could be two rolls or one doubled.

- Only one branch of `? :` and of `switch` runs, so they are counted apart: `hit ? x : x + 5` is fine. The condition always runs, so `x > 3 ? x : 0` is two uses, and so is `x ?? x`.
- `x.max`, and giving `x` to a parameter that is not rolled before the call, are not uses.
- `3 # x` is one use, and rolls three times, as `3 # 1d6` does.

### Questions to a definition

`.max`, `.min` and `.avg` give the highest, the lowest and the mean total of a definition with no parameters, and roll nothing. On a value that was already rolled, they are an error (`questionToRolled`).

They answer only what can be known without the chances of each total, and are an error in the rest (`cannotAsk`):

| Question | It works with |
| --- | --- |
| `.max` `.min` | dice, `+`, `-`, `*` and `/` by a number, keeping and dropping, `atLeast`, `atMost` and `add` |
| `.avg` | the same, with no keeping, dropping, `atLeast` or `atMost` |

A variable that holds dice, used twice, is an error in them too: the two uses are the same die.

### Parameters

| Written | What it receives |
| --- | --- |
| `n` | a value, that is already rolled |
| `b()` | a definition, that the function rolls at each `b()` |
| `[dice]` | a set; the first one has all the unnamed arguments, and the others come by name |
| `n: 1` | the value 1, when the argument is left out; it is calculated at each call |

The sets come first. A function sees the names that were declared before it, and itself.

### Which name it is

1. A name is declared before it is used, and once in each formula, block or function (`declaredTwice`). One of an inner block or of a parameter hides the one outside.
2. **A name with no parenthesis** is looked for in the formula, and then in the program.
3. **A name with a parenthesis** is looked for in the formula, then in [the functions that the program adds](functions.md#functions-of-a-program), and then in the ones of the notation. So a new function of the notation never changes a formula that was saved before it.
4. `@name` and `@name(...)` are always the ones of the program, and `@"a name"` can have any character.
5. **After a dot** comes, in this order: the name of a line, when the value has lines with names; a member of the value; a function, with the value as its first argument.
6. **A path of the program:** in `hp.max`, the program is asked for the longest path that it knows, up to the first parenthesis, and what is left is as in rule 5. When it says that `hp` is a saved formula, `.max` is the question to a definition.

A saved formula of the program is as a definition with no parameters, `attack() = ...`, also when its name is a path: `hero.attack()` rolls it, `hero.attack.max` asks it something, and `attack + attack` is an error (`definitionUsedTwice`). A name with quotes has no parentheses, so what rolls it twice is a definition: `hit() = @"my attack"; hit() + hit()`. A table, `[[name]]`, is given by the program too: its cells are numbers, texts or formulas.

## Parallel lines

A calculation with results is done once for each line, and gives results.

A **region** is a part of a formula where lines are shared. The value of each statement is a region, and so are:

- each value of a set, of a group with two or more values, and of a call to a function that joins or sums up its arguments;
- each argument that the function itself rolls;
- the operand of an operation that acts on lines;
- each side of `#`, a block, and the body of a function;
- each part that may not run: a branch, a case, and the right side of `and`, `or` and `??`.

The **sources** of a region are the parts of it that give results. It is known from the text, before anything rolls:

- a group with a name or with two or more values, `#`, and `..`;
- a name whose value is results;
- an operation or a call that gives results from its arguments;
- a block, or a function of the formula, whose result is one of these.

What is only a condition is not a source: every condition of an alias, a call or a case, the right side of `in`, and the places of `slice`. `x in (1, 3)` asks one question, and does not open two lines.

**A name belongs to the widest region.** Reading a name rolls nothing, so when it is inside a part that may not run, it is a source of the region around that part. In the branches of `atk >= 15 ? atk : 0`, `atk` is the value of the current line.

To run a region:

1. The sources run first, from left to right.
2. With no source, the region runs once.
3. With sources, all of them have the same number of lines, or it is an error (`differentSizes`). The region runs once for each line, with the value of that line in the place of each source. All the rest of the region, dice included, runs again for each line.

| Formula | Dice | Result |
| --- | --- | --- |
| `(3 # 1d20) + 1d4` | 12, 4, 10, 1, 2, 3 | 13, 6, 13 |
| `1d4 + (3 # 1d20)` | 12, 4, 10, 1, 2, 3 | 13, 6, 13 |
| `b = 1d4; (3 # 1d20) + b` | 2, 12, 4, 10 | 14, 6, 12 |
| `max(3 # 1d20) + 1d4` | 12, 4, 10, 3 | 15 |
| `atk = 3 # 1d20 + 5; atk >= 15 ? 2d6 + 3 : 0` | 12, 4, 10, 3, 5, 1, 6 | 11, 0, 10 |
| `atk = 3 # 1d20crit20 + 5; atk >= 15 ? (atk.isCritical ? 4d6 : 2d6) + 3 : 0` | 20, 4, 10, 1, 2, 3, 4, 5, 6 | 13, 0, 14 |
| `atk = 3 # 1d20 + 5; dmg = 3 # 2d6; atk >= 15 ? dmg : 0` | 12, 4, 10, 3, 5, 1, 6, 2, 2 | 8, 0, 4 |
| `atk = 3 # 1d20; atk >= 10 and atk <= 15` | 12, 4, 18 | 1, 0, 0 |
| `atk = 3 # 1d20 + 5; sum(atk >= 15)` | 12, 4, 10 | 2 |
| `(1d6, 1d8) + (1, 2)` | 3, 5 | 4, 7 |

- **Results of a part that may not run** can be the whole value of a statement, as in `hit ? (a: 1d6, b: 1d8) : 0`. Inside a calculation they are an error (`lateResults`), because it is not known before rolling how many lines there will be.
- **Lines that have lines:** `2 # (attack: 1d20 + 5, damage: 2d6 + 3)` has two lines, each one with its attack and its damage, and a calculation goes on into them. `.attack` gives the attack of each of the two. Such a line has no total, so what needs one is an error (`lineWithLines`). Only `sum` adds them all.
- A member that is not of the results is asked of each line: `atk.passed`.

## Calls

What is unnamed in a call makes a collection, and [the kind of the function](functions.md#kinds) says what is done with it:

| Kind | What it does with the unnamed arguments | Formula |
| --- | --- | --- |
| of dice | joins them all in one set; each line of results goes in as one piece, with its total | `keepHighest(2d6, 1d8)` |
| that sums up | one value, from them all | `max(1d6, 1d8, 3)` |
| of one value | is called once for each, and gives results | `floor(7 / 2, 9 / 2)` |
| with places | each place has its meaning, and one too many is an error | `atan2(1, 2)` |

Every other argument has a name: `keepHighest(4d6, amount: 3)`.

- **Loose dice or a total.** `max(4d6, 2d8)` could be the highest of six dice or of two totals, so it is an error (`looseOrTotal`), as any set where more than one die can be kept is in a function that sums up, also when a variable holds it. The brackets say which one it is, as everywhere: `max([4d6, 2d8])` is the highest die, and `max((4d6, 2d8))` the highest total. The lines of `max(6 # 4d6kh3)` are totals already. Only `sum` takes them all, since both ways give the same.
- The same difference is in a function of dice: `keepHighest(3 # 4d6)` chooses a line, as `(3 # 4d6)kh1` does, and `keepHighest([3 # 4d6])` chooses a die of the twelve.
- **Conditions among dice.** In a function of dice, a condition with a sign, a word or a range needs no name, since it cannot be a die: `count(6d10, >= 8)`, `count(6d10, 8..10)`. A number, written or in a variable, does: `reroll(2d6, on: 1)` (`numberAmongDice`). A comparison is not a die either: `count(6d10 >= 8)` is an error (`comparisonAmongDice`).
- **Several conditions** go in parentheses, and any of them is enough: `count(6d10, on: (8, 10))`.
- **As a method,** the first set or value is before the dot, and the first of the other parameters needs no name: `4d6.keepHighest(3)`, `4d6.reroll(1, times: 2)`. When that one is a condition, it takes all the unnamed arguments, as the alias does: `6d10.count(8, 10)` is `6d10c(8, 10)`. All the others have a name, and nothing unnamed comes after one that has it.
- A method with nothing inside needs no parentheses: `4d6.distinct`.
- **A function of one value that has other parameters** takes one unnamed value, and more are an error (`secondValue`): in `round(7 / 3, 1)` the 1 could be a value or the digits. `round((a, b))` rounds both.
- **A function of the formula** is of dice when its first parameter is a set, of one value when it has one parameter, and with places in the rest. With no argument, one that has only defaults is called once.
- **What the function itself rolls** is a calculation or a definition. It has to give one value, and when it uses something that was rolled and has nothing left to roll, it is an error (`alreadyRolled`): `atk = 1d20 + 5; adv(atk)` would be the same number twice. This is also for the right side of `#`.

## The order of the draws

The same random numbers give the same result, so the order is part of the notation:

1. Statements run in their order, and a calculation from left to right. The sources of a region come before the rest of it.
2. In dice, the amount comes first, then the faces, and then each die.
3. An operation that rolls runs when its turn comes, after all the dice of the set before it.
4. What a call receives is worked out from left to right, but for what the function itself rolls.
5. An explosion, or a new roll, goes in rounds, as at a table: all the dice that pass roll one, in their order, and then the new ones that pass. The `limit` of a set is spent in this order.

### From a random number to a face

Each die uses one random number, from 0 up to 1, that is never 1. This is so also for a die with one face, and for each new roll.

- A die of `n` faces shows the face number `floor(random * n) + 1`.
- In a list, the faces are in the order of the formula, and each one is there as many times as its weight: `d[1, 2, 3:2]` is a die of the four faces 1, 2, 3 and 3. A range is each of its numbers.
- `dF` is `d[-1..1]`.
- A table is a die too, with the faces that the program says.

## Limits

A formula that passes one of these stops with an error (`limit`). It never goes on forever, and never gives a part of the result. A program can have lower ones.

| What | At most |
| --- | --- |
| dice in a formula, with the ones that are rolled again | 10000 |
| faces of a die, with their weights | 1000000000 |
| steps of a calculation: each operation, call and line, and each piece that an operation goes through | 100000 |
| characters of a text that the formula makes | 1000 |
| lines of a result, all levels together | 100 |
| tries of `until`, and of each die that explodes or rolls again | 1000 |
| levels of functions that call themselves | 100 |
| parts of a calculation inside of each other, with the ones of the functions that it calls | 500 |
| levels of parentheses, brackets and braces | 50 |
| characters | 1000 |

## The result

The last statement gives the result: a value, or results. A program shows the total, or the total of each line with its name, and the dice behind it, with labels, marks and notes.

- A check shows its total, whether it passed, and the margin.
- When symbols fell, it shows how many there are of each one, next to the total: `3, 1 star`. When no die or number of the formula gives a number, as in `3d[heads, tails]`, it shows only the symbols.
