// Calculator for the search box: "2+2", "15% * 80", "(3,5 + 1) ^ 2". Parses the text itself
// (no eval). Works in the page and in Node (tests).
(function (root) {
  const OPS = '+-*/^%×÷x';

  /** True when the text is worth trying as a sum: digits plus at least one operator. */
  function looksLikeMath(q) {
    const s = String(q).replace(/\s+/g, '');
    return /\d/.test(s) && /^[\d.,+\-*/^%×÷x()]+$/i.test(s) && /\d[\s]*[+\-*/^×÷x%]|[)%]/.test(s) && !/^\d+$/.test(s);
  }

  function tokenize(q) {
    let s = String(q).replace(/\s+/g, '').toLowerCase();
    // "2,5" is a decimal comma unless commas and dots are both used (1,000.5).
    if (s.includes(',') && s.includes('.')) s = s.replace(/,/g, '');
    else s = s.replace(/,/g, '.');
    const out = [];
    for (let i = 0; i < s.length;) {
      const num = /^\d*\.?\d+|^\d+\./.exec(s.slice(i));
      if (num) { out.push(+num[0]); i += num[0].length; continue; }
      const c = s[i];
      if (OPS.includes(c) || c === '(' || c === ')') { out.push({ '×': '*', x: '*', '÷': '/' }[c] || c); i++; continue; }
      return null;
    }
    return out;
  }

  /** The value of a sum, or null if it is not one. */
  function evaluate(q) {
    const tokens = tokenize(q);
    if (!tokens || !tokens.length) return null;
    let i = 0;
    const peek = () => tokens[i];
    const take = () => tokens[i++];

    function primary() {
      const tk = take();
      if (typeof tk === 'number') return tk;
      if (tk === '-') return -factor();
      if (tk === '+') return factor();
      if (tk === '(') {
        const v = expr();
        if (take() !== ')') throw 0;
        return v;
      }
      throw 0;
    }
    function postfix() {
      let v = primary();
      while (peek() === '%') { take(); v /= 100; }
      return v;
    }
    function factor() {
      const base = postfix();
      if (peek() === '^') { take(); return Math.pow(base, factor()); }
      return base;
    }
    function term() {
      let v = factor();
      while (peek() === '*' || peek() === '/' || peek() === '(' || typeof peek() === 'number') {
        const op = peek() === '*' || peek() === '/' ? take() : '*'; // "2(3)" multiplies
        const r = factor();
        v = op === '*' ? v * r : v / r;
      }
      return v;
    }
    function expr() {
      let v = term();
      while (peek() === '+' || peek() === '-') {
        const op = take();
        const r = term();
        v = op === '+' ? v + r : v - r;
      }
      return v;
    }
    try {
      const v = expr();
      return i === tokens.length && Number.isFinite(v) ? v : null;
    } catch {
      return null;
    }
  }

  /** A result as people write it in that language, without floating-point noise. */
  function format(v, lang = 'en') {
    const clean = Math.abs(v) >= 1e15 || (Math.abs(v) < 1e-6 && v !== 0) ? v.toExponential(6) : String(+v.toPrecision(12));
    return lang.startsWith('pt') ? clean.replace('.', ',') : clean;
  }

  const api = { looksLikeMath, evaluate, format };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Calc = api;
})(typeof window !== 'undefined' ? window : globalThis);
