// Small expression evaluator for the simulator. No JavaScript evaluation,
// property lookup, indexing, assignment, or access to browser globals.
export function evaluateExpression(input, variables = {}, functions = {}) {
 try {
  const text = String(input); if (text.length > 200000) return undefined;
  const tokens = []; let i = 0;
  while (i < text.length) {
   if (/\s/.test(text[i])) { i++; continue; }
   if (tokens.length >= 60000) return undefined;
   const c = text[i];
   if (c === '"' || c === "'") {
    const quote = c; let value = '', closed = false; i++;
    while (i < text.length) {
     let ch = text[i++]; if (ch === quote) { closed = true; break; }
     if (ch === '\\') {
      const escaped = text[i++], map = {n:'\n',r:'\r',t:'\t',b:'\b',f:'\f','\\':'\\','"':'"',"'":"'"};
      if (escaped === 'u') { const hex = text.slice(i,i+4); if (!/^[a-f\d]{4}$/i.test(hex)) return undefined; ch = String.fromCharCode(parseInt(hex,16)); i += 4; }
      else if (Object.hasOwn(map,escaped)) ch = map[escaped]; else return undefined;
     }
     value += ch;
    }
    if (!closed) return undefined; tokens.push({kind:'value',value}); continue;
   }
   const based = /^0(?:[xX][0-9a-fA-F]+|[bB][01]+|[oO][0-7]+)/.exec(text.slice(i));
   if (based) { tokens.push({kind:'value',value:Number(based[0])}); i += based[0].length; continue; }
   const number = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(text.slice(i));
   if (number) { tokens.push({kind:'value',value:Number(number[0])}); i += number[0].length; continue; }
   const name = /^[A-Za-z_]\w*/.exec(text.slice(i));
   if (name) { tokens.push({kind:'name',value:name[0]}); i += name[0].length; continue; }
   const op = /^(?:\*\*|\/\/|==|!=|<=|>=|<<|>>|&&|\|\||[+*/%(),!<>\-\[\]{}:&|^~])/.exec(text.slice(i));
   if (!op) return undefined; tokens.push({kind:'op',value:op[0]}); i += op[0].length;
  }
  let at = 0, depth = 0;
  const peek = () => tokens[at]?.kind === 'value' ? undefined : tokens[at]?.value;
  const eat = value => peek() === value ? (++at,true) : false;
  const fail = () => { throw Error('Unsupported simulator expression'); };
  // 값: 문자열·숫자·참거짓, 그리고 이 계산기가 만든 목록(배열)과 사전(프로토타입 없는 객체)만
  const isDict = v => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === null;
  const primitive = value => value === null || ['string','number','boolean'].includes(typeof value) || Array.isArray(value) || isDict(value) ? value : fail();
  const truthy = v => Array.isArray(v) ? v.length > 0 : isDict(v) ? Object.keys(v).length > 0 : !!v;
  const index = (v, k) => {
   if (Array.isArray(v) || typeof v === 'string') { if (typeof k !== 'number' || !Number.isInteger(k)) fail(); const n = k < 0 ? v.length + k : k; if (n < 0 || n >= v.length) fail(); return v[n]; }
   if (isDict(v)) { const key = String(k); if (!Object.hasOwn(v, key)) fail(); return v[key]; }
   fail();
  };
  const contains = (box, x) => Array.isArray(box) ? box.some(y => y === x) : typeof box === 'string' ? box.includes(String(x)) : isDict(box) ? Object.hasOwn(box, String(x)) : fail();
  function items(close) { const out = []; if (eat(close)) return out; do { if (out.length >= 10000) fail(); if (peek() === close) break; out.push(cond()); } while (eat(',')); if (!eat(close)) fail(); return out; }
  function atom() {
   if (++depth > 40) fail();
   try {
    const t = tokens[at++]; if (!t) fail();
    if (t.kind === 'value') return t.value;
    if (t.value === '(') { if (eat(')')) return []; const v = cond(); if (eat(')')) return v; if (!eat(',')) fail(); const rest = items(')'); return [v, ...rest]; }
    if (t.value === '[') return items(']');
    if (t.value === '{') { const d = Object.create(null); if (eat('}')) return d; do { if (peek() === '}') break; const k = cond(); if (!eat(':')) fail(); d[String(k)] = cond(); } while (eat(',')); if (!eat('}')) fail(); return d; }
    if (t.kind !== 'name') fail();
    if (['True','true','False','false'].includes(t.value)) return /^(True|true)$/.test(t.value);
    if (eat('(')) {
     if (!Object.hasOwn(functions,t.value) || typeof functions[t.value] !== 'function') fail();
     const args = items(')'); if (args.length > 32) fail();
     return primitive(functions[t.value](...args));
    }
    if (!Object.hasOwn(variables,t.value)) fail(); return primitive(variables[t.value]);
   } finally { depth--; }
  }
  function postfix() {
   let v = atom();
   while (eat('[')) {
    let k, slice = false, end;
    if (peek() !== ':') k = cond();
    if (eat(':')) { slice = true; if (peek() !== ']') end = cond(); }
    if (!eat(']')) fail();
    if (!slice) { v = index(v, k); continue; }
    if (!Array.isArray(v) && typeof v !== 'string') fail();
    const n = v.length, fix = x => x === undefined ? undefined : x < 0 ? Math.max(0, n + x) : Math.min(n, x);
    v = v.slice(fix(k) ?? 0, fix(end) ?? n);
   }
   return v;
  }
  function power() { const left = postfix(); return eat('**') ? Number(left) ** Number(unary()) : left; }
  function unary() { if (++depth > 40) fail(); try { if (eat('+')) return +unary(); if (eat('-')) return -unary(); if (eat('~')) return ~unary(); return power(); } finally { depth--; } }
  function product() { let v = unary(); while (['*','/','//','%'].includes(peek())) { const op = tokens[at++].value, r = unary(); if (op === '*') v = typeof v === 'string' && Number.isInteger(r) && r >= 0 && r * v.length <= 4096 ? v.repeat(r) : Number(v) * Number(r); else if (op === '/') v = Number(v) / Number(r); else if (op === '//') v = Math.floor(Number(v) / Number(r)); else v = ((Number(v) % Number(r)) + Number(r)) % Number(r); } return v; }
  function sum() { let v = product(); while (['+','-'].includes(peek())) { const op = tokens[at++].value, r = product(); v = op === '+' ? (typeof v === 'string' && typeof r === 'string' ? v + r : Array.isArray(v) && Array.isArray(r) ? v.concat(r) : Number(v) + Number(r)) : Number(v) - Number(r); } return v; }
  function shift() { let v = sum(); while (['<<','>>'].includes(peek())) { const op = tokens[at++].value, r = sum(); v = op === '<<' ? Number(v) * 2 ** Number(r) : Math.floor(Number(v) / 2 ** Number(r)); } return v; }
  function bitand() { let v = shift(); while (eat('&')) v = Number(v) & Number(shift()); return v; }
  function bitxor() { let v = bitand(); while (eat('^')) v = Number(v) ^ Number(bitand()); return v; }
  function bitor() { let v = bitxor(); while (eat('|')) v = Number(v) | Number(bitxor()); return v; }
  const same = (a, b) => Array.isArray(a) && Array.isArray(b) ? a.length === b.length && a.every((x, i) => same(x, b[i])) : a === b;
  function compare() {
   let left = bitor(), result = true, compared = false;
   for (;;) {
    let op = peek();
    const next = tokens[at + 1], nextName = next?.kind === 'name' ? next.value : null;
    if (op === 'not' && nextName === 'in') { at += 2; op = 'not in'; }
    else if (op === 'is' && nextName === 'not') { at += 2; op = '!='; }
    else if (op === 'is') { at++; op = '=='; }
    else if (['==','!=','<','>','<=','>=','in'].includes(op)) at++;
    else break;
    const right = bitor(); compared = true;
    const r = op === 'in' ? contains(right, left) : op === 'not in' ? !contains(right, left) : op === '==' ? same(left, right) : op === '!=' ? !same(left, right) : op === '<' ? left < right : op === '>' ? left > right : op === '<=' ? left <= right : left >= right;
    result = result && r; left = right;
   }
   return compared ? result : left;
  }
  function not() { if (++depth > 40) fail(); try { return eat('not') || eat('!') ? !truthy(not()) : compare(); } finally { depth--; } }
  function and() { let v = not(); while (eat('and') || eat('&&')) { const r = not(); v = truthy(v) ? r : v; } return v; }
  function or() { let v = and(); while (eat('or') || eat('||')) { const r = and(); v = truthy(v) ? v : r; } return v; }
  // 파이썬 조건식: A if 조건 else B
  function cond() { if (++depth > 40) fail(); try { const v = or(); if (!eat('if')) return v; const c = or(); if (!eat('else')) fail(); const e = cond(); return truthy(c) ? v : e; } finally { depth--; } }
  const value = cond(); if (at !== tokens.length || typeof value === 'number' && !Number.isFinite(value)) return undefined; return value;
 } catch { return undefined; }
}

export const pyTruthy = v => Array.isArray(v) ? v.length > 0 : (v !== null && typeof v === 'object') ? Object.keys(v).length > 0 : !!v;
