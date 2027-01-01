/**
 * A tiny, inert HTML reader.
 *
 * Imported HTML is untrusted data. This parser NEVER touches the DOM, never executes scripts and
 * never resolves resources (no images, fonts, iframes or stylesheets are fetched). It only builds a
 * lightweight tree of tags, attributes and decoded text so the HTML parser can read chat exports.
 */

export interface HtmlText {
  type: 'text';
  text: string;
}

export interface HtmlElement {
  type: 'element';
  tag: string;
  attrs: Record<string, string>;
  classes: string[];
  children: HtmlNode[];
}

export type HtmlNode = HtmlText | HtmlElement;

const VOID_ELEMENTS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

/** Subtree contents we never need: skip straight to the matching close tag. */
const SKIP_SUBTREES = new Set(['script', 'style', 'noscript', 'template', 'head', 'title', 'svg']);
const RAW_TEXT = new Set(['textarea']);

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
  ndash: '\u2013',
  mdash: '\u2014',
  hellip: '\u2026',
  lsquo: '\u2018',
  rsquo: '\u2019',
  ldquo: '\u201c',
  rdquo: '\u201d',
  laquo: '\u00ab',
  raquo: '\u00bb',
  bull: '\u2022',
  middot: '\u00b7',
  copy: '\u00a9',
  reg: '\u00ae',
  trade: '\u2122',
  times: '\u00d7',
  divide: '\u00f7',
  deg: '\u00b0',
  plusmn: '\u00b1',
  frac12: '\u00bd',
  frac14: '\u00bc',
  frac34: '\u00be',
  sup2: '\u00b2',
  sup3: '\u00b3',
  euro: '\u20ac',
  pound: '\u00a3',
  yen: '\u00a5',
  cent: '\u00a2',
  larr: '\u2190',
  rarr: '\u2192',
  uarr: '\u2191',
  darr: '\u2193',
  harr: '\u2194',
  hearts: '\u2665',
  ensp: '\u2002',
  emsp: '\u2003',
  thinsp: '\u2009',
  zwj: '\u200d',
  zwnj: '\u200c',
};

