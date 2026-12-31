# Grammar

This page says which texts are formulas, and how each one is read. [Semantics](semantics.md) says what they do.

The grammar is a parsing expression grammar (PEG). The blocks marked `peg` in this page are the grammar itself: `npm test` puts them together and runs them on every example of the specification.

| In the grammar | It means |
| --- | --- |
| `'text'` | this text, in upper or lower case |
| `[a-z]`, `[^a-z]` | one character of the class, or one out of it; `\p{L}` is a Unicode property |
| `.` | any character |
| `A B` | A and then B |
| `A / B` | A or, only when A does not match, B |
| `A? A* A+` | at most one, any number, at least one |
| `&A`, `!A` | goes on only when A matches, or does not match, and reads nothing |

The first choice that matches wins, so a text has one reading or none.

A reader has to remember what it already read in each place (a "packrat" reader). Without it, nested parentheses take a time that grows many times at each level.

## Characters

- Upper and lower case are the same everywhere. Texts and labels are shown as they were written.
- Two names are the same when they are equal after the Unicode form NFC and the simple change to lower case, with the rules of no language.
- The signs that phones and editors write by themselves are read as the plain ones: `−` and `–` as `-`, `×` as `*`, `÷` as `/`, `≥` `≤` `≠` as `>=` `<=` `!=`, and the quotes `“ ”`, `„ “` and `« »` as `" "`. Inside a text or a label they stay as they are.
- The text is not changed before it is read, so the place of an error is in the text as it was written.

## A formula

```peg
Formula     <- _ (Title _ ':' _)? Program _ End
Program     <- (Declaration _ ';' _)* Expression (_ ';')?
Declaration <- NewName Parameters? _ '=' !'=' !'>' _ Expression
Parameters  <- '(' _ (SetName (_ ',' _ SetName)* (_ ',' _ Parameter)* / Parameter (_ ',' _ Parameter)*)? _ ')'
SetName     <- '[' _ NewName _ ']'
Parameter   <- NewName '(' _ ')' / NewName Default?
Default     <- _ ':' _ Expression
Title       <- Text / Word
End         <- !.
```

Every statement but the last is a declaration, so nothing that was rolled is lost. The last one is the result.

| Formula | What it is |
| --- | --- |
| `2d6 + 3` | one expression |
| `Attack: 1d20 + 5` | with a title |
| `"Sneak attack": 2d6` | a title with a space |
| `a = 1d6; a * a` | a declaration and the result |
| `damage(n) = (n)d6 + 3; damage(2)` | a function |
| `best([dice], n: 1) = dice.kh(n); best(2d6, 1d8, n: 2)` | a parameter that is a set, and one with a default |
| `f(a, b()) = a + b() + b(); f(1d6, 1d8)` | a parameter that is not rolled before the call |

## Expressions

From the last to be done to the first:

```peg
Expression  <- Conditional
Conditional <- Fallback (_ '?' !'?' _ Expression _ ':' _ Expression)?
Fallback    <- Choice (_ '??' _ Choice)*
Choice      <- Repeat (_ 'switch' EndWord _ Cases)*
Repeat      <- Sum _ '#' _ Repeat / Or
Or          <- And (_ 'or' EndWord _ And)*
And         <- Not (_ 'and' EndWord _ Not)*
Not         <- 'not' EndWord _ Not / Comparison
Comparison  <- Range (_ (Compare / Within / Check))?
Compare     <- Comparator _ Range
Within      <- 'in' EndWord _ !Span Range
Check       <- 'vs' EndWord _ (Order _)? Range (_ 'step' EndWord _ Range)?
Range       <- Sum (_ '..' _ Sum)?
Sum         <- Product (_ ('+' / Minus) _ Product)*
Product     <- Unary (_ (Times / Over / '%') _ Unary)*
Unary       <- ('+' / Minus) _ Unary / Power
Power       <- Value (_ '^' _ Unary)?
Comparator  <- '==' / '!=' / '≠' / Order
Order       <- '>=' / '<=' / '≥' / '≤' / '>' / '<'
Minus       <- '-' / '−' / '–'
Times       <- '*' / '×'
Over        <- '/' ![/*] / '÷'
Cases       <- '{' _ Case (_ ',' _ Case)* (_ ',')? _ '}'
Case        <- ('else' EndWord / CaseTest) _ ':' _ Expression
CaseTest    <- Comparator _ Range / ('even' / 'odd') EndWord / !Span Range
Span        <- Loose _ Minus _ Loose !WordChar
```

