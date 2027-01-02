# Diceranto

One dice notation, made from many.

```text
4d6kh3                                         the 3 highest of 4 dice
1d20 + 5 vs 15                                 a check, with its margin
6d10c>=8                                       count the dice of 8 or more
[2d6, 1d8]kh                                   the highest of different dice
atk = 3 # 1d20 + 5; atk >= 15 ? 2d6 + 3 : 0    three attacks, and the damage of each hit
```

The simple roll is short and in one line. The same parts make the long one, with variables, functions, conditions and blocks.

**On pause** since 2027-01-02, until the next major version of diceglot. [On pause](docs/on-pause.md) says what is done and what is left.

**Status: alpha.** The specification is written, and this package reads formulas, explains their errors and rolls [the core](spec/functions.md#the-core) of the notation. Until 1.0.0 any version can change it. Do not save formulas that have to last. [Opinions](https://github.com/paulosincos/diceglot-diceranto/issues) are what this version is for.

```sh
npm install diceglot-diceranto@next
```

## The roller

```ts
import { roll } from 'diceglot-diceranto';

const { lines } = roll('(attack: 1d20 + str, damage: 2d6)', { value: (name) => (name === 'str' ? 3 : undefined) });
lines.length; // → 2
lines[0].names; // → ['attack']
lines[0].total - lines[0].dice[0].value; // → 3
```

A result has one line, or many. Each one has its `total`, `text` or `check`, with the `dice`, `symbols`, `labels` and `notes`. An error is a `DicerantoError`.

| Option | What it is |
| --- | --- |
| `random()` | a number from 0 up to 1; `Math.random` when absent |
| `throwDice(sides)` | in its place: the side of each die, from 1, for real dice or for a test |
| `value(name)` | a number, a text, or a saved `{ formula }` |
| `table(name)` | `{ sides, cell(side) }` |
| `limits` | lower ones than [the ones of the notation](spec/semantics.md#limits) |

## The reader

```ts
import { applyRepair, check, parse, textOf } from 'diceglot-diceranto';

parse('2d6 + 3').result.type; // → 'binary'

const [error] = check('4d6 kh3');
error.code; // → 'spaceBeforeAlias'
textOf(error); // → '"kh3" goes right after the dice, with no space.'
applyRepair('4d6 kh3', error.repairs[0]); // → '4d6kh3'
```

| Function | What it does |
| --- | --- |
| `parse(text, names)` | gives the tree of a formula, or throws a `DicerantoError` with its `code` and all the `errors` |
| `check(text, names)` | gives all the errors, each one with its code, its place, and the changes that repair it |
| `read(text)` | reads any text, also half written: a tree with holes, the errors of the grammar, and the comments |
| `applyRepair(text, repair)` | makes the changes |
| `textOf(error)` | the English text of an error; with the code and the `values`, a program can write its own |

`names` is what the program has: `{ values, formulas, tables, functions }`. A name that is not there, and that the formula does not declare, is an error.

An error has two repairs when the formula can mean two things. `x + x`, where `x` is a roll, can be two rolls or one doubled, and only the person who wrote it knows.

It has no dependencies.

## Documentation

It is also a site, with the menu and the grammar with links: [paulosincos.github.io/diceglot-diceranto](https://paulosincos.github.io/diceglot-diceranto/).

- [Specification](spec/README.md): the grammar, the semantics, the functions and the errors.
- [Decisions](docs/decisions.md): why it is like this.
- [The design of the reader](docs/reader.md): how it serves an engine and an editor.
- [The design of the roller](docs/roller.md): what it asks from outside, and its parts.

## Roadmap

The project is [on pause](docs/on-pause.md). When it goes on:

1. The notation for [diceglot](https://github.com/paulosincos/diceglot), a dice engine for JavaScript and TypeScript, that runs this roller.
2. Help for editors: completion, and what a call takes, with a first adapter.
3. The second stage of the functions.

## Development

It needs Node 22.18 or later, and `npm ci`.

```sh
npm run check && npm run lint && npm test
```

The tests run the grammar of the specification, and compare the reader with it: the same formulas, with the same trees, also in thousands of damaged ones.

## License

[MIT](LICENSE).
