/** The tree of a formula, made from what the grammar of the specification read, and not by the reader. */
const SKIPPED = new Set(['_', 'EndWord', 'Open', 'End', 'Span', 'WordChar', 'Reserved', 'PlaceWord']);
const SIGNS = { '−': '-', '–': '-', '×': '*', '÷': '/', '≥': '>=', '≤': '<=', '≠': '!=' };
const plain = (sign) => SIGNS[sign] ?? sign.toLowerCase();

/** The parts of a rule in their order: other rules, and the texts between them. */
function piecesOf(node) {
  const pieces = [];
  let at = node.start;
  const text = (end) => {
    const between = node.text.slice(at - node.start, end - node.start).trim();
    if (between !== '') pieces.push(plain(between));
  };
  for (const part of node.parts) {
    if (part.start > at) text(part.start);
    if (!SKIPPED.has(part.rule)) pieces.push(part);
    at = Math.max(at, part.end);
  }
  text(node.end);
  return pieces;
}

const rulesIn = (node, ...names) => piecesOf(node).filter((piece) => names.includes(piece.rule));
const make = (type, { start, end }, fields) => ({ type, start, end, ...fields });
const place = ({ start, end }) => ({ start, end });
const numberOf = (node) => make('number', node, { value: Number(node.text.replace(/^[−–]/, '-')) });
const binary = (operator, left, right) => ({ type: 'binary', start: left.start, end: right.end, operator, left, right });

/** `A (sign B)*`, from the left. */
function chain(node) {
  const [first, ...others] = piecesOf(node);
  let left = tree(first);
  for (let i = 0; i < others.length; i += 2) {
    const sign = others[i];
    left = binary(typeof sign === 'string' ? sign : plain(sign.text), left, tree(others[i + 1]));
  }
  return left;
}

function textOf(node) {
  if (node.text[0] === '"') return node.text.slice(1, -1).replace(/\\(.)/g, '$1');
  return node.text.slice(1, -1);
}
const wordOf = (node) => {
  const [inside] = node.parts;
  if (node.rule === 'Text') return textOf(node);
  if (node.rule === 'Word' || !inside) return node.text;
  return wordOf(inside);
};

const inParentheses = (node) => tree(rulesIn(node, 'Expression')[0]);
const program = (node) => ({
  declarations: rulesIn(node, 'Declaration').map((declaration) => {
    const [name] = rulesIn(declaration, 'NewName');
    const [parameters] = rulesIn(declaration, 'Parameters');
    return {
      ...place(declaration), name: name.text, at: place(name),
      parameters: parameters ? piecesOf(parameters).filter((piece) => piece.rule).map(parameterOf) : null,
      value: inParentheses(declaration),
    };
  }),
  result: inParentheses(node),
});

function parameterOf(node) {
  const [name] = rulesIn(node, 'NewName');
  const [standard] = rulesIn(node, 'Default');
  const kind = node.rule === 'SetName' ? 'set' : /\)$/.test(node.text) && !standard ? 'rolled' : 'value';
  return { ...place(node), name: name.text, kind, standard: standard ? inParentheses(standard) : null };
}

function conditionOf(node) {
  const [sign, value] = piecesOf(node);
  if (sign.rule === 'Condition') return conditionOf(sign);
  if (sign.rule === 'ConditionWord') return make('word', node, { word: sign.text.toLowerCase() });
  if (sign.rule === 'Comparator' || sign.rule === 'Order') return make('compare', node, { operator: plain(sign.text), value: tree(value) });
  if (node.rule === 'CaseTest' && typeof sign === 'string') return make('word', node, { word: sign });
  const [one, dots, other] = piecesOf(node);
  return make('is', node, { value: dots === '..' ? binary('..', tree(one), tree(other)) : tree(sign) });
}
const conditions = (node, list = [conditionOf(node)]) => make('conditions', node, { conditions: list });

function targetOf(node) {
  const [targets] = node.rule === 'Targets' ? [node] : rulesIn(node, 'Targets');
  return targets ? conditions(node, rulesIn(targets, 'Listed').map(conditionOf)) : conditions(node);
}

const argument = (name, value) => ({ ...place(value), name, value });

function argumentOf(node) {
  const [first, colon, last] = piecesOf(node);
  const value = colon === ':' ? last : first;
  return { ...place(node), name: colon === ':' ? first.text : null, value: value.rule === 'Targets' ? targetOf(value) : valueOf(value) };
}

