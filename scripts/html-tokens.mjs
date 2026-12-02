// A small HTML tokenizer and tree builder for the build gate (check-dist.mjs).
// It follows the HTML tokenizer where the gate depends on it: tag and
// attribute names end at whitespace, "/", ">" (and "=" for names); "/" between
// attributes is a separator; values may be double-quoted, single-quoted or
// unquoted; a quoted value may be followed directly by the next attribute;
// names are lower-cased; character references are decoded with the full HTML
// table (the `entities` package, attribute rules for attribute values);
// comments, bogus comments and CDATA sections are skipped; script, style,
// textarea, title, xmp, iframe, noembed, noframes and noscript hold raw text.
// Duplicate attributes are kept and flagged (a browser uses the first one).
// The tree builder knows void elements, honours "/>" inside svg and math, and
// closes an open element on its end tag; it does not implement the full
// tree-construction algorithm, which the site's own output never needs.
import { decodeHTML, decodeHTMLAttribute } from 'entities';

const WS = /[\t\n\f\r ]/;
const RAW_TEXT = new Set(['script', 'style', 'textarea', 'title', 'xmp', 'iframe', 'noembed', 'noframes', 'noscript']);
export const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'keygen', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
const FOREIGN = new Set(['svg', 'math']);

/** Decodes character references in text content. */
export const decodeText = (s) => decodeHTML(s);
/** Decodes character references in an attribute value. */
export const decodeAttr = (s) => decodeHTMLAttribute(s);

/**
 * Tokenizes markup into start tags, end tags and text.
 * Start tag: { type: 'start', name, attrs: [{ name, value, raw, quoted }], selfClosing, duplicates: [names], start, end }
 * End tag: { type: 'end', name, start, end }; text: { type: 'text', text (decoded), raw, start, end }.
 * Raw-text element content is one text token with `rawText: true` (not decoded).
 */
export function tokenize(src) {
  const out = [];
  let i = 0;
  const n = src.length;
  let textStart = 0;
  const flushText = (to) => {
    if (to > textStart) {
      const raw = src.slice(textStart, to);
      out.push({ type: 'text', raw, text: decodeText(raw), start: textStart, end: to });
    }
  };
  while (i < n) {
    if (src[i] !== '<') { i++; continue; }
    const next = src[i + 1] ?? '';
    if (src.startsWith('<!--', i)) {
      flushText(i);
      // "<!-->" and "<!--->" end at once; otherwise the comment ends at "-->"
      // (or "--!>"), or at the end of the input.
      let j;
      if (src.startsWith('<!-->', i)) j = i + 5;
      else if (src.startsWith('<!--->', i)) j = i + 6;
      else {
        const a = src.indexOf('-->', i + 4);
        const b = src.indexOf('--!>', i + 4);
        const ends = [a < 0 ? Infinity : a + 3, b < 0 ? Infinity : b + 4];
        j = Math.min(...ends);
        if (j === Infinity) j = n;
      }
      out.push({ type: 'comment', start: i, end: j });
      i = textStart = j;
      continue;
    }
    if (src.startsWith('<![CDATA[', i)) {
      flushText(i);
      const e = src.indexOf(']]>', i + 9);
      const j = e < 0 ? n : e + 3;
      const raw = src.slice(i + 9, e < 0 ? n : e);
      out.push({ type: 'text', raw, text: raw, cdata: true, start: i, end: j });
      i = textStart = j;
      continue;
    }
    if (next === '!' || next === '?' || (next === '/' && src[i + 2] === '>')) {
      // Bogus comment (doctype included) up to the next ">".
      flushText(i);
      const e = src.indexOf('>', i + 2);
      const j = e < 0 ? n : e + 1;
      out.push({ type: 'comment', start: i, end: j });
      i = textStart = j;
      continue;
    }
    const isEnd = next === '/';
    const nameStart = isEnd ? i + 2 : i + 1;
    if (!/[A-Za-z]/.test(src[nameStart] ?? '')) { i++; continue; }
    flushText(i);
    let j = nameStart;
    while (j < n && !WS.test(src[j]) && src[j] !== '/' && src[j] !== '>') j++;
    const name = src.slice(nameStart, j).toLowerCase();
    const attrs = [];
    const seen = new Set();
    const duplicates = [];
    let selfClosing = false;
    // Attributes.
    for (;;) {
      while (j < n && (WS.test(src[j]) || (src[j] === '/' && src[j + 1] !== '>'))) j++;
      if (j >= n) break;
      if (src[j] === '/' && src[j + 1] === '>') { selfClosing = true; j += 2; break; }
      if (src[j] === '>') { j++; break; }
      const an = j;
      j++; // the first character may be "="
      while (j < n && !WS.test(src[j]) && src[j] !== '/' && src[j] !== '>' && src[j] !== '=') j++;
      const aname = src.slice(an, j).toLowerCase();
      while (j < n && WS.test(src[j])) j++;
      let raw = '';
      let quoted = null;
      if (src[j] === '=') {
        j++;
        while (j < n && WS.test(src[j])) j++;
        const q = src[j];
        if (q === '"' || q === "'") {
          const e = src.indexOf(q, j + 1);
          raw = src.slice(j + 1, e < 0 ? n : e);
          quoted = q;
          j = e < 0 ? n : e + 1;
        } else {
          const s = j;
          while (j < n && !WS.test(src[j]) && src[j] !== '>') j++;
          raw = src.slice(s, j);
        }
      }
      if (seen.has(aname)) duplicates.push(aname);
      seen.add(aname);
      attrs.push({ name: aname, value: decodeAttr(raw), raw, quoted });
    }
    if (isEnd) {
      out.push({ type: 'end', name, start: i, end: j });
      i = textStart = j;
      continue;
    }
    out.push({ type: 'start', name, attrs, duplicates, selfClosing, start: i, end: j });
    i = textStart = j;
    if (RAW_TEXT.has(name) && !selfClosing) {
      // Raw text up to "</name" followed by whitespace, "/" or ">".
      const re = new RegExp(`</${name}(?=[\\t\\n\\f\\r />])`, 'gi');
      re.lastIndex = j;
      const m = re.exec(src);
      const e = m ? m.index : n;
      if (e > j) out.push({ type: 'text', raw: src.slice(j, e), text: src.slice(j, e), rawText: true, start: j, end: e });
      if (!m) out.push({ type: 'unterminated', name, start: i, end: n });
      i = textStart = e;
    }
  }
  flushText(n);
  return out;
}

