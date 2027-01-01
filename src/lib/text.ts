/**
 * Deterministic text analysis helpers shared by parsers and the analytics engine.
 * No DOM, no network, no randomness.
 */

export const CUSTOM_EMOJI_TOKEN_RE = /<a?:([A-Za-z0-9_~]{2,32}):(\d+)>/g;
const CUSTOM_EMOJI_SHORTCODE_RE = /:([A-Za-z_][A-Za-z0-9_~]{1,31}):/g;
const MARKDOWN_LINK_RE = /\[([^\]\n]*)\]\((https?:\/\/[^\s)]+)\)/g;
const BARE_URL_RE = /https?:\/\/[^\s<>"'`)\]]+/g;
const MENTION_TOKEN_RE = /<@[!&]?\d+>|<#\d+>/g;
const ROLE_AND_EVERYONE_RE = /(?:^|\s)@(everyone|here)\b/g;
const WORD_RE = /[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu;
const LETTER_RE = /\p{L}/gu;

export function foldApostrophes(text: string): string {
  return text.replace(/[’‘`´]/g, "'");
}

/** Convert Discord custom emoji tokens (`<:name:id>`) to `:name:` shortcodes. */
export function normalizeCustomEmoji(text: string): string {
  return text.replace(CUSTOM_EMOJI_TOKEN_RE, (_m, name: string) => `:${name}:`);
}

/** Plain text version of content: custom emoji tokens become `:name:` shortcodes. */
export function toReadableText(text: string): string {
  return normalizeCustomEmoji(text).replace(/\r\n?/g, '\n');
}

export function countCodePoints(text: string): number {
  let count = 0;
  for (const _ of text) count += 1;
  return count;
}

export function charCount(content: string): number {
  return countCodePoints(content.trim());
}

/**
 * Count links in a message: markdown links plus bare URLs outside markdown links.
 */
export function countLinks(content: string): number {
  let count = 0;
  const withoutMarkdown = content.replace(MARKDOWN_LINK_RE, () => {
    count += 1;
    return ' ';
  });
  const bare = withoutMarkdown.match(BARE_URL_RE);
  if (bare) count += bare.length;
  return count;
}

export function countMentions(content: string): number {
  let count = 0;
  const tokens = content.match(MENTION_TOKEN_RE);
  if (tokens) count += tokens.length;
  const roles = content.match(ROLE_AND_EVERYONE_RE);
  if (roles) count += roles.length;
  return count;
}

/** Remove links, mentions, custom emoji shortcodes and markdown noise before word tokenisation. */
export function cleanForWords(content: string): string {
  return normalizeCustomEmoji(content)
    .replace(MARKDOWN_LINK_RE, ' ')
    .replace(BARE_URL_RE, ' ')
    .replace(MENTION_TOKEN_RE, ' ')
    .replace(/@(everyone|here)\b/g, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[`*_~|>#]/g, ' ');
}

/** Lowercased word tokens. Keeps internal apostrophes ("don't"), splits on everything else. */
export function tokenizeWords(cleanedContent: string): string[] {
  const text = foldApostrophes(cleanForWords(cleanedContent));
  const matches = text.match(WORD_RE);
  if (!matches) return [];
  return matches.map((w) => w.toLocaleLowerCase());
}

export function wordCount(content: string): number {
  return tokenizeWords(content).length;
}

export function hasQuestion(content: string): boolean {
  const withoutLinks = content.replace(MARKDOWN_LINK_RE, ' ').replace(BARE_URL_RE, ' ');
  return /[?？]/.test(withoutLinks);
}

export function isShoutyMessage(content: string): boolean {
  const letters = content.match(LETTER_RE);
  if (!letters || letters.length < 4) return false;
  let upper = 0;
  for (const ch of letters) {
    if (ch === ch.toLocaleUpperCase() && ch !== ch.toLocaleLowerCase()) upper += 1;
  }
  return upper / letters.length >= 0.6;
}

export function isAllLowercase(content: string): boolean {
  const letters = content.match(LETTER_RE);
  if (!letters || letters.length === 0) return false;
  for (const ch of letters) {
    if (ch !== ch.toLocaleLowerCase() && ch === ch.toLocaleUpperCase()) return false;
  }
  return true;
}

export function countExclamations(content: string): number {
  const matches = content.match(/[!！]/g);
  return matches ? matches.length : 0;
}

export function hasEllipsis(content: string): boolean {
  return content.includes('...') || content.includes('…');
}

export function lineCount(content: string): number {
  if (content.trim() === '') return 0;
  return content.split(/\r?\n/).length;
}

export function endsWithEllipsis(content: string): boolean {
  return /(?:\.\.\.|…)\s*$/.test(content);
}

/* ------------------------------------------------------------------------- */
/*  Emoji                                                                    */
/* ------------------------------------------------------------------------- */

export interface EmojiExtraction {
  /** Unicode emoji graphemes counted, in order of appearance. */
  unicode: string[];
  /** Custom emoji shortcode names (without colons), in order of appearance. */
  custom: string[];
}

const segmenter: Intl.Segmenter | null =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null;

const EXT_PICT_RE = /\p{Extended_Pictographic}/u;
const REGIONAL_RE = /\p{Regional_Indicator}/u;
const KEYCAP_RE = /\u20E3/;

function isEmojiGrapheme(grapheme: string): boolean {
  if (EXT_PICT_RE.test(grapheme)) return true;
  if (REGIONAL_RE.test(grapheme)) return true;
  if (KEYCAP_RE.test(grapheme) && /^[0-9#*]/.test(grapheme)) return true;
  return false;
}

const FALLBACK_EMOJI_RE =
  /(?:\p{Regional_Indicator}{2}|[0-9#*]\uFE0F?\u20E3|(?:\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?)*))/gu;

/**
 * Extract Unicode emoji graphemes and Discord custom emoji shortcodes from a message.
 * Works on normalised content (tokens already converted with `normalizeCustomEmoji`).
 */
export function extractEmoji(content: string): EmojiExtraction {
  const text = normalizeCustomEmoji(content);
  const custom: string[] = [];
  const withoutCustom = text.replace(CUSTOM_EMOJI_SHORTCODE_RE, (_m, name: string) => {
    custom.push(name.toLocaleLowerCase());
    return ' ';
  });

  const unicode: string[] = [];
  if (segmenter) {
    for (const seg of segmenter.segment(withoutCustom)) {
      const g = seg.segment;
      // Skip plain ASCII fast-path.
      if (g.length === 1 && g.charCodeAt(0) < 0x80) continue;
      if (isEmojiGrapheme(g)) unicode.push(g);
    }
  } else {
    const matches = withoutCustom.match(FALLBACK_EMOJI_RE);
    if (matches) unicode.push(...matches);
  }
  return { unicode, custom };
}

/* ------------------------------------------------------------------------- */
/*  Hashing                                                                  */
/* ------------------------------------------------------------------------- */

/** cyrb53-style 53-bit string hash rendered in base36. Deterministic across platforms. */
export function hashString(str: string, seed = 0): string {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i += 1) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** Build a deterministic key for messages without a Discord id. */
export function contentFingerprint(parts: {
  channel: string | null;
  authorKey: string;
  timestamp: number;
  content: string;
  attachments: string[];
}): string {
  const payload = [
    parts.channel ?? '',
    parts.authorKey,
    String(parts.timestamp),
    parts.content,
    parts.attachments.join(','),
  ].join('\u241f');
  return `fp:${hashString(payload)}`;
}

/* ------------------------------------------------------------------------- */
/*  Stopwords                                                                */
/* ------------------------------------------------------------------------- */

/** Common English function words. Internet slang is deliberately left in. */
export const STOPWORDS: ReadonlySet<string> = new Set(
  `a about above after again against all am an and any are aren't as at be because been before being below between both but by can cannot can't could couldn't did didn't do does doesn't doing don't down during each few for from further had hadn't has hasn't have haven't having he he'd he'll he's her here here's hers herself him himself his how how's i i'd i'll i'm i've if in into is isn't it it's its itself let's me more most mustn't my myself no nor not of off on once only or other ought our ours ourselves out over own same shan't she she'd she'll she's should shouldn't so some such than that that's the their theirs them themselves then there there's these they they'd they'll they're they've this those through to too under until up very was wasn't we we'd we'll we're we've were weren't what what's when when's where where's which while who who's whom why why's with won't would wouldn't you you'd you'll you're you've your yours yourself yourselves im dont doesnt didnt cant wont isnt arent wasnt werent ive youre youve theyre thats theres whats lets couldnt shouldnt wouldnt havent hasnt hadnt mustnt aint`
    .split(/\s+/)
    .filter(Boolean),
);

export function isStopword(word: string): boolean {
  return STOPWORDS.has(word);
}

/** A useful keyword: at least 2 letters, not numeric-only, not a stopword. */
export function isContentWord(word: string): boolean {
  if (word.length < 2) return false;
  if (/^\p{N}+$/u.test(word)) return false;
  return !STOPWORDS.has(word);
}

/** Build a short plain-text quote. Used only in-app or when the user opts in. */
export function makeExcerpt(content: string, max = 140): string {
  const flat = toReadableText(content).replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  return `${flat.slice(0, max - 1).trimEnd()}…`;
}
