# Errors

**What can mean two things is an error with a suggestion, and never a guess.** An error has a code, its place in the formula, and what to write instead. The code is for programs, which can show the text in any language.

- The first error is the one that starts first in the formula.
- When two codes fit the same place, it is the one that comes first in these tables.
- When there are two ways to repair it, a program shows both.

## Refused by the grammar

| Code | Refused | Write |
| --- | --- | --- |
| `spaceBeforeAlias` | `4d6 kh3` `2d20kh 1` | `4d6kh3` `2d20kh1` |
| `spaceBeforeCondition` | `3d6! >= 5` `6d10c > 7` | `3d6!>=5` for the condition, `(3d6!) >= 5` for the total, `6d10c>7` |
| `spaceInDice` | `2 d6` `2d 6` | `2d6` |
| `amountInParentheses` | `n d6` `1dn` | `(n)d6` `1d(n)`, or `n: d6` when it is a title |
| `valueInParentheses` | `4d6c>=n` `4d6khn` | `4d6c>=(n)` `4d6kh(n)` |
| `aliasOnName` | `x = 3d6; x!` | `x = 3d6; (x)!` `x = 3d6; x.explode` |
| `spaceBeforeCall` | `floor (7 / 2)` | `floor(7 / 2)` |
| `callWithoutParentheses` | `adv 1d20` `keepHighest 4d6` | `adv(1d20)` `keepHighest(4d6)` |
| `functionAfterDice` | `1d20 adv` `4d6 drop lowest` `4d6 keep 3` | `adv(1d20)` `4d6dl` `4d6kh3` |
| `timesSign` | `2d6 x 3` `2x 1d8` | `2d6 * 3` `2 * 1d8` to multiply, `2 # 1d8` to roll it twice |
| `titleWithoutColon` | `Attack 1d20 + 5` | `Attack: 1d20 + 5` |
| `looseText` | `1d20 stealth` `1d6 (fire)` | `1d20 // stealth` `1d20[stealth]` `1d6[fire]` |
| `aliasWithTwoMeanings` | `4d6d1` `4d6cs>=5` | `4d6dl1` `4d6c>=5` `4d6crit>=5` |
| `aliasAfterCount` | `6d10c>=8!` | `6d10!c>=8` |
| `failWithoutCount` | `4d6f1` `6d10>8f1` | `4d6c>=5f1` `6d10c>8f1` |
| `aliasAfterLabel` | `2d6[fire]kh1` | `2d6kh1[fire]` |
| `unknownAlias` | `4d6x6` | `4d6!6` `4d6 * 6` |
| `plusAfterNumber` | `6d10c8+` `3d6!5+` `6d10.count(8+)` | `6d10c>=8` `3d6!>=5` `6d10.count(>= 8)` |
| `missingOperator` | `2(3)` `2damage` | `2 * (3)` `2 # (3)` `2 * damage` `2 # damage` |
| `rangeWithMinus` | `2d6 switch { 7-9: "partial" }` `1d20 in 5-10` `d[1-6]` | `2d6 switch { 7..9: "partial" }` `1d20 in 5..10` `d[1..6]` |
| `gluedComma` | `floor(7,5)` `[1,5]` | `floor(7.5)` `floor(7, 5)` `[1.5]` `[1, 5]` |
| `looseComma` | `2d6r1,2` `1d20 + 5, 2d6 + 3` | `2d6r(1, 2)` `(1d20 + 5, 2d6 + 3)` |
| `missingZero` | `.5 * 2d6` | `0.5 * 2d6` |
| `twoComparisons` | `1 < 2 < 3` `10 <= 1d20 <= 15` | `1 < 2 and 2 < 3` `1d20 in 10..15` |
| `singleEquals` | `4d6 = 14` `explode(2d8, times = 1)` | `4d6 == 14` `explode(2d8, times: 1)` |
| `foreignSign` | `1d6 > 2 && 1d6 > 3` `1 <> 2` `1d20 => 15` `2**3` `!(1d6 > 2)` | `1d6 > 2 and 1d6 > 3` `1 != 2` `1d20 >= 15` `2^3` `not (1d6 > 2)` |
| `foreignWord` | `let x = 1d6; x` `x = 1d6; return x` `if (1d6 > 2) 5 else 1` `7 mod 2` | `x = 1d6; x` `1d6 > 2 ? 5 : 1` `7 % 2` |
| `singleQuotes` | `(1d6).note('hit')` | `(1d6).note("hit")` |
| `changedVariable` | `x = 1d6; x += 2; x` `x := 1d6; x` | `x = 1d6; y = x + 2; y` `x = 1d6; x` |
| `missingBranch` | `1d20 >= 15 ? 2d6` | `1d20 >= 15 ? 2d6 : 0` |
| `missingSemicolon` | `a = 1d6 b = a; b` `a = 1d6, b = 2; a + b` | `a = 1d6; b = a; b` `a = 1d6; b = 2; a + b` |
| `rollThrownAway` | `1d6; 2d6` | `(1d6, 2d6)` `a = 1d6; a + 2d6` |
| `noResult` | `a = 1d6` | `a = 1d6; a` |
| `reservedName` | `first = 1d6; first` `d6 = 3; d6` `d = 1d6; d + 1` | `one = 1d6; one` |
| `setAfterValue` | `f(n, [dice]) = n; f(1)` | `f([dice], n) = n; f(2d6, n: 1)` |
| `labelLikeIndex` | `r = 3 # 1d6; r[1]` | `r = 3 # 1d6; r.at(1)` |
| `labelLikeRoll` | `2d6 [1d6]` | `2d6 + 1d6` `[2d6, 1d6]` |
| `labelBeforeValue` | `[fire] 1d6` | `1d6[fire]` |
| `setLikeTable` | `[[2d6, 1d8], 1d10]` | `[2d6, 1d8, 1d10]` |
| `commentLikeDivision` | `7 // 2` | `floor(7 / 2)` `7 /* 2 */` |
| `unknownEscape` | `"a \q"` | `"a \\q"` |
| `unclosed` | `(1d6` `"a` | `(1d6)` `"a"` |
| `unopened` | `1d20)` | `(1d20)` `1d20` |
| `unfinished` | `2d6 +` | `2d6 + 1` |
| `strangeCharacter` | `1d20 + $str` `2d6 ~ 1` | `1d20 + str` |
| `unexpected` | `1..2..3` `/roll 1d6` `1d20 vs15` | `1..3` `1d6` `1d20 vs 15` |