/** First value of an attribute (as a browser reads it), or undefined. */
export const attr = (el, name) => el.attrs.find((a) => a.name === name)?.value;
/** Class tokens of an element. */
export const classes = (el) => (attr(el, 'class') ?? '').split(/[\t\n\f\r ]+/).filter(Boolean);

/**
 * Builds a tree: { type: 'root', children } with elements
 * { type: 'element', name, attrs, duplicates, parent, children, token } and
 * text nodes { type: 'text', text, raw, rawText, parent }.
 */
export function parseTree(src) {
  const root = { type: 'root', name: '#root', attrs: [], children: [], parent: null, unterminated: [] };
  const stack = [root];
  let foreign = 0;
  const top = () => stack[stack.length - 1];
  for (const t of tokenize(src)) {
    if (t.type === 'unterminated') root.unterminated.push(t.name);
    else if (t.type === 'text') top().children.push({ type: 'text', text: t.text, raw: t.raw, rawText: !!t.rawText, parent: top() });
    else if (t.type === 'start') {
      // Implied end tags the site's markup relies on.
      if ((t.name === 'dd' || t.name === 'dt') && ['dd', 'dt'].includes(top().name)) stack.pop();
      if (t.name === 'li' && top().name === 'li') stack.pop();
      const el = { type: 'element', name: t.name, attrs: t.attrs, duplicates: t.duplicates, parent: top(), children: [], token: t };
      top().children.push(el);
      const closes = VOID.has(t.name) || (t.selfClosing && (foreign > 0 || FOREIGN.has(t.name)));
      if (!closes) {
        stack.push(el);
        if (FOREIGN.has(t.name)) foreign++;
      }
    } else if (t.type === 'end') {
      for (let k = stack.length - 1; k > 0; k--) {
        if (stack[k].name === t.name) {
          for (let m = stack.length - 1; m >= k; m--) if (FOREIGN.has(stack[m].name)) foreign--;
          stack.length = k;
          break;
        }
      }
    }
  }
  return root;
}

/** All elements in document order. */
export function elements(node, out = []) {
  for (const c of node.children ?? []) {
    if (c.type === 'element') {
      out.push(c);
      elements(c, out);
    }
  }
  return out;
}

/** Concatenated text of a subtree, text nodes joined by a space; skips the named elements. */
export function textOf(node, skip = new Set()) {
  const parts = [];
  const visit = (n) => {
    for (const c of n.children ?? []) {
      if (c.type === 'text') parts.push(c.text);
      else if (c.type === 'element' && !skip.has(c)) {
        if (c.name === 'script' || c.name === 'style' || c.name === 'template' || c.name === 'head') continue;
        visit(c);
      }
    }
  };
  visit(node);
  return parts.join(' ');
}

/** Normalises text for name matching: NFKC, invisible characters dropped, whitespace collapsed. */
export const normalizeText = (s) =>
  s.normalize('NFKC').replace(/[­᠎​-‏⁠-⁤﻿]/g, '').replace(/\s+/g, ' ').trim();
