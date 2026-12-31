# Errors

**What can mean two things is an error with a suggestion, and never a guess.** An error has a code, the place in the formula, and what to write instead. The code is for programs, which can show the text in any language.

## Refused by the grammar

| Code | Refused | Write |
| --- | --- | --- |
| `spaceBeforeAlias` | `4d6 kh3` | `4d6kh3` |
| `spaceBeforeCondition` | `3d6! >= 10` | `3d6!>=10` for the condition, `(3d6!) >= 10` for the total |
| `looseText` | `1d20 stealth` | `1d20 // stealth` |
| `unknownAlias` | `4d6x6` | `4d6!6` |
| `aliasWithTwoMeanings` | `4d6d1` `4d6cs>=5` | `4d6dl1` `4d6c>=5` `4d6crit>=5` |
| `aliasAfterCount` | `6d10c>=8!` | `6d10!c>=8` |
| `failWithoutCount` | `4d6f1` | `4d6c>=5f1` |
| `aliasAfterLabel` | `2d6[fire]kh1` | `2d6kh1[fire]` |
| `missingOperator` | `2(3)` `2damage` | `2 * 3` `2 * damage` `2 # damage` |
| `amountInParentheses` | `n d6` | `(n)d6` |
| `gluedComma` | `floor(7,5)` `[1,5]` | `floor(7.5)` `floor(7, 5)` `[1, 5]` |
| `twoComparisons` | `1 < 2 < 3` | `1 < 2 and 2 < 3` |
| `singleEquals` | `4d6 = 14` | `4d6 == 14` |
| `rollThrownAway` | `1d6; 2d6` | `(1d6, 2d6)` `a = 1d6; a + 2d6` |
| `missingSemicolon` | `a = 1d6 b = a; b` | `a = 1d6; b = a; b` |
| `noResult` | `a = 1d6` | `a = 1d6; a` |
| `reservedName` | `first = 1d6; first` `d6 = 3; d6` | `one = 1d6; one` |
| `labelLikeIndex` | `r = 3 # 1d6; r[1]` | `r = 3 # 1d6; r.at(1)` |
| `labelLikeRoll` | `2d6 [1d6]` | `2d6 + 1d6` `[2d6, 1d6]` |
| `setLikeTable` | `[[2d6, 1d8], 1d10]` | `[2d6, 1d8, 1d10]` |
| `commentLikeDivision` | `7 // 2` | `floor(7 / 2)` `7 /* 2nd attack */` |
| `unfinished` | `2d6 +` `(1d6` | `2d6 + 1` `(1d6)` |

## Refused by the meaning

The grammar reads these. The error comes before anything rolls, except where the value of a roll is what is wrong.

| Code | Refused | Write |
| --- | --- | --- |
| `declaredTwice` | `x = 1; x = 2; x` | `x = 1; y = 2; y` |
| `definitionUsedTwice` | `x() = 1d6; x + x` | `x() = 1d6; x() + x()` `x() = 1d6; y = x; y + y` |
| `definitionWithParameters` | `f(n) = (n)d6; f + 1` | `f(n) = (n)d6; f(2) + 1` |
| `numberAmongDice` | `keepHighest(4d6, 3)` | `keepHighest(4d6, amount: 3)` `keepHighest([4d6, 3])` |
| `keepNumber` | `4d6.keep(3)` | `4d6kh3` `4d6.keep(== 3)` |
| `secondSetWithoutName` | `wins(3d6, 2d6)` | `wins(3d6, against: 2d6)` |
| `tooManyArguments` | `atan2(1, 2, 3)` | `atan2(1, 2)` |
| `missingArgument` | `2d6.atLeast()` | `2d6.atLeast(2)` |
| `unknownArgument` | `4d6.reroll(1, total: 2)` | `4d6.reroll(1, times: 2)` |
| `alreadyRolled` | `atk = 1d20; adv(atk)` | `adv(1d20)` |
| `questionToRolled` | `4d6.max` | `4d6kh` `x() = 4d6; x.max` |
| `looseOrTotal` | `max(4d6, 2d8)` `max(4d6)` `max(1d8!, 1d6!)` | `max([4d6, 2d8])` for the dice, `max((4d6, 2d8))` for the totals, `4d6kh` |
| `definitionAsFaces` | `green() = d[1, 3]; 2d(green)` | `green() = d[1, 3]; [2 # green]` |
| `onlyForDice` | `(4d6, 3d8)!` | `(4d6!, 3d8!)` `[4d6, 3d8]!` |
| `differentSizes` | `(1, 2) + (1, 2, 3)` | `(1, 2, 3) + (1, 2, 3)` |
| `mixedCases` | `1d6 switch { 1: "low", else: 2 }` | `1d6 switch { 1: "low", else: "high" }` |
| `missingElse` | `1d6 switch { 1: 0 }` | `1d6 switch { 1: 0, else: 1 }` |
| `notWhole` | `(7 / 2)d6` | `(floor(7 / 2))d6` |
| `negativeAmount` | `(-2)d6` | `-(2d6)` |
| `noFaces` | `1d0` | `1d6` |
| `divisionByZero` | `1 / 0` | `1 / 2` |
| `notANumber` | `sqrt(-1)` `"a" + 1` | `sqrt(1)` |
| `unknownName` | `1d20 + stregth` | `1d20 + @strength` |
| `unknownFunction` | `kepHighest(4d6)` | `keepHighest(4d6)` |
| `limit` | `200 # 1d6` | `100 # 1d6` |
