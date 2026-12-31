# Changelog

## Unreleased

- `roll`: rolls the core of the notation, with random numbers or with dice that are given, and with the names and tables of a program. The functions after the core have the error `functionNotHere`.
- The specification says how a random number becomes a face, where the new dice of an explosion go, and which values keep their dice. It has limits for the faces of a die, for a text that a formula makes, and for the depth of a calculation.
- `check` finds an argument of the wrong kind, as in `4d6.add(>= 3)`, and an explosion of lines, as in `explode(3 # 1d6)`. `x() = (n)d6; x.max` is right when `n` is a plain number, and a line named `max` can be read.
- The name of a formula comes before a path of the program with the same start.

## 0.1.0-alpha.1

2026-12-31

The first version, to read and to give an opinion about. It does not roll dice yet, and everything in it can change.

- The specification: the grammar, the semantics, the functions, the errors and the versions.
- `read`, `parse` and `check`: the tree of a formula, and its errors, with codes, places and repairs.
- `FUNCTIONS`: the functions of the notation, as data.