export function decodeEntities(text: string): string {
  if (!text.includes('&')) return text;
  return text.replace(/&(#[xX][0-9a-fA-F]{1,7}|#\d{1,8}|[a-zA-Z][a-zA-Z0-9]{1,31});/g, (match, entity: string) => {
    if (entity[0] === '#') {
      const isHex = entity[1] === 'x' || entity[1] === 'X';
      const code = Number.parseInt(isHex ? entity.slice(2) : entity.slice(1), isHex ? 16 : 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return match;
      try {
        return String.fromCodePoint(code);
      } catch {
        return match;
      }
    }
    const named = NAMED_ENTITIES[entity.toLowerCase()];
    return named ?? match;
  });
}

function isSpace(ch: string): boolean {
  return ch === ' ' || ch === '\n' || ch === '\t' || ch === '\r' || ch === '\f';
}

function appendChild(parent: HtmlElement, child: HtmlNode): void {
  if (child.type === 'text') {
    if (child.text === '') return;
    const last = parent.children[parent.children.length - 1];
    if (last && last.type === 'text') {
      last.text += child.text;
      return;
    }
  }
  parent.children.push(child);
}

function findRawClose(source: string, tag: string, from: number): number {
  // Find the end of the closing tag `</tag ...>` starting at `from`.
  const lower = source.toLowerCase();
  let idx = lower.indexOf(`</${tag}`, from);
  while (idx !== -1) {
    const after = lower.charCodeAt(idx + 2 + tag.length);
    // Ensure the tag name ended (next char is whitespace, '>' or '/')
    const nextChar = source[idx + 2 + tag.length];
    if (after === 32 || after === 62 || after === 9 || after === 10 || after === 13 || after === 47 || nextChar === undefined) {
      const gt = source.indexOf('>', idx);
      return gt === -1 ? source.length : gt + 1;
    }
    idx = lower.indexOf(`</${tag}`, idx + 2);
  }
  return source.length;
}

/**
 * Parse an HTML string into a lightweight node tree. Tolerant of malformed markup.
 */
export function parseHtmlLite(source: string): HtmlElement {
  const root: HtmlElement = { type: 'element', tag: '#root', attrs: {}, classes: [], children: [] };
  const stack: HtmlElement[] = [root];
  const len = source.length;
  let pos = 0;
  let textStart = 0;

  const flushText = (end: number) => {
    if (end > textStart) {
      const raw = source.slice(textStart, end);
      const decoded = decodeEntities(raw);
      appendChild(stack[stack.length - 1]!, { type: 'text', text: decoded.replace(/\r\n?/g, '\n') });
    }
  };

  while (pos < len) {
    const lt = source.indexOf('<', pos);
    if (lt === -1) break;
    pos = lt;

    // Comments
    if (source.startsWith('<!--', pos)) {
      flushText(pos);
      const end = source.indexOf('-->', pos + 4);
      pos = end === -1 ? len : end + 3;
      textStart = pos;
      continue;
    }

    const next = source[pos + 1];
    if (next === undefined) break;

    // Doctype / declarations / processing instructions
    if (next === '!' || next === '?') {
      flushText(pos);
      const end = source.indexOf('>', pos + 2);
      pos = end === -1 ? len : end + 1;
      textStart = pos;
      continue;
    }

    // Closing tag
    if (next === '/') {
      let i = pos + 2;
      let name = '';
      while (i < len && /[a-zA-Z0-9:-]/.test(source[i]!)) {
        name += source[i];
        i += 1;
      }
      const end = source.indexOf('>', i);
      if (end === -1) break;
      if (name) {
        flushText(pos);
        const tag = name.toLowerCase();
        for (let s = stack.length - 1; s >= 1; s -= 1) {
          if (stack[s]!.tag === tag) {
            stack.length = s;
            break;
          }
        }
        textStart = end + 1;
      }
      pos = end + 1;
      continue;
    }

    // Opening tag
    if (!/[a-zA-Z]/.test(next)) {
      // A stray '<' in text.
      pos += 1;
      continue;
    }

    flushText(pos);

    let i = pos + 1;
    let tagName = '';
    while (i < len && /[a-zA-Z0-9:-]/.test(source[i]!)) {
      tagName += source[i];
      i += 1;
    }
    const tag = tagName.toLowerCase();
    const attrs: Record<string, string> = {};
    let selfClosing = false;

    // Attributes
    while (i < len) {
      while (i < len && isSpace(source[i]!)) i += 1;
      const ch = source[i];
      if (ch === undefined) break;
      if (ch === '>') {
        i += 1;
        break;
      }
      if (ch === '/' && source[i + 1] === '>') {
        selfClosing = true;
        i += 2;
        break;
      }
      if (ch === '/') {
        i += 1;
        continue;
      }
      let attrName = '';
      while (i < len && !isSpace(source[i]!) && source[i] !== '=' && source[i] !== '>' && source[i] !== '/') {
        attrName += source[i];
        i += 1;
      }
      if (!attrName) {
        i += 1;
        continue;
      }
      while (i < len && isSpace(source[i]!)) i += 1;
      let value = '';
      if (source[i] === '=') {
        i += 1;
        while (i < len && isSpace(source[i]!)) i += 1;
        const quote = source[i];
        if (quote === '"' || quote === "'") {
          i += 1;
          const startVal = i;
          const endVal = source.indexOf(quote, startVal);
          if (endVal === -1) {
            value = source.slice(startVal);
            i = len;
          } else {
            value = source.slice(startVal, endVal);
            i = endVal + 1;
          }
        } else {
          const startVal = i;
          while (i < len && !isSpace(source[i]!) && source[i] !== '>') i += 1;
          value = source.slice(startVal, i);
        }
      }
      const key = attrName.toLowerCase();
      if (!(key in attrs)) attrs[key] = decodeEntities(value);
    }

    pos = i;

    // Skip raw subtrees entirely (scripts, styles, svg, head…)
    if (SKIP_SUBTREES.has(tag)) {
      pos = findRawClose(source, tag, pos);
      textStart = pos;
      continue;
    }

    const classAttr = attrs['class'];
    const element: HtmlElement = {
      type: 'element',
      tag,
      attrs,
      classes: classAttr ? classAttr.trim().split(/\s+/).filter(Boolean) : [],
      children: [],
    };

    if (tag === 'body') {
      // Parse body contents into root-ish flow: attach body as a regular child.
      appendChild(stack[stack.length - 1]!, element);
      if (!selfClosing && stack.length < 256) stack.push(element);
    } else {
      if (stack.length > 0) appendChild(stack[stack.length - 1]!, element);
      if (selfClosing || VOID_ELEMENTS.has(tag)) {
        // nothing to push
      } else if (RAW_TEXT.has(tag)) {
        const closeIdx = source.toLowerCase().indexOf(`</${tag}`, pos);
        if (closeIdx !== -1) {
          const raw = source.slice(pos, closeIdx);
          appendChild(element, { type: 'text', text: decodeEntities(raw) });
          const gt = source.indexOf('>', closeIdx);
          pos = gt === -1 ? len : gt + 1;
        } else {
          appendChild(element, { type: 'text', text: decodeEntities(source.slice(pos)) });
          pos = len;
        }
      } else if (stack.length < 256) {
        stack.push(element);
      }
    }
    textStart = pos;
  }

  // Trailing text (rare, e.g. unclosed tags at EOF)
  if (textStart < len) flushText(len);
  return root;
}

/* ------------------------------------------------------------------------- */
/*  Query helpers                                                            */
/* ------------------------------------------------------------------------- */

export interface WalkOptions {
  /** Do not descend into elements matching this predicate. */
  prune?: (el: HtmlElement) => boolean;
}

export function hasClass(el: HtmlElement, className: string): boolean {
  return el.classes.includes(className);
}

export function hasAnyClass(el: HtmlElement, classNames: readonly string[]): boolean {
  for (const c of classNames) if (el.classes.includes(c)) return true;
  return false;
}

export function findAll(
  root: HtmlElement,
  predicate: (el: HtmlElement) => boolean,
  options?: WalkOptions,
): HtmlElement[] {
  const out: HtmlElement[] = [];
  const visit = (node: HtmlElement) => {
    for (const child of node.children) {
      if (child.type !== 'element') continue;
      if (predicate(child)) out.push(child);
      if (options?.prune && options.prune(child)) continue;
      visit(child);
    }
  };
  visit(root);
  return out;
}

export function findFirst(
  root: HtmlElement,
  predicate: (el: HtmlElement) => boolean,
  options?: WalkOptions,
): HtmlElement | null {
  let found: HtmlElement | null = null;
  const visit = (node: HtmlElement) => {
    if (found) return;
    for (const child of node.children) {
      if (child.type !== 'element') continue;
      if (predicate(child)) {
        found = child;
        return;
      }
      if (options?.prune && options.prune(child)) continue;
      visit(child);
      if (found) return;
    }
  };
  visit(root);
  return found;
}

/** Concatenated text content of a node (no extra whitespace added). */
export function textContent(node: HtmlNode): string {
  if (node.type === 'text') return node.text;
  let out = '';
  for (const child of node.children) out += textContent(child);
  return out;
}

export function innerTextTrimmed(el: HtmlElement): string {
  return textContent(el).replace(/\s+/g, ' ').trim();
}