| Formula | It is the same as |
| --- | --- |
| `2^3^2` | `2^(3^2)` |
| `-2^2` | `-(2^2)` |
| `3 # 1d20 + 5 vs 15` | `3 # ((1d20 + 5) vs 15)` |
| `2d6 + 1 switch { >= 10: 2, else: 0 }` | `(2d6 + 1) switch { >= 10: 2, else: 0 }` |
| `not 1 == 2 and 3 > 2 or 0` | `((not (1 == 2)) and (3 > 2)) or 0` |
| `1d20 >= 15 ? 2d6 + 3 : 0` | `(1d20 >= 15) ? (2d6 + 3) : 0` |
| `1d6 in 2..5` | `1d6 in (2..5)` |

Two comparisons do not follow each other: `1 < 2 < 3` is refused. So is `7-9` as a case or after `in`: books write a range like that, and here it would be -2. The range is `7..9`.

## Values

```peg
Value       <- Head (_ Label / _ Member)*
Head        <- (Rolled Suffixes / Plain) !WordChar
Rolled      <- Dice / Set / Group / Call
Plain       <- Table / Block / Template / Text / ProgramName / Number / Name
Member      <- '.' !'.' ('score' EndWord _ Cases / (Word / Text) (Arguments Suffixes !WordChar)?)
Group       <- '(' _ GroupItem (_ ',' _ GroupItem)* _ ')'
GroupItem   <- (Title _ ':' _)? Expression
Set         <- '[' !'[' _ Expression (_ ',' _ Expression)* _ ']'
Call        <- ('@' Word / !(Reserved EndWord) Word) Arguments
Block       <- '{' _ Program _ '}'
Table       <- '[[' !(_ ']') [^\[\]\n]+ ']]'
ProgramName <- '@' (Text / Word)
```

The place of a bracket says what it is:

| Formula | The brackets |
| --- | --- |
| `[2d6, 1d8]` | at the start of a value, a set |
| `2d6[fire]` | after a value, a label |
| `d[1, 3, 5]` | after `d`, the faces |
| `[[Weapons#Damage]]` | double, a table of the program |

A set cannot start with a second bracket, because `[[` is a table: `[ [2d6, 1d8], 1d10]` needs the space. It is never needed, since `[2d6, 1d8, 1d10]` is the same set.

## Dice

```peg
Dice        <- (Digits / Group) 'd' Faces / 'd' !('f' WordChar) Faces
Faces       <- '%' / 'f' / Digits / '(' _ Expression _ ')' / '[' _ Face (_ ',' _ Face)* _ ']'
Face        <- FaceValue (_ ':' _ Weight)?
FaceValue   <- Whole _ '..' _ Whole / FaceTerm (_ '+' _ FaceTerm)*
FaceTerm    <- Whole / '(' _ Expression _ ')' / (Text / Word) (_ Times _ Digits)?
Weight      <- Digits / '(' _ Expression _ ')'
```

| Formula | The dice |
| --- | --- |
| `2d6` | two dice of six faces |
| `d20` | one, when the amount is left out |
| `1d%` | from 1 to 100 |
| `4dF` | four dice of -1, 0 and 1 |
| `(1d4)d6` | an amount that is a calculation goes in parentheses |
| `1d(2 * 3)` | and so do faces |
| `d[3..5]` | from 3 to 5 |
| `d[1, 2, 3:2]` | the 3 has a weight of 2, and the others of 1 |
| `d[yes, no]` | a loose word is a text, never the name of a variable |
| `n = 4; d[(n), 6]` | a variable goes in parentheses |
| `2d[sword, sword*2, shield + sword, 0]` | a face can hold several symbols |

