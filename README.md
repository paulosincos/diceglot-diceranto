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

**Status:** a draft. [The specification](spec/README.md) is being written, and there is no reader to use yet. The first one will be for [diceglot](https://github.com/paulosincos/diceglot), a dice engine for JavaScript and TypeScript.

## Documentation

- [Specification](spec/README.md): the grammar, the semantics, the functions and the errors.
- [Decisions](docs/decisions.md): why it is like this.
- [The design of the reader](docs/reader.md): how it will serve the engine and an editor.

## Roadmap

1. The review of the specification.
2. The reader, with its errors and their repairs.
3. Help for editors: completion, parameters and errors while typing, with a first adapter.
4. The notation for diceglot, first with the core.
5. The second stage of the functions.

## Development

It needs Node 22.18 or later, and nothing to install.

```sh
npm test
```

The tests run the grammar of the specification on all of its examples.

## License

[MIT](LICENSE).