function valueOf(node) {
  const [first] = piecesOf(node);
  if (first.rule === 'Expression') return tree(first);
  if (first.rule !== 'Lambda') return conditions(node);
  return make('lambda', node, { parameters: rulesIn(first, 'NewName').map(({ text }) => text), body: inParentheses(first) });
}
const argumentsOf = (node) => rulesIn(node, 'Arguments').flatMap((list) => rulesIn(list, 'Argument')).map(argumentOf);
const casesOf = (node) => rulesIn(node, 'Case').map((one) => {
  const [test] = piecesOf(one);
  return { ...place(one), test: test.rule === 'CaseTest' ? conditionOf(test) : null, value: inParentheses(one) };
});

const NAMES = {
  kh: 'keepHighest', kl: 'keepLowest', km: 'keepMiddle', dh: 'dropHighest', dl: 'dropLowest', mi: 'atLeast', ma: 'atMost',
  crit: 'critical', fumble: 'fumble', sa: 'sortUp', sd: 'sortDown', r: 'reroll', ro: 'rerollOnce', u: 'rerollRepeated', uo: 'rerollRepeatedOnce',
  '!': 'explode', '!!': 'compound', '!p': 'penetrate', '!!p': 'compoundPenetrate',
  '!o': 'explodeOnce', '!!o': 'compoundOnce', '!po': 'penetrateOnce', '!!po': 'compoundPenetrateOnce',
};

/** The aliases of a `Suffixes`, on what is before them. */
function aliased(of, node) {
  let result = of;
  for (const suffix of piecesOf(node)) {
    const pieces = piecesOf(suffix);
    const [alias] = pieces;
    const values = pieces.slice(1);
    let name = NAMES[alias];
    let args = [];
    if (suffix.rule === 'CountSuffix') {
      name = 'count';
      args = values.filter((piece) => piece.rule).map((value, i) => argument(i === 0 ? 'on' : 'fail', targetOf(value)));
    } else if (alias === 'k' && values.length === 2) {
      name = 'keep';
      const on = { start: values[0].start, end: values[1].end };
      args = [argument('on', conditions(on, [make('compare', on, { operator: plain(values[0].text), value: tree(values[1]) })]))];
    } else {
      if (alias === 'k') name = 'keepHighest';
      const key = { Amount: 'amount', Bound: 'value', Target: 'on' };
      args = values.map((value) => argument(key[value.rule], value.rule === 'Target' ? targetOf(value) : tree(value)));
    }
    const at = { start: suffix.start, end: suffix.start + alias.length };
    result = { type: 'call', start: of.start, end: suffix.end, form: 'alias', name, at, program: false, of: result, args, cases: null };
  }
  return result;
}

function facesOf(node) {
  const pieces = piecesOf(node);
  const [first] = pieces;
  const at = { type: 'faces', ...place(node) };
  if (first === '%') return { ...at, kind: 'percent', count: 100 };
  if (first === 'f') return { ...at, kind: 'fate', count: 3 };
  if (first.rule === 'Digits') return { ...at, kind: 'number', count: Number(first.text) };
  if (first === '(') return { ...at, kind: 'expression', value: inParentheses(node) };
  return { ...at, kind: 'list', faces: rulesIn(node, 'Face').map(faceOf) };
}

function faceOf(node) {
  const [value] = rulesIn(node, 'FaceValue');
  const [weight] = rulesIn(node, 'Weight');
  const wholes = rulesIn(value, 'Whole');
  const shows = wholes.length === 2
    ? { from: numberOf(wholes[0]).value, to: numberOf(wholes[1]).value }
    : rulesIn(value, 'FaceTerm').map((term) => {
      const [first] = piecesOf(term);
      if (first.rule === 'Whole') return numberOf(first);
      if (first === '(') return make('expression', term, { value: inParentheses(term) });
      const [times] = rulesIn(term, 'Digits');
      return make('symbol', term, { symbol: wordOf(first), times: times ? Number(times.text) : 1, quoted: first.rule === 'Text' });
    });
  return { ...place(node), shows, weight: weight ? tree(weight) : null };
}

function memberOf(of, node) {
  const [, name, ...others] = piecesOf(node);
  const at = { start: of.start, end: node.end };
  if (name === 'score' || (typeof name === 'string')) throw new Error(`Unexpected member ${name}`);
  if (name.rule === 'Cases') {
    const dot = node.text.search(/score/i) + node.start;
    return { type: 'call', ...at, form: 'method', name: 'score', at: { start: dot, end: dot + 5 }, program: false, of, args: [], cases: casesOf(name) };
  }
  if (others.length === 0) return { type: 'member', ...at, of, name: wordOf(name), at: place(name) };
  const call = { type: 'call', start: of.start, end: others[0].end, form: 'method', name: wordOf(name), at: place(name), program: false, of, args: argumentsOf(node), cases: null };
  return aliased(call, others[1]);
}

