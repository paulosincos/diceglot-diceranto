# Semantics

This page says what a formula does, once [the grammar](grammar.md) has read it.

In the tables with a column of dice, those are the numbers that fall, in the order of [the draws](#the-order-of-the-draws).

## Values

| Value | What it is |
| --- | --- |
| number | a real number; nothing is rounded unless a function rounds it |
| text | a sequence of characters |
| set | pieces in order; as a number, the sum of the pieces that are kept |
| results | a list of values, each one a **line**; a line can have a name |
| check | what `vs` gives: a total, and whether it passed |
| definition | a calculation that was not rolled yet |
| nothing | what is missing, such as the first pair of a roll with no pairs |

A **piece** is a die, or a calculation that went into a set. It has a value, its faces when it is a die, its place in the set, a label, and marks: out, critical, fumble.

- True is 1 and false is 0. As a condition, 0 is false and any other number is true.
- A text or nothing in a calculation is an error. `??` gives a value in the place of nothing.
- A number remembers the dice that it came from: in `atk = 1d20crit20 + 5`, `atk.dice` is the set of them, and `atk.isCritical` asks whether one that is kept has the mark. Only `sum` gives a number that forgets them.
- **Decimals:** a number is rounded to 10 places after the point before it is compared, rounded by a function, tested to be whole, or shown. So `0.1 + 0.2 == 0.3` is true.
- A number can carry a **note**, a text that goes with it to the result and does not change the calculation.

## Dice

- An amount and a number of faces are whole numbers. The amount is 0 or more, and the faces 1 or more. Anything else is an error, and nothing is rounded for you.
- A die of listed faces takes each one with the chance of its weight. A weight is a whole number, 0 or more, and one of them at least is above 0.
- A face that is a text is a **symbol**. It is worth 0 in a sum, and the result counts it apart. `sword*2` is the symbol twice, and `shield + sword` is both.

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

A label belongs to the value right before it: in `1d20 + 5[magic]` it is of the 5, and `(1d20 + 5)[magic]` is of the total.

A named line is read by its name: `r = (attack: 1d20 + 5, damage: 2d6 + 3)`, and then `r.attack`.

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
- On results, an alias or a method of [the ones for lists](functions.md#lists) acts on the lines, by their totals: `(4d6, 3d8)kh1`, `(3 # 1d20 + 5)c>=15`. It does not act inside each line.
- Exploding, rolling again and changing dice are only for sets. On results they are an error.

## Calculations

| Operator | What it does |
| --- | --- |
| `+` `-` `*` | as in mathematics |
| `/` | a division that is not rounded; by 0 it is an error |
| `%` | the rest of a division, with the sign of the divisor: `-7 % 3` is 2 |
| `^` | a power |
| `==` `!=` `>` `>=` `<` `<=` | compare two values, and give 1 or 0; `==` and `!=` also compare texts, where upper and lower case are the same |
| `in` | whether a value is in a range or in a group: `x in 2..5`, `x in (1, 3)` |
| `and` `or` `not` | give 1 or 0; the right side runs only when the left one does not decide |
| `a..b` | the whole numbers from `a` to `b`, as results |
| `a ? b : c` | only the branch that is chosen runs |
| `a ?? b` | `b` only when `a` is nothing |

**A comparison is of the total.** `6d10 >= 8` gives 1 or 0. A program should show a hint to the form that counts dice, `6d10c>=8`.

### `vs`

`1d20 + 5 vs 15` gives a check:

| Member | What it is |
| --- | --- |
| `.total` | the total of the left side |
| `.passed` | 1 when it passed, and 0 when it did not |
| `.margin` | how much is left: above the target, or below it with `<` and `<=`; negative when it failed |
| `.steps` | with `step n`, the margin divided by `n`, cut to a whole number |

With no sign, `vs` means `>=`, so an equal value passes. `1d100 vs <= 50` passes at 50 or below. In a calculation a check is its total, and as a condition it is whether it passed.

### `switch`

The first case whose condition is true gives the value, and only that case runs.

- When every case is a text, the number goes on, with the text as its note. If no case is true, there is no note.
- When no case is a text, the value of the case takes the place of the number, and `else` is required.
- Texts and other values in the same `switch` are an error.

| Formula | Dice | Result |
| --- | --- | --- |
| `2d6 switch { >= 10: "success", >= 7: "partial" }` | 5, 3 | 8, with the note "partial" |
| `1d6 switch { 1: 0, 2..5: 1, else: 2 }` | 6 | 2 |

## Declarations

| Formula | Dice | Result |
| --- | --- | --- |
| `x = 1d6; x + x` | 4 | 8 |
| `x() = 1d6; x() + x()` | 4, 2 | 6 |
| `x() = 1d6; x + 2` | 4 | 6 |
| `x() = 2d6; x.max` | none | 12 |

- `x = ...` runs once, at the declaration, and `x` is that value from then on.
- `x() = ...` is a definition: it runs at each use. With parameters, `f(n) = ...`, it is a function.
- `.max`, `.min` and `.avg` ask a definition for its highest, lowest and mean total, and roll nothing. On a value that was already rolled, they are an error.

**The parentheses of a definition with no parameters are optional when a statement uses it once.** When a statement can roll it twice or more, every use needs them, because `x + x` could be two rolls or one doubled.

- Only one branch of `? :` and of `switch` runs, so they are counted apart: `hit ? x : x + 5` is fine. The condition always runs, so `x > 3 ? x : 0` is two uses, and so is `x ?? x`.
- `x.max`, and giving `x` to a parameter that is not rolled before the call, are not uses.
- `3 # x` is one use, and rolls three times, as `3 # 1d6` does.

### Parameters

| Written | What it receives |
| --- | --- |
| `n` | a value, that is already rolled |
| `b()` | a definition, that the function rolls at each `b()` |
| `[dice]` | a set, with all the unnamed arguments; the next ones come by name |
| `n: 1` | the value 1, when the argument is left out |

A function sees the names that were declared before it, and itself. A function that calls itself has a [limit](#limits) of levels.

### Which name it is

1. A name is declared before it is used, and once in each formula, block or function. One of an inner block or of a parameter hides the one outside.
2. A name with no parenthesis after it is looked for in the formula, and then in the program.
3. A name with a parenthesis is looked for in the formula, then in [the functions](functions.md) of the notation, and then in the ones that [the program adds](functions.md#functions-of-a-program). So a formula can declare the name of a function of the notation, and a new function does not change the formulas that already use its name. A program can show a warning.
4. `@name` is always the one of the program, and `@"a name"` can have any character.
5. When the name is of the program, the whole path is: in `hp.max`, the program is asked for `hp.max`. When it says that `hp` is a saved formula, `.max` is the question to a definition.

A saved formula of the program is as a definition, `attack() = ...`. A table, `[[name]]`, is given by the program too: its cells are numbers, texts or formulas.

## Parallel lines

A calculation with results is done once for each line, and gives results.

A **region** is a part of a formula where lines are shared. The value of each statement is a region, and so are:

- each value of a set, of a group with two or more values, and of a call to a function that joins or sums up its arguments;
- the operand of an alias or of a method for lists;
- each side of `#`, a block, and the body of a function;
- each part that may not run: a branch, a case, and the right side of `and`, `or` and `??`.

To run a region:

1. Its **sources** are the parts that give results: a group with two or more values, `#`, `..`, a name whose value is results, and a call that gives results. This is known before anything rolls. They run first, from left to right.
2. With no source, the region runs once.
3. With sources, all of them have the same number of lines, or it is an error. The region runs once for each line, with the value of that line in the place of each source. All the rest of the region, dice included, runs again for each line.

What is only a condition is not a source: the right side of `in`, a range in a case, and the places of `slice`. `x in (1, 3)` asks one question, and does not open two lines.

A member that is not [for lists](functions.md#lists) is asked of each line: `atk.passed`. In `2 # (attack: 1d20 + 5, damage: 2d6 + 3)`, `.attack` gives the attack of each of the two lines.

A region that gives results inside a line makes a line that has lines. Calculations go on into them in the same way.

| Formula | Dice | Result |
| --- | --- | --- |
| `(3 # 1d20) + 1d4` | 12, 4, 10, 1, 2, 3 | 13, 6, 13 |
| `1d4 + (3 # 1d20)` | 12, 4, 10, 1, 2, 3 | 13, 6, 13 |
| `b = 1d4; (3 # 1d20) + b` | 2, 12, 4, 10 | 14, 6, 12 |
| `max(3 # 1d20) + 1d4` | 12, 4, 10, 3 | 15 |
| `atk = 3 # 1d20 + 5; atk >= 15 ? 2d6 + 3 : 0` | 12, 4, 10, 3, 5, 1, 6 | 11, 0, 10 |
| `atk = 3 # 1d20 + 5; sum(atk >= 15)` | 12, 4, 10 | 2 |
| `(1d6, 1d8) + (1, 2)` | 3, 5 | 4, 7 |

`2 # (attack: 1d20 + 5, damage: 2d6 + 3)` has two lines, each one with its attack and its damage.

## Calls

What is unnamed in a call makes a collection, and the kind of the function says what is done with it:

| Kind | What it does with the unnamed arguments | Formula |
| --- | --- | --- |
| of dice | joins them all in one set; each line of results goes in as one piece, with its total | `keepHighest(2d6, 1d8)` |
| that sums up | one value, from them all | `max(1d6, 1d8, 3)` |
| of one value | is called once for each, and gives results | `floor(7 / 2, 9 / 2)` |
| with places | each place has its meaning, and one too many is an error | `atan2(1, 2)` |

- **Loose dice or a total.** `max(4d6, 2d8)` could be the highest of six dice or of two totals, so it is an error, as any set that can have more than one die is in a function that sums up. The brackets say which one it is, as everywhere: `max([4d6, 2d8])` is the highest die, and `max((4d6, 2d8))` the highest total. The lines of `max(6 # 4d6kh3)` are totals already. Only `sum` takes them all, since both ways give the same.
- The same difference is in a function of dice: `keepHighest(3 # 4d6)` chooses a line, as `(3 # 4d6)kh1` does, and `keepHighest([3 # 4d6])` chooses a die of the twelve.
- Every other argument has a name. In a function of dice, a condition with a sign or a word can go without one, since it cannot be a die: `count(6d10, >= 8)`. A number alone cannot: `reroll(2d6, on: 1)`.
- A function with more than one set takes the main one unnamed, and the others by name: `wins(3d6, against: 2d6)`.
- As a method, the first set or value is before the dot. The arguments inside go to the other parameters in their order, and the names are optional: `4d6.reroll(1, times: 2)`.
- A method with nothing inside needs no parentheses: `4d6.distinct`.
- A function of the formula with one parameter is of one value, one whose first parameter is `[dice]` is of dice, and any other has places.
- An argument for a parameter that is not rolled before the call is a calculation or a definition. A value that was already rolled is an error there, since it cannot roll again.

## The order of the draws

The same random numbers give the same result, so the order is part of the notation:

1. Statements run in their order, and a calculation from left to right. The sources of a region come before the rest of it.
2. In dice, the amount comes first, then the faces, and then each die.
3. An operation that rolls runs when its turn comes, after all the dice of the set before it.
4. An explosion, or a new roll, goes in rounds, as at a table: all the dice that pass roll one, in their order, and then the new ones that pass. The `limit` of a set is spent in this order.

## Limits

A reader stops with an error, and never goes on forever or gives a part of the result, when a formula passes one of these. A program can have lower ones.

| What | At most |
| --- | --- |
| lines of a result, all levels together | 100 |
| tries of `until`, and of each die that explodes or rolls again | 1000 |
| levels of functions that call themselves | 100 |

The tries of `until` are a list that can be longer than a result while it is only asked, as in `until(1d100, on: 1).count`.

A program also limits the number of dice of a formula and its length.

## The result

The last statement gives the result: a value, or results. A program shows the total, or the total of each line with its name, and the dice behind it, with labels, marks and notes.

When symbols fell, it shows how many there are of each one, next to the total: `3, 1 star`. When no die or number of the formula gives a number, as in `3d[heads, tails]`, it shows only the symbols.
