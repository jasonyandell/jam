// The script: the whole language a mod can be written in. A mod is read here, never executed as JavaScript. It has no
// loops, no variables, no property access and no way to name anything not on these lists. If it is not here, it is no.
import { parseExpressionAt, tokenizer } from 'acorn';

const words = s => new Set(s.trim().split(/\s+/));
const SOUND = {
  calls: words('s sound note n stack cat slowcat fastcat seq sequence arrange run irand mod'),
  names: words('silence rand perlin sine saw tri square isaw cosine'),
  methods: words(`s sound note n gain velocity scale transpose scaleTranspose legato clip
    fast slow early late rev palindrome iter iterBack ply hurry inside outside zoom linger segment range swingBy swing
    euclid euclidRot struct mask off superimpose stack every firstOf lastOf when jux
    sometimesBy sometimes often rarely almostNever almostAlways degrade degradeBy add sub mul div floor round`),
};
const LOOK = {
  calls: words('osc noise voronoi shape gradient solid src hit loud bar time sin cos abs min max floor'),
  names: words('o0'),
  methods: words(`rotate scale pixelate repeat repeatX repeatY kaleid scroll scrollX scrollY
    posterize shift invert contrast brightness luma thresh color saturate hue colorama r g b
    add sub layer blend mult diff mask modulate modulateRepeat modulateRepeatX modulateRepeatY modulateKaleid
    modulateScrollX modulateScrollY modulateScale modulatePixelate modulateRotate modulateHue out`),
};
export const VOCABULARY = { sound: SOUND, look: LOOK };
const MAX = { code: 4000, nodes: 1200, depth: 60, number: 10000, string: 600, calls: { sound: 300, look: 50 } };
const MINI = /^[\w\s~<>[\]{}(),.*/!?@:|%#-]*$/;
const MATH = { '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => a / b, '%': (a, b) => a % b };
const no = why => { throw new Error(why); };

/** Read a mod and refuse anything that is not on the lists. Gives back a checked tree. */
export function read(kind, code) {
  const vocabulary = VOCABULARY[kind] ?? no('kind: sound or look');
  if (typeof code !== 'string' || !code.trim()) no('there is no code');
  if (code.length > MAX.code) no(`at most ${MAX.code} characters`);
  const options = { ecmaVersion: 2022, onComment: () => no('no comments, please: say it in the room instead') };
  let tree, rest;
  try { tree = parseExpressionAt(code, 0, options); rest = tokenizer(code.slice(tree.end), options); } catch (e) { no(e.message); }
  for (const t of rest) if (t.type.label !== ';' && t.type.label !== ')') no('one expression only, with nothing after it');
  let nodes = 0, calls = 0;
  const visit = (node, params, depth) => {
    if (++nodes > MAX.nodes || depth > MAX.depth) no('too much code for one mod');
    const go = (n, p = params) => visit(n, p, depth + 1);
    switch (node.type) {
      case 'Literal':
        if (typeof node.value === 'number') return Math.abs(node.value) <= MAX.number || no(`numbers go up to ${MAX.number}`);
        if (typeof node.value === 'boolean') return;
        if (typeof node.value !== 'string') no('only numbers, strings, true and false');
        if (node.value.length > MAX.string) no(`a string can be ${MAX.string} characters`);
        if (!MINI.test(node.value) || /\d{4}/.test(node.value)) no('a string can only hold mini-notation');
        return;
      case 'Identifier': return params.has(node.name) || vocabulary.names.has(node.name) || no(`there is no ${node.name}`);
      case 'UnaryExpression': return ['-', '+'].includes(node.operator) ? go(node.argument) : no(`${node.operator} is not in the script`);
      case 'BinaryExpression': if (!Object.hasOwn(MATH, node.operator)) no(`${node.operator} is not in the script`); go(node.left); return go(node.right);
      case 'ArrayExpression': return node.elements.forEach(e => e ? go(e) : no('a list has a hole in it'));
      case 'ArrowFunctionExpression': {
        if (node.async || node.expression !== true || node.params.length > 2 || node.params.some(p => p.type !== 'Identifier')) no('functions look like x => x.fast(2)');
        return go(node.body, new Set([...params, ...node.params.map(p => p.name)]));
      }
      case 'CallExpression': {
        if (++calls > MAX.calls[kind]) no('too many steps for one mod');
        if (node.optional) no('?. is not in the script');
        const f = node.callee;
        if (f.type === 'Identifier') vocabulary.calls.has(f.name) && !params.has(f.name) || no(`there is no ${f.name}()`);
        else if (f.type === 'MemberExpression' && !f.computed && !f.optional && f.property.type === 'Identifier') { vocabulary.methods.has(f.property.name) || no(`there is no .${f.property.name}()`); go(f.object); }
        else no('that kind of call is not in the script');
        return node.arguments.forEach(a => go(a));
      }
      default: no(`${node.type} is not in the script`);
    }
  };
  visit(tree, new Set(), 0);
  if (tree.type !== 'CallExpression' && tree.type !== 'Identifier') no('a mod is one pattern or one look');
  if (kind === 'look' && tree.callee?.property?.name !== 'out') no('a look ends in .out()');
  return tree;
}

/** Work out a checked tree. `words` holds the real functions; `isThing` says what may have methods called on it. */
export function work(tree, words, isThing) {
  const go = (node, scope) => {
    switch (node.type) {
      case 'Literal': return node.value;
      case 'Identifier': return scope.has(node.name) ? scope.get(node.name) : words[node.name];
      case 'UnaryExpression': return node.operator === '-' ? -number(go(node.argument, scope)) : number(go(node.argument, scope));
      case 'BinaryExpression': return MATH[node.operator](number(go(node.left, scope)), number(go(node.right, scope)));
      case 'ArrayExpression': return node.elements.map(e => go(e, scope));
      case 'ArrowFunctionExpression': return (...args) => go(node.body, new Map([...scope, ...node.params.map((p, i) => [p.name, args[i]])]));
      case 'CallExpression': {
        const f = node.callee;
        if (f.type === 'Identifier') return words[f.name](...node.arguments.map(a => go(a, scope)));
        const on = go(f.object, scope);
        if (!isThing(on)) no(`.${f.property.name}() only works on a pattern or a look`);
        return on[f.property.name](...node.arguments.map(a => go(a, scope)));
      }
    }
  };
  const number = v => typeof v === 'number' ? v : no('+ - * / % are for plain numbers: use .add() on patterns');
  return go(tree, new Map());
}