/** The node of a rule that is an expression. */
function tree(node) {
  const pieces = piecesOf(node);
  const [first, second, third] = pieces;
  switch (node.rule) {
    case 'Fallback': case 'Or': case 'And': case 'Range': case 'Sum': case 'Product': case 'Power': return chain(node);
    case 'Conditional': {
      if (!second) return tree(first);
      return make('conditional', node, { test: tree(first), yes: tree(third), no: tree(pieces[4]) });
    }
    case 'Choice': {
      let value = tree(first);
      for (const cases of rulesIn(node, 'Cases')) value = { type: 'switch', start: node.start, end: cases.end, value, cases: casesOf(cases) };
      return value;
    }
    case 'Repeat': return second ? make('repeat', node, { times: tree(first), body: tree(third) }) : tree(first);
    case 'Not': return first === 'not' ? make('not', node, { value: tree(second) }) : tree(first);
    case 'Comparison': {
      if (!second) return tree(first);
      const left = tree(first);
      const inside = piecesOf(second);
      if (second.rule === 'Compare') return binary(plain(inside[0].text), left, tree(inside[1]));
      if (second.rule === 'Within') return make('in', node, { value: left, list: tree(inside[1]) });
      const [order] = rulesIn(second, 'Order');
      const [target, step] = rulesIn(second, 'Range');
      return make('check', node, { total: left, operator: order ? plain(order.text) : '>=', target: tree(target), step: step ? tree(step) : null });
    }
    case 'Unary': {
      const sign = typeof first === 'string' ? first : first.rule === 'Minus' ? '-' : null;
      return sign ? make('sign', node, { operator: sign, value: tree(second) }) : tree(first);
    }
    case 'Value': {
      let value = tree(first);
      for (const part of pieces.slice(1)) {
        value = part.rule === 'Label' ? { type: 'label', start: node.start, end: part.end, of: value, label: part.text.slice(1, -1).trim() } : memberOf(value, part);
      }
      return value;
    }
    case 'Head': return second ? aliased(tree(first), second) : tree(first);
    case 'Dice': {
      const [amount] = rulesIn(node, 'Digits', 'Group');
      return make('dice', node, { amount: amount ? tree(amount) : null, faces: facesOf(rulesIn(node, 'Faces')[0]) });
    }
    case 'Set': return make('set', node, { items: rulesIn(node, 'Expression').map(tree) });
    case 'Group': return make('group', node, {
      items: rulesIn(node, 'GroupItem').map((item) => {
        const [title] = rulesIn(item, 'Title');
        return { ...place(item), title: title ? wordOf(title) : null, value: inParentheses(item) };
      }),
    });
    case 'Call': {
      const [name] = rulesIn(node, 'Word');
      const at = { start: node.start, end: name.end };
      return make('call', node, { form: 'call', name: name.text, at, program: first === '@', of: null, args: argumentsOf(node), cases: null });
    }
    case 'Block': return make('block', node, program(rulesIn(node, 'Program')[0]));
    case 'Table': return make('table', node, { name: node.text.slice(2, -2).trim() });
    case 'Template': return make('template', node, { parts: templateParts(node) });
    case 'Text': return make('text', node, { value: textOf(node) });
    case 'ProgramName': return make('name', node, { name: wordOf(second), program: true });
    case 'Name': return make('name', node, { name: node.text, program: false });
    case 'Digits': case 'Loose': case 'Signed': case 'Edge': case 'Whole': case 'Number': return numberOf(node);
    case 'Amount': case 'Bound': case 'Weight': return first === '(' ? tree(second) : tree(first);
    case 'Expression': case 'Rolled': case 'Plain': return tree(first);
    default: throw new Error(`No node for ${node.rule}`);
  }
}

function templateParts(node) {
  const parts = [];
  let at = node.start + 2;
  let value = '';
  let from = at;
  const flush = (end) => {
    if (value !== '') parts.push({ type: 'text', start: from, end, value });
    value = '';
  };
  const add = (end) => {
    value += node.text.slice(at - node.start, end - node.start);
  };
  for (const inside of rulesIn(node, 'Inside')) {
    add(inside.start);
    if (inside.text[0] === '\\') {
      value += inside.text[1];
    } else {
      flush(inside.start);
      parts.push(inParentheses(inside));
      from = inside.end;
    }
    at = inside.end;
  }
  add(node.end - 1);
  flush(node.end - 1);
  return parts;
}

/** The whole tree, as `read` gives it. */
export function treeOf(formula) {
  const [title] = rulesIn(formula, 'Title');
  return { type: 'formula', start: formula.start, end: formula.end, title: title ? wordOf(title) : null, ...program(rulesIn(formula, 'Program')[0]) };
}
