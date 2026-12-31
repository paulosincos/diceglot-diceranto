/** The limits of a roll, from the table of `spec/semantics.md`. */
export interface Limits {
  /** Dice in a formula, with the ones that are rolled again. */
  readonly dice: number;
  /** Faces of a die, with their weights. */
  readonly faces: number;
  /** Each operation, call and line, and each piece that an operation goes through. */
  readonly steps: number;
  /** Characters of a text that the formula makes. */
  readonly text: number;
  /** Lines of a result, all levels together. */
  readonly lines: number;
  /** Tries of `until`, and of each die that explodes or rolls again. */
  readonly tries: number;
  /** Levels of functions that call themselves. */
  readonly levels: number;
  /** Parts of a calculation inside of each other, with the ones of the functions that it calls. */
  readonly depth: number;
}

export const LIMITS: Limits = { dice: 10000, faces: 1000000000, steps: 100000, text: 1000, lines: 100, tries: 1000, levels: 100, depth: 500 };