The last one is for what no other code explains. A reader that gives it often for the same mistake needs a new code.

## Refused by the meaning

The grammar reads these. The error comes before anything rolls, except where the value of a roll is what is wrong.

| Code | Refused | Write |
| --- | --- | --- |
| `unknownName` | `1d20 + stregth` `n = 3; nd6` `4d[S, F]c(S)` | `1d20 + strength` `n = 3; (n)d6` `4d[S, F]c("S")` |
| `unknownFunction` | `kepHighest(4d6)` `highest(4d6)` | `keepHighest(4d6)` |
| `unknownMember` | `r = (attack: 1d20, damage: 2d6); r.atack` | `r = (attack: 1d20, damage: 2d6); r.attack` |
| `unknownTable` | `[[1d20 + 5]]` | `1d20 + 5` |
| `declaredTwice` | `x = 1; x = 2; x` | `x = 1; y = 2; y` |
| `nameTwice` | `(a: 1d6, a: 1d8)` | `(a: 1d6, b: 1d8)` |
| `definitionUsedTwice` | `x() = 1d6; x + x` `x() = 1d6; z = x + x; z` `attack + attack` `hero.attack * 2 + hero.attack` `3 # attack + attack` | `x() = 1d6; x() + x()` `x() = 1d6; y = x; y + y` `x() = 1d6; z = x() + x(); z` `x() = 1d6; y = x; z = y + y; z` `attack() + attack()` `y = attack; y + y` `hero.attack() * 2 + hero.attack()` `y = hero.attack; y * 2 + y` `3 # attack() + attack()` |
| `definitionWithParameters` | `f(n) = (n)d6; f + 1` | `f(n) = (n)d6; f(2) + 1` |
| `callOfValue` | `x = 1d6; x() + 1` | `x = 1d6; x + 1` `x() = 1d6; x() + 1` |
| `numberAmongDice` | `keepHighest(4d6, 3)` | `keepHighest(4d6, amount: 3)` `keepHighest([4d6, 3])` |
| `comparisonAmongDice` | `count(6d10 >= 8)` | `count(6d10, >= 8)` |
| `amountOrCondition` | `4d6.keep(3)` `4d6.drop(1)` | `4d6kh3` `4d6.keep(== 3)` `4d6dl1` `4d6.drop(== 1)` |
| `secondSetWithoutName` | `wins(3d6, 2d6)` | `wins(3d6, against: 2d6)` |
| `secondValue` | `round(7 / 3, 1)` | `round(7 / 3, digits: 1)` `round((7 / 3, 1))` |
| `tooManyArguments` | `atan2(1, 2, 3)` | `atan2(1, 2)` |
| `missingArgument` | `2d6.atLeast()` `6d10.count >= 8` | `2d6.atLeast(2)` `6d10.count(>= 8)` |
| `argumentWithoutName` | `4d6.reroll(1, limit: 2, 3)` `4d6.replace(1, 6)` | `4d6.reroll(1, limit: 2, times: 3)` `4d6.replace(1, to: 6)` |
| `unknownArgument` | `4d6.reroll(1, total: 2)` | `4d6.reroll(1, times: 2)` |
| `alreadyRolled` | `atk = 1d20 + 5; adv(atk)` `atk = 1d20; 3 # atk` | `atk() = 1d20 + 5; adv(atk)` `atk() = 1d20; 3 # atk` |
| `questionToRolled` | `4d6.max` | `4d6kh` `x() = 4d6; x.max` |
| `cannotAsk` | `x() = 3d6!; x.max` `x() = 4d6kh3; x.avg` | `x() = 3d6; x.max` |
| `looseOrTotal` | `max(4d6, 2d8)` `max(4d6)` `max(1d8!, 1d6!)` `max(4d6kh3, 10)` | `max([4d6, 2d8])` for the dice, `max((4d6, 2d8))` for the totals, `4d6kh`, `max([1d8!, 1d6!])`, `max((1d8!, 1d6!))`, `max(sum(4d6kh3), 10)` |
| `calculationAsDice` | `(2d20 + 5)kh1` `(4d6 + 2d8)kh2` `(1d8 + 1)!` | `2d20kh1 + 5` `[4d6, 2d8]kh2` `1d8! + 1` |
| `definitionAsFaces` | `green() = d[1, 3]; 2d(green)` | `green() = d[1, 3]; [2 # green]` |
| `onlyForDice` | `(4d6, 3d8)!` `[1d6 + 1, 1d8]!` | `(4d6!, 3d8!)` `[4d6, 3d8]!` |
| `impossibleCondition` | `3d6!56` `2d6r12` | `3d6!(5, 6)` `2d6r(1, 2)` |
| `minusOrRange` | `3d6!5-6` | `3d6!5..6` `3d6!5 - 6` |
| `minusOrNumber` | `4dF!-1` `4dFr-1` | `4dF!(-1)` `4dF! - 1` `4dFr(-1)` `4dFr - 1` |
| `faceOrName` | `n = 4; d[n, 6]` | `n = 4; d[(n), 6]` `n = 4; d["n", 6]` |
| `labelOrPlace` | `r = 3 # 1d6; i = 2; r[i]` | `r = 3 # 1d6; i = 2; r.at(i)` |
| `commentOrDivision` | `a = 7; b = 2; a // b` | `a = 7; b = 2; floor(a / b)` |
| `differentSizes` | `(1, 2) + (1, 2, 3)` | `(1, 2, 3) + (1, 2, 3)` |
| `lateResults` | `h = 1d6 > 3; (h ? (1, 2) : 3) + 1d4` | `h = 1d6 > 3; r = h ? (1, 2) : 3; r + 1d4` |
| `lineWithLines` | `max(2 # (1d6, 1d8))` | `max(2 # sum(1d6, 1d8))` |
| `checkAsNumber` | `sum(3 # 1d20 + 5 vs 15)` `c = 1d20 vs 15; c == 1` | `sum((3 # 1d20 + 5 vs 15).passed)` `sum((3 # 1d20 + 5 vs 15).total)` `c = 1d20 vs 15; c.passed == 1` `c = 1d20 vs 15; c.total == 1` |
| `listAfterIn` | `1d20 in [5, 10]` `5 in 4d6` | `1d20 in 5..10` `1d20 in (5, 10)` `4d6.any(5)` |
| `rangeBackwards` | `5..1` | `1..5` `(1..5).reverse` |
| `mixedCases` | `1d6 switch { 1: "low", else: 2 }` | `1d6 switch { 1: "low", else: "high" }` |
| `missingElse` | `1d6 switch { 1: 0 }` | `1d6 switch { 1: 0, else: 0 }` |
| `textAsNumber` | `"a" + 1` `1d6 == "a"` | `1 + 1` |
| `notACondition` | `"a" ? 1 : 2` | `1d6 > 3 ? 1 : 2` |
| `nothingThere` | `6d6.sets(3).first + 1` | `(6d6.sets(3).first ?? 0) + 1` |
| `notWhole` | `(7 / 2)d6` | `(floor(7 / 2))d6` |
| `negativeAmount` | `(-2)d6` | `-(2d6)` |
| `noFaces` | `1d0` | `1d6` |
| `noHighestFace` | `3d[star, 0]!` | `3d[star, 0]!("star")` |
| `divisionByZero` | `1 / 0` | `1 / 2` |
| `notANumber` | `sqrt(-1)` | `sqrt(1)` |
| `limit` | `200 # 1d6` | `100 # 1d6` |

- `minusOrRange` is only when the second number is higher than the first and is a face of the die: `6d10c8-1` takes 1 from the count.
- `minusOrNumber` is only for dice with a face below 0: `4d6!-1` takes 1 from the total.
- `faceOrName`, `labelOrPlace` and `commentOrDivision` are only when the word is a name that the formula declares, and in a label only when the value has places. A label can have the name of a variable: `fire = 2d6; fire + 1d6[fire]`.
- `unexpected` is also for an argument of another kind: a condition where a value goes, as in `4d6.add(>= 3)`, or a number where a function goes.
- `functionNotHere` has no example, because it depends on the program: it is a function of the notation that the program does not have yet.