A word that starts with `d` and is not a die is a name: `dex`, `damage`, `dForce`. With no amount, `dF` is a die only when it is alone, so its aliases need the amount: `1dFkh1`.

## Aliases of operations

An alias goes right after dice, a set, a group or a call, with no space. After a name it cannot be glued, since `xkh1` is another name: `(x)kh1` or `x.kh(1)`. [Functions](functions.md#aliases) has the full name of each one.

```peg
Suffixes    <- ((Suffix+ CountSuffix? / CountSuffix) !(_ '..'))?
Suffix      <- ('kh' / 'kl' / 'km' / 'dh' / 'dl') Amount?
             / 'k' Comparator Bound / 'k' Amount / 'k' Open
             / '!' '!'? 'p'? 'o'? !'=' (Target / Open)
             / 'ro' (Target / Open) / 'r' (Target / Open)
             / 'uo' / 'u'
             / ('mi' / 'ma') Bound
             / ('crit' / 'fumble') Target
             / 'sa' / 'sd'
CountSuffix <- 'c' Target ('f' Target)?
Amount      <- Digits / '(' _ Expression _ ')'
Bound       <- Signed / '(' _ Expression _ ')'
Target      <- Comparator Bound / Targets / Digits '..' Digits / Digits
Targets     <- '(' _ Listed (_ ',' _ Listed)* _ ')'
Open        <- !(_ Comparator)
```

| Formula | What it does |
| --- | --- |
| `4d6kh3` | keeps the 3 highest |
| `4d6k3` | the same as `kh3` |
| `4d6k>3` | keeps the dice above 3 |
| `3d6!` | explodes on the highest face |
| `3d6!>=5` | explodes on 5 or more |
| `3d6!4..6` | explodes from 4 to 6 |
| `3d6!(3, 6)` | explodes on 3 and on 6 |
| `4dFr(-1)` | a number below 0 goes in parentheses |
| `3d6!!po` | compound, penetrating and once |
| `2d6ro<3` | rolls again once, when it is below 3 |
| `6d10c>=8f1` | counts, and takes the failures away |
| `5d6c>=(1d6)` | a value that is a calculation goes in parentheses |
| `[2d6, 1d8]kh` | on a set |
| `(4d6, 3d8)kh1` | on a group |

- The condition is glued to the alias. A space before a comparison is refused after an alias that could take it, because `3d6! >= 10` and `3d6!>=10` would be two different rolls. For the total, write `(3d6!) >= 10`.
- `=` right after `!` is never part of an explosion: `3d6!=3` compares the total.
- `c` gives a number, so it is the last alias.

## Conditions

```peg
Condition     <- Comparator _ Range / ConditionWord / Range
ConditionWord <- ('even' / 'odd' / 'highest' / 'lowest' / 'first') EndWord !'('
Listed        <- (Comparator _ Edge / Edge (_ '..' _ Edge)?) &(_ [,)]) / Condition
Edge          <- Minus? Loose
```

A condition is written in the same way in an alias, in a call and in the cases of `switch` and `score`. The words about dice, `highest`, `lowest` and `first`, are only for dice, and not for cases.

| Condition | It is true for |
| --- | --- |
| a number, `6` | what is equal to it |
| a comparison, `>= 5` | what passes it |
| a range, `3..5` | what is between its ends, both included |
| a text, `"sword"` | a die that shows that symbol at least once |
| `even`, `odd` | even numbers, odd numbers |
| `highest`, `lowest` | the dice with the highest, or the lowest, value of the roll |
| `first` | what is equal to the first result of the same die |

## Calls

```peg
Arguments   <- '(' _ (Argument (_ ',' _ Argument)*)? _ ')'
Argument    <- Word _ ':' _ (ArgValue / Targets) / ArgValue
ArgValue    <- Comparator _ Range / ConditionWord / Lambda / Expression &(_ [,)])
Lambda      <- (NewName / '(' _ NewName (_ ',' _ NewName)* _ ')') _ '=>' _ Expression
```

| Formula | The call |
| --- | --- |
| `keepHighest(2d6, 1d8, amount: 2)` | with a named argument |
| `[2d6, 1d8].keepHighest(2)` | as a method |
| `count(6d10, >= 8, fail: 1)` | with a condition |
| `count(6d10, on: (1, >= 8))` | with several, and any of them is enough |
| `@bless(3)` | of a function of the program |
| `4d6.map(x => min(x + 1, 6))` | with a function that has no name |
| `6d10.score { 10: 2, >= 6: 1, 1: -1 }` | `score` takes cases |

The parenthesis of a call is glued to the name.

## Texts, labels and comments

```peg
Text        <- '"' ('\\' ["\\] / [^"\\])* '"' / '“' [^”]* '”' / '„' [^“”]* [“”] / '«' [^»]* '»'
Template    <- '$"' (Inside / [^"\\{}])* '"' / '$“' (Inside / [^”\\{}])* '”'
Inside      <- '\\' ["\\{}] / '{' _ Expression _ '}'
Label       <- '[' !'[' !(_ ']') !(_ [+\-(]* 'd'? [0-9]) [^\[\]\n]+ ']'
_           <- (Space / Comment)*
Space       <- [ \t\r\n\u00A0]
Comment     <- '/*' (!'*/' .)* '*/' / '//' !([ \t]* [+\-(]* [0-9]) [^\n]*
```

| Formula | The text |
| --- | --- |
| `2d6[fire] + 1d8[cold]` | labels of parts |
| `1d20 + 5 // stealth` | a comment, to the end of the line |
| `1d20 /* a note */ + 5` | a comment in the middle |
| `dmg = 2d6; $"{dmg} of fire"` | a text with results |
| `"a \"quote\""` | `\` goes before a quote, a `\`, and the braces of a template, and before nothing else |

- A label cannot start as a number or a die: `r[1]` looks like an index, and `2d6 [1d6]` like a roll.
- A comment with `//` cannot start with a number, because `7 // 2` looks like a division. `/* 2nd attack */` can.
- A line break is a space: it does not end a statement.

## Names and numbers

```peg
Name          <- !((Reserved / PlaceWord) EndWord) Word
NewName       <- !('d' [0-9]) !('df' EndWord) Name
Reserved      <- 'and' / 'or' / 'not' / 'in' / 'vs' / 'switch' / 'else' / 'd'
               / 'if' / 'then' / 'for' / 'while' / 'return' / 'let' / 'var' / 'true' / 'false' / 'nothing'
PlaceWord     <- 'even' / 'odd' / 'highest' / 'lowest' / 'first' / 'step'
Word          <- [\p{L}_] WordChar*
WordChar      <- [\p{L}\p{M}\p{N}_]
EndWord       <- !WordChar
Number        <- Loose !(',' [0-9])
Loose         <- Digits ('.' [0-9]+)?
Signed        <- Minus? Loose
Whole         <- Minus? Digits
Digits        <- [0-9]+
```

- The second line of the reserved words has no use today. They are kept for later, and because someone who knows a programming language can type them.
- `even`, `odd`, `highest`, `lowest`, `first` and `step` mean something only in their places, so they cannot be variables, and can be functions: `first(3 # 1d6)`. **A new word of the notation is always of this kind**, so that it does not break a saved formula.
- Any word can be a member or a label: `r.first`. A name of the program that is a reserved word is read with `@`: `@let`.
- `0.5` needs its zero.
- **A comma glued between two numbers is refused** in calls, sets, groups and cases, because it can be a decimal comma: `floor(7,5)`. With a space, `floor(7, 5)` has two values. In faces and in the list of an alias, where there is always a list, it can be glued: `d[1,3,5]`, `3d6!(3,6)`.
