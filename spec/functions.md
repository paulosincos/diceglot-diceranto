# Functions

How a call works is in [Semantics](semantics.md#calls).

In the column of the function, `[dice]` is the set, `x` a value, `x...` any number of values, and `body()` something that the function itself rolls. `name: 1` has a default, and `name?` can be left out. As a method, the first parameter is before the dot, the second needs no name, and the others do.

The functions come in two stages: [the core](#the-core) is the first version, and [the others](#after-the-core) come later. The names of the second stage can still change.

## Aliases

| Alias | Function |
| --- | --- |
| `kh` `k` | `keepHighest` |
| `kl` | `keepLowest` |
| `km` | `keepMiddle` |
| `k` with a comparison | `keep` |
| `dh` | `dropHighest` |
| `dl` | `dropLowest` |
| `!` | `explode` |
| `!!` | `compound` |
| `!p` | `penetrate` |
| `!!p` | `compoundPenetrate` |
| `r` | `reroll` |
| `u` | `rerollRepeated` |
| `o` after one of the six above that roll | the same, once: `explodeOnce`, `rerollOnce` |
| `mi` | `atLeast` |
| `ma` | `atMost` |
| `c` | `count` |
| `f` after `c` | the `fail` of `count` |
| `crit` | `critical` |
| `fumble` | `fumble` |
| `sa` | `sortUp` |
| `sd` | `sortDown` |
| `#` | `repeat` |

The aliases of letters are names too, in calls and in methods: `kh(2d20)`, `p.kh(1)`. There `k` is only `keep`, and `f` and `o` do not exist alone.

`d` and `cs` are not aliases, because they mean different things in different notations. A new alias is possible only when no formula could be read with it before.

## Kinds

[Semantics](semantics.md#calls) says what each kind does with its unnamed arguments.

| Kind | Functions |
| --- | --- |
| of dice | `keepHighest` `keepLowest` `keepMiddle` `keep` `dropHighest` `dropLowest` `drop` `explode` `compound` `penetrate` `compoundPenetrate` `reroll` `rerollRepeated` `atLeast` `atMost` `add` `replace` `map` `count` `size` `all` `any` `critical` `fumble` `sortUp` `sortDown` `each` `at` `first` `last` `slice` `reverse` `except` `reduce` `pick` `farthest` `whileEqual` `openEnded` `score` `digits` `wins` `sets` `runs` `groups` `inSets` `mark` `matches` `distinct` `tally` `cancel` `only` |
| that sums up | `sum` `max` `min` `median` `hypot` `labels` |
| of one value | `adv` `dis` `note` `floor` `ceil` `trunc` `round` `abs` `sign` `sqrt` `cbrt` `exp` `log` `log2` `log10` `sin` `cos` `tan` `asin` `acos` `atan` `step` `roundRandom` `chance` |
| with places | `repeat` `until` `pow` `atan2` `row` `col` `cell` |

## The core

### Choose dice

| Function | What it does | Formula |
| --- | --- | --- |
| `keepHighest([dice], amount: 1)` | keeps the highest | `keepHighest(4d6, amount: 3)` `4d6.keepHighest(3)` `4d6kh3` |
| `keepLowest([dice], amount: 1)` | keeps the lowest | `2d20kl` |
| `keepMiddle([dice], amount: 1)` | keeps the ones in the middle; when it cannot be even, one more is dropped above | `3d20km` |
| `keep([dice], on)` | keeps the ones that pass a condition; a number alone is an error, since it could be an amount | `keep(4d6, > 3)` `4d6k>3` `4d6.keep(== 3)` |
| `dropHighest([dice], amount: 1)` | drops the highest | `4d6dh` |
| `dropLowest([dice], amount: 1)` | drops the lowest | `4d6dl1` |
| `drop([dice], on)` | drops the ones that pass a condition; a number alone is an error too | `4d6.drop(< 2)` |

An amount above the number of dice keeps, or drops, them all.

### Roll more dice

| Function | What it does | Formula |
| --- | --- | --- |
| `explode([dice], on: highest face, times?, limit?, penetrate: 0, into()?)` | each die that passes rolls one more, which can explode too | `3d6!` `3d6!>=5` `2d8.explode(8, limit: 1)` `1d6.explode(into: d8)` |
| `compound([dice], ...)` | the same, and the new dice add to the first | `3d6!!` |
| `penetrate([dice], ...)` | the same as `explode`, and each new die is worth 1 less | `3d6!p` |
| `compoundPenetrate([dice], ...)` | both | `3d6!!p` |
| `reroll([dice], on: lowest face, times?, limit?)` | each die that passes rolls again, and the new value takes its place | `2d6r1` `4d6r(1, 2)` `reroll(4d6, 2d8, on: 1, times: 2)` |
| `rerollRepeated([dice], on?)` | rolls the repeated ones again, until all are different; the first of the equal ones stays | `4d6u` `4d6.rerollRepeated(1..3)` |

- With no condition, `explode` needs a face with a number above 0, so a die of symbols needs the condition: `3d[star, 0]!("star")`.
- `times` is for each die, and `limit` for the whole set. An explosion counts for the die that started it.
- What `into` rolls has to be dice (`onlyForDice`). They can explode too, and are worth 1 less with `penetrate`.
- With no condition, `reroll` needs a face with a number (`impossibleCondition`).
- The condition of a new die is tested with the number that fell, before it loses anything by `penetrate`.
- Each function has its form with `Once` at the end, which is `times: 1`: `explodeOnce`, `compoundOnce`, `penetrateOnce`, `compoundPenetrateOnce`, `rerollOnce`, `rerollRepeatedOnce`.

### Change dice

| Function | What it does | Formula |
| --- | --- | --- |
| `atLeast([dice], value)` | a die below the value is worth the value | `4d6mi2` |
| `atMost([dice], value)` | a die above the value is worth the value | `4d6ma5` |
| `add([dice], value)` | adds to each die | `5d6.add(1)` `add(5d6, value: -1)` |
| `replace([dice], on, to)` | changes the ones that pass a condition | `4d6.replace(1, to: 6)` |
| `map([dice], change)` | changes each die with a function | `4d6.map(x => min(x + 1, 6))` `4d6.map(x => x == x.faces ? x * 2 : x)` |

Inside `map`, a die is its value, and has `.faces` (how many it has), `.index` (its place among the ones that are kept, from 1) and `.label` (or nothing). One die that comes from `at`, `first`, `last` or `each` has them too: `p = [d6, d8, d10]sd; p.at(3).faces`.

### Count and mark

| Function | What it does | Formula |
| --- | --- | --- |
| `count([dice], on, fail?)` | how many pass, less the ones that pass `fail` | `6d10c>=8f1` `count(6d10, >= 8, fail: 1)` `6d10.count(8, 10)` |
| `size([dice])` | how many are kept | `(4d6k>3).size` |
| `all([dice], on)` `any([dice], on)` | 1 when all of them pass, or when one does | `4d6.all(>= 3)` `4d6.any(6)` |
| `critical([dice], on)` `fumble([dice], on)` | marks dice, and changes no value | `1d20crit>=19` `1d20fumble1` |
| `sortUp([dice])` `sortDown([dice])` | puts them in order | `4d6sa` `4d6sd` |

A die that passes both conditions of `count` counts 0. With several conditions, a die that passes any of them counts once: `6d10c(8, 10)`.

`.isCritical` and `.isFumble` say whether a die that is kept has the mark, also in a calculation: `atk = 1d20crit20 + 5; atk.isCritical ? 4d6 : 2d6`.

### Sum up

| Function | What it does | Formula |
| --- | --- | --- |
| `sum(x...)` | the sum, as a number with no dice | `sum(4d6, 3d8)` `sum(3 # 1d6)` |
| `max(x...)` `min(x...)` | the highest, or the lowest, of the values | `max(1d6, 1d8, 3)` `max([4d6, 2d8])` `max((4d6, 2d8))` `max(6 # 4d6kh3)` |
| `median(x...)` | the one in the middle, or the mean of the two in the middle | `median(3 # 1d6)` |

In all of them but `sum`, a set that can have more than one die needs brackets that say whether it is [loose dice or a total](semantics.md#calls): `max(4d6, 2d8)` is an error.

### Roll it again

| Function | What it does | Formula |
| --- | --- | --- |
| `repeat(times, body())` | rolls it that many times | `repeat(6, 4d6kh3)` `6 # 4d6kh3` |
| `until(body(), on)` | rolls it until it passes, and gives the value that passed; `.tries` is how many times it rolled | `until(2d6, > 4)` `until(1d6, on: 6).tries` |
| `adv(body())` `dis(body())` | rolls it twice, and keeps the highest or the lowest total | `adv(1d20) + 5` `adv(1d20 + 5, 1d20 + 3)` |

### Lists

These act on the pieces of a set that are kept, or on the lines of results. Places start at 1, and a negative one is from the end.

| Function | What it does | Formula |
| --- | --- | --- |
| `each([dice])` | opens a set in results | `each(3d6)` |
| `at(list, place)` | the one in that place | `p = 4d6sd; p.at(1) + p.at(-1)` |
| `first(list)` `last(list)` | the first and the last | `r = 3 # 1d6; r.first + r.last` |
| `slice(list, places)` | the ones in a range, or in a list of places | `(5 # 1d6).slice(2..4)` |
| `reverse(list)` | in the opposite order | `(5 # 1d6).reverse` |
| `except(list, on)` | all but the ones that pass | `a = 4d6; a.except(6)` |
| `reduce(list, change)` | puts them together, two at a time, from the first | `(1..4).reduce((a, b) => a * b)` |

A place out of the list gives nothing. **Also for lines:** all of this table, and `keepHighest`, `keepLowest`, `keepMiddle`, `keep`, `drop`, `dropHighest`, `dropLowest`, `count`, `size`, `all`, `any`, `map`, `sortUp` and `sortDown`.

### Mathematics

| Function | What it does | Formula |
| --- | --- | --- |
| `floor(x)` `ceil(x)` `trunc(x)` | down, up, towards 0 | `floor(7 / 2)` |
| `round(x, digits: 0)` | to the nearest, and halves go up: `round(2.5)` is 3, and `round(-2.5)` is -2 | `round(7 / 3, digits: 1)` |
| `abs(x)` `sign(x)` | without its sign, and only its sign: -1, 0 or 1 | `abs(1d6 - 1d6)` |
| `sqrt(x)` `cbrt(x)` `exp(x)` | the square root, the cube root, and a power of *e* | `sqrt(16)` |
| `log(x)` `log2(x)` `log10(x)` | logarithms: natural, of 2, of 10 | `log2(8)` |
| `sin(x)` `cos(x)` `tan(x)` `asin(x)` `acos(x)` `atan(x)` | in radians | `sin(1)` |
| `pow(x, y)` `atan2(y, x)` | with places | `atan2(1, 2)` |
| `hypot(x...)` | sums up: the square root of the sum of the squares | `hypot(3, 4)` |

A result that is not a number, as in `sqrt(-1)`, is an error.

### Texts

| Function | What it does | Formula |
| --- | --- | --- |
| `note(x, text)` | adds a note to a value | `(1d12 + 1d12).note("hope")` |

## After the core

### More about dice

| Function | What it does | Formula |
| --- | --- | --- |
| `pick([dice], amount: 1)` | some at random, with no repetition; also of the rows of a table | `5d6.pick(2)` |
| `farthest([dice], amount: 1)` | keeps the farthest from the middle of its faces | `2d20.farthest` |
| `whileEqual([dice])` | while all of them are equal, rolls them all again and adds | `whileEqual(2d8)` |
| `openEnded([dice], up?, down?)` | rolls and adds after a high value, and rolls and takes away after a low one | `openEnded(1d100, up: >= 96, down: <= 5)` |
| `score([dice], cases)` | adds the value of the first case that each die passes; the others are worth 0 | `6d10.score { 10: 2, >= 6: 1, 1: -1 }` |
| `step(die(), sizes)` | the next size in 4, 6, 8, 10, 12, or the one before | `d6.step(1)` `step(d6, sizes: 1)` |
| `digits([dice])` | puts them side by side as digits | `digits(2d6)` `digits(d6, 0, d6)` |
| `roundRandom(x)` | up or down by chance, as much as what is left | `roundRandom(7 / 2)` |
| `wins([dice], against)` | pairs the dice of two sides from the highest down, and counts the pairs won | `wins(3d6, against: 2d6)` |
| `chance(x)` | 1 with that chance in a hundred | `chance(30)` |

### Repeated values and sequences

| Function | What it does | Formula |
| --- | --- | --- |
| `sets([dice], size: 2, wild?)` | the sets of equal dice, from the largest and highest | `6d6.sets(3).first ?? 0` `6d6.sets(wild: 1)` |
| `runs([dice], size: 2)` | the sequences, from the longest and highest | `6d6.runs.first` |
| `groups([dice], total)` | puts dice together until each group has that total | `6d10.groups(10)` |
| `inSets([dice], size: 2)` | keeps the dice that are in a set | `6d6.inSets(2)` |
| `mark([dice], size: 2)` | shows which ones repeat, and changes nothing | `5d6.mark(2)` |
| `matches([dice], size: 2)` | how many values repeat | `5d6.matches(2)` |
| `distinct([dice])` | how many different values there are | `5d6.distinct` |
| `tally([dice])` | how many dice of each value | `6d6.tally` |

### Symbols, labels and tables

| Function | What it does | Formula |
| --- | --- | --- |
| `cancel([dice], one, against)` | each symbol takes one of the other away | `4d[S, F, 0].cancel("S", against: "F")` |
| `labels(x...)` | the total of each label | `[2d6[fire], 1d8[cold]].labels` |
| `only([dice], label)` | the dice with that label | `[2d6[fire], 1d8[cold]].only("fire")` |
| `row(table, x)` | the row of a number | `[[Encounters]].row(2d6)` |
| `col(table, name)` | a column | `[[Weapons]].col("Damage")` |
| `cell(table)` | any cell | `[[Treasure]].cell` |

## Functions of a program

A program, or a package for it, can add functions. For each one it says the kind, the parameters in their order, their names, and which ones the function itself rolls. The rules of [the calls](semantics.md#calls) and the errors are the same. A function that is added has no alias.

When the notation has a function with the same name, the one of the program is used, and the program gets a warning. Two that are added with the same name are an error of the program.

The rules of one game are not in the notation. They belong in a package that a program adds, and are written as any other call.
