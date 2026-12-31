# The design of the roller

It rolls the core of the notation. The other functions are refused by name, before anything rolls (`functionNotHere`). The functions that a program adds are not here yet.

## It does not know the engine

The roller asks for two things from outside: a side for each die, and the names and the tables of the program. It knows nothing of [diceglot](https://github.com/paulosincos/diceglot), so the tests give it dice and look at what comes out. The engine is going to run it as the function of a call, and to answer these questions.

```ts
roll('3d6! + str', {
  throwDice: (sides) => sides.map((n) => 1 + Math.floor(Math.random() * n)),
  value: (name) => (name === 'str' ? 3 : undefined),
});
```

- **Dice that fall at the same time are asked together:** the three dice, and then the ones of each round of the explosion. So a person with real dice can answer.
- **A name is asked once**, before anything rolls. A saved formula is read then too, with the ones that it uses.
- **A table is a die:** it has sides, and a cell for each one.

## The parts

| File | What it does |
| --- | --- |
| `src/roller.ts` | goes through the tree, and has the functions |
| `src/regions.ts` | finds the parts that give results, from the text, and so which parts run once for each line |
| `src/lists.ts` | what acts in the same way on the pieces of a set and on lines |
| `src/again.ts` | explosions and new rolls, in rounds |
| `src/values.ts` | the values, the dice behind them, the faces and the conditions |
| `src/scope.ts` `src/calls.ts` `src/program.ts` | the names, the arguments, and what the program gives |
| `src/result.ts` | what the program receives |

- **Values never change.** An operation gives a new set with the same dice, so a variable can be used in two ways: `p.kh + p.kl`.
- **The dice behind a number are put together only when someone asks.** `x + x + x` keeps where they came from, and does not copy them.
- **The checker comes first.** The roller gives an error only for what depends on a value, with the same codes.

## What keeps it from taking long

Every part, line and piece that an operation goes through is a step, and [the limits](../spec/semantics.md#limits) stop it. A new function that goes through the dice has to count them, with `step`. A short formula can ask for the same thousands of dice thousands of times.
