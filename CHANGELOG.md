# Changelog

## Unreleased

- `diceranto`: the notation for the engine of [diceglot](https://github.com/paulosincos/diceglot), as in `createEngine({ notation: diceranto })`. diceglot 2.7.0 or later is now a peer dependency. In a list of parts, a part such as `1d20 vs 15` or `3 # 1d6` is put in parentheses, so the one beside it never goes in its target or in its count.
- In `roll`, a program can roll a table or a saved formula by itself, with `roll`; `throwDice` receives the numbers of the faces; `average` gives the mean; and each fall of a die has its `number`.
- `roll`: rolls the core of the notation, with random numbers or with dice that are given, and with the names and tables of a program. The functions after the core have the error `functionNotHere`.
- The specification says how a random number becomes a face, where the new dice of an explosion go, and which values keep their dice. It has limits for the faces of a die, for a text that a formula makes, and for the depth of a calculation.
- `check` finds an argument of the wrong kind, as in `4d6.add(>= 3)`, and an explosion of lines, as in `explode(3 # 1d6)`. `x() = (n)d6; x.max` is right when `n` is a plain number, and a line named `max` can be read.
- The name of a formula comes before a path of the program with the same start.
- Fixed: a saved formula that is used twice with no parentheses, as in `attack + attack`, is the error `definitionUsedTwice`, as the ones that the formula declares. Its repairs are `attack() + attack()` and `y = attack; y + y`.
- Fixed: a repair of `definitionUsedTwice` was not a formula that can be read in `z = x + x` and in the body of a function, and was another error after `#`.
- A saved formula whose name is a path is rolled by `hero.attack()`, and answers `hero.attack.max`. An argument in the call of a saved formula, as in `attack(1)`, is an error, and is not left out in silence.

## 0.1.0-alpha.1

2026-12-31

The first version, to read and to give an opinion about. It does not roll dice yet, and everything in it can change.

- The specification: the grammar, the semantics, the functions, the errors and the versions.
- `read`, `parse` and `check`: the tree of a formula, and its errors, with codes, places and repairs.
- `FUNCTIONS`: the functions of the notation, as data.
