/**
 * Deterministic demo chat generator.
 *
 * Produces two DiscordChatExporter-shaped JSON files for a fictional server ("The Group Chat") with
 * six fictional people. All content is invented. The files are then passed through the exact same
 * JSON parser and analytics pipeline as a real export, so the demo doubles as an integration test.
 *
 * Timestamps are built from the viewer's timezone so engineered patterns ("3 AM thoughts", "early
 * bird mornings") land in the intended local-hour buckets wherever the demo is opened.
 */

import { browserTimeZone, zonedParts } from '../analytics/time';

export interface DemoFile {
  name: string;
  content: string;
}

export const DEMO_GUILD_NAME = 'The Group Chat';
export const DEMO_SEED = 0x5eed2025;

export const DEMO_CHANNELS = [
  { key: 'main', id: '800000000000000001', name: 'main-character-energy' },
  { key: 'night', id: '800000000000000002', name: '3am-thoughts' },
] as const;

type ChannelKey = (typeof DEMO_CHANNELS)[number]['key'];
type AuthorKey = 'maya' | 'dev' | 'priya' | 'sam' | 'noor' | 'theo';

export const DEMO_PEOPLE: Array<{ key: AuthorKey; id: string; name: string; color: string }> = [
  { key: 'maya', id: '1000000000000000101', name: 'Maya', color: '#ff6259' },
  { key: 'dev', id: '1000000000000000102', name: 'Dev', color: '#4055ed' },
  { key: 'priya', id: '1000000000000000103', name: 'Priya', color: '#d4f54a' },
  { key: 'sam', id: '1000000000000000104', name: 'Sam', color: '#bba5f4' },
  { key: 'noor', id: '1000000000000000105', name: 'Noor', color: '#35c4ad' },
  { key: 'theo', id: '1000000000000000106', name: 'Theo', color: '#ffb648' },
];

const PERSON = Object.fromEntries(DEMO_PEOPLE.map((p) => [p.key, p])) as Record<
  AuthorKey,
  (typeof DEMO_PEOPLE)[number]
>;

const BOT = { id: '900000000000000001', name: 'Server Sentinel', isBot: true };

/* ------------------------------------------------------------------------- */
/*  Deterministic randomness                                                 */
/* ------------------------------------------------------------------------- */

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = mulberry32(DEMO_SEED);
const pick = <T,>(list: readonly T[]): T => list[Math.floor(rand() * list.length)]!;
const int = (min: number, max: number): number => min + Math.floor(rand() * (max - min + 1));

/* ------------------------------------------------------------------------- */
/*  Local wall-clock → UTC                                                   */
/* ------------------------------------------------------------------------- */

function localToUtc(year: number, month: number, day: number, hour: number, minute: number, tz: string): number {
  const desired = Date.UTC(year, month - 1, day, hour, minute);
  let guess = desired;
  for (let i = 0; i < 3; i += 1) {
    const p = zonedParts(guess, tz);
    const wall = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
    const offset = wall - guess;
    guess = desired - offset;
  }
  return guess;
}

/* ------------------------------------------------------------------------- */
/*  Message construction                                                     */
/* ------------------------------------------------------------------------- */

interface RawReaction {
  emoji: { name: string };
  count: number;
}

interface DemoMessage {
  id: string;
  type: string;
  timestamp: string;
  timestampEdited: string | null;
  author: { id: string; name: string; isBot?: boolean };
  content: string;
  attachments: Array<{ fileName: string; fileSizeBytes: number }>;
  stickers: string[];
  reactions: RawReaction[];
  mentions: Array<{ id: string; name: string }>;
  reference?: { messageId: string };
  callEndedAt?: string;
}

interface Extras {
  attachments?: string[];
  stickers?: string[];
  reactions?: Array<[string, number]>;
  replyTo?: string;
  mention?: AuthorKey;
  bot?: boolean;
}

let messageCounter = 0;
const outbox: Record<ChannelKey, DemoMessage[]> = { main: [], night: [] };
const recentIds: string[] = [];

function nextId(): string {
  messageCounter += 1;
  return (500000000000000000n + BigInt(messageCounter)).toString();
}

function post(channel: ChannelKey, author: AuthorKey | 'bot', ts: number, content: string, extras: Extras = {}): string {
  const id = nextId();
  const who = author === 'bot' ? BOT : PERSON[author];
  const msg: DemoMessage = {
    id,
    type: extras.replyTo ? 'Reply' : 'Default',
    timestamp: new Date(ts).toISOString(),
    timestampEdited: null,
    author: { id: who.id, name: who.name, ...(author === 'bot' ? { isBot: true } : {}) },
    content,
    attachments: (extras.attachments ?? []).map((fileName, i) => ({
      fileName,
      fileSizeBytes: 180_000 + i * 27_431,
    })),
    stickers: extras.stickers ?? [],
    reactions: (extras.reactions ?? []).map(([name, count]) => ({ emoji: { name }, count })),
    mentions: extras.mention ? [{ id: PERSON[extras.mention].id, name: PERSON[extras.mention].name }] : [],
  };
  if (extras.replyTo) msg.reference = { messageId: extras.replyTo };
  outbox[channel].push(msg);
  if (author !== 'bot') {
    recentIds.push(id);
    if (recentIds.length > 12) recentIds.shift();
  }
  return id;
}

/** Voice-call events (DiscordChatExporter exports these as `type: "Call"` messages). */
function postCall(author: AuthorKey, ts: number, durationMin: number): void {
  const id = nextId();
  const who = PERSON[author];
  outbox.main.push({
    id,
    type: 'Call',
    timestamp: new Date(ts).toISOString(),
    callEndedAt: new Date(ts + durationMin * 60_000).toISOString(),
    timestampEdited: null,
    author: { id: who.id, name: who.name },
    content: '',
    attachments: [],
    stickers: [],
    reactions: [],
    mentions: [],
  });
}

const DEMO_CALLS: Array<{ author: AuthorKey; month: number; day: number; hour: number; minute: number; minutes: number }> = [
  { author: 'maya', month: 1, day: 18, hour: 23, minute: 10, minutes: 134 },
  { author: 'dev', month: 2, day: 9, hour: 21, minute: 30, minutes: 77 },
  { author: 'priya', month: 3, day: 2, hour: 19, minute: 15, minutes: 63 },
  { author: 'maya', month: 4, day: 12, hour: 0, minute: 40, minutes: 58 },
  { author: 'noor', month: 5, day: 24, hour: 20, minute: 5, minutes: 155 },
  { author: 'sam', month: 6, day: 14, hour: 22, minute: 20, minutes: 31 },
  { author: 'maya', month: 7, day: 19, hour: 1, minute: 5, minutes: 212 },
  { author: 'theo', month: 8, day: 13, hour: 23, minute: 45, minutes: 66 },
  { author: 'priya', month: 9, day: 27, hour: 18, minute: 50, minutes: 128 },
  { author: 'maya', month: 10, day: 31, hour: 23, minute: 30, minutes: 41 },
  { author: 'dev', month: 11, day: 22, hour: 21, minute: 0, minutes: 47 },
  { author: 'maya', month: 12, day: 27, hour: 22, minute: 15, minutes: 96 },
];

const POPULAR_EMOJI = ['😂', '💀', '🔥', '😭', '👀', '🙏', '💯', '🤝', '📌', '🧠'];

/* ------------------------------------------------------------------------- */
/*  Voice pools — each persona has a recognisable register                  */
/* ------------------------------------------------------------------------- */

const LINES: Record<AuthorKey, readonly string[]> = {
  maya: [
    'okay hear me out',
    'no because I was literally just thinking about this',
    'actually that is a completely different conversation',
    'I fear I have a take',
    'wait wait wait let me cook',
    'and another thing — why does nobody in this chat ever sleep',
    'I wrote three paragraphs in my notes app about this and I am not afraid to paste them',
    'sending a voice note in spirit',
    'genuinely cannot stop laughing at this',
    'this is going to live in my head rent free until 2027',
    'ok but have we considered the implications',
    'I am normal about this topic (lie)',
    'not me refreshing the chat every four minutes',
    'the way I gasped',
    'putting this in the group chat hall of fame immediately',
  ],
  dev: [
    'bro',
    'bro that is insane',
    'nah bro',
    'send the link bro',
    'I am crying bro',
    'bro really said that and logged off',
    'wait what happened bro',
    'okay that is actually fire bro',
    'new response just dropped',
    'I have a folder of these and I am not sorry',
    'adding it to the pile',
    'bro. BRO.',
    'this is why I keep notifications on',
    'who let bro cook',
  ],
  priya: [
    'morning! did everyone sleep?',
    'wait, what time did this conversation happen?',
    'okay but who is going to explain this to me?',
    'quick question — is this a bit or are we serious?',
    'has anyone actually tried this?',
    'why is nobody talking about the obvious solution?',
    'did we ever decide on a plan, or are we just vibing?',
    'genuinely asking: what is the move for the weekend?',
    'hold on, can someone send that again?',
    'I woke up to 47 messages, should I be concerned?',
    'okay, important poll: who is awake right now?',
    'wait is this the same thing from last month or a new thing?',
    'approved!',
    'this is the content I signed up for',
    'noted for the agenda',
  ],
  sam: [
    'real',
    'fr',
    'cooked',
    'same',
    'lol',
    'no thoughts just vibes',
    'i cant do this anymore 😭',
    'okay that one got me',
    'screaming',
    'valid',
    'say less',
    'this chat is a controlled substance',
    'my last brain cell watching this thread',
    '💀💀💀',
    'one more thing and then i sleep (i will not sleep)',
  ],
  noor: [
    'I think the reason this keeps happening is that everybody treats the chat like a shared notebook rather than a conversation — which is actually kind of beautiful, if you look at it sideways.',
    'Starting a petition to rename the channel to “unprompted lectures with friends”.',
    'There is a peculiar kind of comedy in six people independently arriving at the same incorrect conclusion with total confidence.',
    'I was going to say something concise, but then I remembered who I was.',
    'The archive remembers what the group chat forgets.',
    'Can we establish, for the minutes, that “five more minutes” is not a unit of time in this chat but a lifestyle?',
    'Important observation: the quality of a conversation is inversely proportional to how much everyone claims to be about to go to bed.',
    'You are all my favourite unreliable narrators.',
    'If anyone needs me I will be over here, overthinking a single emoji for the rest of the afternoon.',
    'This belongs in the museum of things we said we would do and then discussed instead.',
    'Counterpoint, and I say this with tremendous affection: absolutely not.',
    'I have read every message in this thread twice, and I have never been more sure that none of us should be allowed near a group project.',
  ],
  theo: [
    'OKAY WHO IS AWAKE',
    'STOP EVERYTHING',
    'I HAVE RETURNED',
    'GUYS. GUYS. GUYS.',
    'THIS IS NOT A DRILL',
    'HOLD ON HOLD ON HOLD ON',
    'ATTENTION EVERYONE',
    'I MISSED SO MUCH',
    'WHAT DID I JUST WALK INTO',
    'WAIT ACTUALLY THIS IS IMPORTANT',
    'I AM SCREAMING',
    'EMERGENCY GROUP CHAT MEETING',
  ],
};

const SPECIALS: Record<AuthorKey, Array<{ trigger: (n: number) => boolean; text: string }>> = {
  maya: [
    { trigger: (n) => n % 3 === 0, text: 'actually no because the way I see it, the group chat is basically a living document and we are all co-authors of an extremely messy memoir, which is why I refuse to be blamed for my message count' },
    { trigger: (n) => n % 4 === 1, text: 'okay here is my full argument, and I need everyone to follow along: first, nobody here has ever gone to bed at a reasonable hour; second, every single plan we make happens at least two hours later than advertised; third, the only consistent member of this group is the chaos. thank you for coming to my TED talk. actually, no, wait —\nI have a second point.\nthe second point is that Dev will reply “bro” to this and I am already at peace with it.' },
    { trigger: (n) => n % 5 === 2, text: 'actually I think I left my headphones at home. this is not related to anything but I needed someone to know.' },
  ],
  dev: [
    { trigger: (n) => n % 3 === 0, text: 'bro this is the most bro thing I have ever read, bro' },
    { trigger: (n) => n % 4 === 1, text: 'bro look at this https://example.com/funny-clip' },
    { trigger: (n) => n % 5 === 2, text: 'bro no way 😂😂' },
    { trigger: (n) => n % 7 === 3, text: 'bro I found exactly the video for this moment https://example.com/that-one' },
  ],
  priya: [
    { trigger: (n) => n % 4 === 0, text: 'wait, has anyone else noticed that this happens every single week? why do we keep acting surprised?' },
    { trigger: (n) => n % 6 === 2, text: 'genuinely curious — who here has actually read the whole thread?' },
    { trigger: (n) => n % 7 === 4, text: 'okay team, what are we doing this weekend? I need a real answer, not a maybe.' },
  ],
  sam: [
    { trigger: (n) => n % 4 === 0, text: 'literally me: 😭😭😭' },
    { trigger: (n) => n % 5 === 1, text: 'no because why is this so accurate' },
    { trigger: (n) => n % 6 === 2, text: 'i have nothing to add but i support you all' },
  ],
  noor: [
    { trigger: (n) => n % 2 === 0, text: '“no notes.”' },
    { trigger: (n) => n % 5 === 1, text: 'I would like the record to show that I was, in fact, going to say that first, and that my delivery would have been only marginally more long-winded.' },
    { trigger: (n) => n % 7 === 3, text: 'Let us take a moment of silence for the original topic of this conversation, which departed several messages ago and is survived by nobody.' },
  ],
  theo: [
    { trigger: (n) => n % 3 === 0, text: 'OKAY I JUST CAUGHT UP ON EVERYTHING AND I HAVE THOUGHTS' },
    { trigger: (n) => n % 4 === 1, text: 'WHY DID NOBODY TELL ME' },
    { trigger: (n) => n % 5 === 2, text: 'I LOVE IT HERE ACTUALLY' },
  ],
};

const stickersFor = (author: AuthorKey): string[] => {
  if (author === 'sam') return ['sticker_chaos.png', 'sticker_pepe_sip.png', 'sticker_cat_typing.png'];
  if (author === 'maya') return ['sticker_dumpster_fire.png'];
  return [];
};

function extrasFor(author: AuthorKey, n: number): Extras {
  const extras: Extras = {};
  if (author === 'sam') {
    if (n % 6 === 0) extras.stickers = [stickersFor('sam')[n % 3]!];
    if (n % 3 === 0) extras.reactions = [[pick(POPULAR_EMOJI), int(1, 4)]];
  }
  if (author === 'dev') {
    if (n % 9 === 0) extras.attachments = [`meme-${(n % 12) + 1}.png`];
    if (n % 5 === 0) extras.attachments = [`receipt-${(n % 4) + 1}.jpg`];
  }
  if (author === 'maya' && n % 8 === 0) extras.attachments = [`notes-app-${(n % 5) + 1}.png`];
  if (author === 'noor' && n % 7 === 0) extras.attachments = [`reading-list-${(n % 3) + 1}.pdf`];
  if (author === 'priya') {
    // Priya's messages are the ones everyone reacts to.
    if (n % 2 === 0) extras.reactions = [[pick(POPULAR_EMOJI), int(4, 9)]];
    if (n % 5 === 0) extras.reactions = [['💯', int(5, 11)], ['🔥', int(2, 6)]];
  }
  if (author === 'theo' && n % 4 === 0) extras.reactions = [['🔥', int(2, 5)]];
  return extras;
}

function lineFor(author: AuthorKey, n: number): string {
  const special = SPECIALS[author].find((s) => s.trigger(n));
  if (special) return special.text;
  return LINES[author][(n + Math.floor(n / 5)) % LINES[author].length]!;
}

/* ------------------------------------------------------------------------- */
/*  Scripted moments                                                         */
/* ------------------------------------------------------------------------- */

const TZ = browserTimeZone();
const at = (month: number, day: number, hour: number, minute: number): number =>
  localToUtc(2025, month, day, hour, minute, TZ);

function scriptedMoments(): void {
  /* March 14 — the engineered busiest day (evening blowout, 30+ messages) --------------- */
  let t = at(3, 14, 18, 40);
  const add = (author: AuthorKey, minutes: number, text: string, extras: Extras = {}) => {
    t += minutes * 60_000;
    post('main', author, t, text, extras);
  };
  add('priya', 0, 'okay who is around tonight? I refuse to let this Friday be boring', { reactions: [['👀', 5]] });
  add('dev', 2, 'bro I am already here');
  add('sam', 3, 'present and unwell');
  add('maya', 4, 'actually I have been waiting all day to tell you all something');
  add('noor', 6, 'The floor is yours, though historically that phrase has preceded a forty-minute monologue.');
  add('maya', 1, LINES.maya[2]!);
  add('maya', 2, LINES.maya[6]!);
  add('maya', 2, LINES.maya[9]!);
  add('maya', 3, LINES.maya[11]!);
  add('dev', 2, 'bro.');
  add('dev', 1, 'that was four messages in a row');
  add('sam', 2, 'she cooked');
  add('maya', 1, 'I had more but I am choosing peace');
  add('priya', 3, 'wait, what was the actual thing you wanted to tell us?', { reactions: [['💀', 6]] });
  add('noor', 2, '“no notes.”');
  add('theo', 3, 'STOP EVERYTHING');
  add('theo', 1, 'I HAVE THOUGHTS');
  add('priya', 2, 'Theo has entered the chat, everyone stay calm');
  add('theo', 1, 'WHY DID NOBODY TELL ME IT WAS STORY TIME');
  add('dev', 2, 'bro she literally typed it in the channel');
  add('sam', 1, 'lmaooo');
  add('maya', 3, 'okay the actual thing is: I think we should all do a group trip before the year ends. no excuses. no “maybe next month”. actually committing this time.');
  add('priya', 2, 'wait, where would we even go?', { reactions: [['🔥', 4]] });
  add('noor', 3, 'Somewhere with unreliable Wi-Fi, so we are finally forced to talk to one another.');
  add('dev', 2, 'bro I am so down https://example.com/trip-idea');
  add('sam', 1, 'say less');
  add('theo', 2, 'I AM SO DOWN');
  add('theo', 1, 'HOLD ON I NEED TO CHECK MY CALENDAR');
  add('maya', 2, 'and another thing — we are not doing the thing where everyone says yes and then nobody books anything');
  add('priya', 2, 'okay but who is actually going to book it?', { reactions: [['💯', 8]] });
  add('noor', 3, 'I nominate Maya, on the grounds that she has already written the itinerary in her notes app.');
  add('maya', 1, 'actually… yes. guilty.');
  add('dev', 3, 'bro cooked and then served the whole meal');
  add('sam', 2, 'this is the most productive this chat has been all year');
  add('theo', 2, 'I LOVE IT HERE ACTUALLY');
  add('priya', 3, 'screenshotting this so we all have to follow through', { reactions: [['😂', 9]] });

  /* Sam's double-text spiral (7 in a row) — April 9 late evening ----------------------- */
  const samNight = at(4, 9, 21, 15);
  const s = samNight;
  const samLines = [
    'okay so i just watched the finale',
    'no because what was that ending',
    'i am genuinely unwell',
    'they really just did that and left',
    'i need to talk to someone immediately',
    'hello?? is anyone there',
    'i am going to be thinking about this for a week',
  ];
  samLines.forEach((line, i) => {
    post('main', 'sam', s + i * 60_000, line, i === 6 ? { reactions: [['😭', 5]] } : i % 2 === 0 ? { stickers: [stickersFor('sam')[i % 3]!] } : {});
  });

  /* Theo vanishes for 40 days and returns dramatically on July 13 --------------------- */
  const returnTs = at(7, 13, 16, 5);
  post('main', 'theo', returnTs, 'I HAVE RETURNED', { reactions: [['🔥', 8], ['💀', 6]] });
  let r = returnTs;
  const returnLines: Array<[AuthorKey, number, string, Extras?]> = [
    ['priya', 1, 'THEO?! where on earth have you been?', {}],
    ['theo', 2, 'I went outside. it was terrible. I am never doing it again.', {}],
    ['dev', 2, 'bro really went offline for 40 days and came back with a tan', {}],
    ['sam', 1, 'we thought you got cooked', {}],
    ['theo', 2, 'I MISSED SO MUCH', {}],
    ['theo', 1, 'WHY DID NOBODY TELL ME', {}],
    ['maya', 2, 'actually I kept you updated in my head the whole time', {}],
    ['noor', 3, 'A prodigal son returns, and within four messages is already typing in all caps. Nature is healing.', {}],
    ['theo', 2, 'I AM NEVER LEAVING AGAIN', { reactions: [['💯', 7]] }],
    ['priya', 2, 'okay, we need to catch you up. where do we even start?', {}],
  ];
  for (const [author, minutes, text, extras] of returnLines) {
    r += minutes * 60_000;
    post('main', author, r, text, extras);
  }

  /* Noor's signature “no notes.” runs (5 times across the year) ----------------------- */
  [at(2, 6, 20, 14), at(5, 22, 21, 2), at(8, 19, 19, 45), at(10, 3, 20, 22), at(11, 28, 21, 30)].forEach((ts, i) => {
    post('main', 'noor', ts + 3 * 60_000, '“no notes.”', { reactions: [['💯', 3 + i]] });
  });

  /* 3 AM hall-of-fame moments -------------------------------------------------------- */
  const lateEssays: Array<[AuthorKey, number, string]> = [
    ['maya', at(1, 18, 2, 14), 'why is nobody awake. I have decided that the concept of Tuesday is fake and I need everyone to weigh in'],
    ['maya', at(3, 15, 3, 2), 'okay it is 3am and I have just realised that our group chat is basically a tiny town. we have a mayor (Priya), a town crier (Theo), a mysterious hermit (Noor) and a raccoon (Sam).'],
    ['sam', at(3, 15, 3, 18), 'i am the raccoon'],
    ['maya', at(6, 7, 1, 40), 'actually the worst part of being awake at 1am is that I am generating my best material and only the ceiling fan gets to hear it'],
    ['noor', at(7, 19, 2, 25), 'It is 2:25 in the morning and I am reading a Wikipedia article about lighthouse keepers. Ask me anything.'],
    ['maya', at(9, 6, 3, 48), 'cannot sleep. thinking about how Dev says “bro” at least once per sentence and how somehow it holds this entire group together'],
    ['sam', at(10, 25, 1, 12), 'why am I awake'],
    ['maya', at(11, 16, 2, 3), 'one day I will go to bed before midnight and on that day this group chat will simply collapse'],
  ];
  for (const [author, ts, text] of lateEssays) {
    post('night', 'maya' === author ? 'maya' : author, ts, text, { reactions: [['💀', 3]] });
  }
}

/* ------------------------------------------------------------------------- */
/*  Bulk day-by-day schedule                                                 */
/* ------------------------------------------------------------------------- */

interface DayPlan {
  month: number;
  day: number;
}

function dayOfYear(month: number, day: number): number {
  return Math.floor((Date.UTC(2025, month - 1, day) - Date.UTC(2025, 0, 1)) / 86_400_000) + 1;
}

const BIG_DAYS = new Set([dayOfYear(3, 14), dayOfYear(7, 13)]);
const SILENT_DAYS = new Set<number>(); // Theo's absence window, June 1 – July 12
for (let m = 6; m <= 7; m += 1) {
  for (let d = 1; d <= 31; d += 1) {
    const doy = dayOfYear(m, d);
    if (m === 6 || (m === 7 && d <= 12)) SILENT_DAYS.add(doy);
  }
}

const counters: Record<AuthorKey, number> = { maya: 0, dev: 0, priya: 0, sam: 0, noor: 0, theo: 0 };

function bulkYear(): void {
  // Weekday weights per author — sets each persona's clock.
  const plan: DayPlan[] = [];
  for (let month = 1; month <= 12; month += 1) {
    const daysInMonth = new Date(Date.UTC(2025, month, 0)).getUTCDate();
    for (let day = 1; day <= daysInMonth; day += 1) {
      if (month === 1 && day < 4) continue;
      if (month === 12 && day > 30) continue;
      plan.push({ month, day });
    }
  }

  for (const { month, day } of plan) {
    const doy = dayOfYear(month, day);
    if (BIG_DAYS.has(doy)) continue; // already scripted
    const date = new Date(Date.UTC(2025, month - 1, day));
    const dow = date.getUTCDay(); // 0 Sun … 6 Sat
    const weekend = dow === 0 || dow === 6;

    // Priya's early-bird check-in on most weekdays (05:00–08:59).
    if (!weekend && rand() < 0.62) {
      let ts = localToUtc(2025, month, day, int(6, 8), int(0, 50), TZ);
      counters.priya += 1;
      const first = counters.priya;
      const opener = pick([
        LINES.priya[0]!, LINES.priya[1]!, LINES.priya[5]!, LINES.priya[11]!,
      ]);
      post('main', 'priya', ts, opener, extrasFor('priya', first + 1));
      // Sometimes someone replies right away.
      if (rand() < 0.55) {
        ts += int(8, 25) * 60_000;
        counters.noor += 1;
        post('main', 'noor', ts, pick([LINES.noor[0]!, LINES.noor[3]!, LINES.noor[9]!]), extrasFor('noor', counters.noor));
      }
      if (rand() < 0.4) {
        ts += int(5, 20) * 60_000;
        counters.dev += 1;
        post('main', 'dev', ts, pick(['morning bro', 'bro why are you awake at 7', 'good morning to everyone except the sun']), extrasFor('dev', counters.dev));
      }
    }

    // Noor's lunchtime observations (12:00–13:59) on weekdays.
    if (!weekend && rand() < 0.58) {
      let ts = localToUtc(2025, month, day, int(12, 13), int(0, 55), TZ);
      counters.noor += 1;
      post('main', 'noor', ts, pick([...LINES.noor, ...SPECIALS.noor.map((s) => s.text)]), extrasFor('noor', counters.noor));
      if (rand() < 0.7) {
        ts += int(2, 9) * 60_000;
        counters.maya += 1;
        post('main', 'maya', ts, pick(['noor dropping a whole essay at lunch again', 'I read all of that and I have follow-up questions', 'this is why you are the smart one']), extrasFor('maya', counters.maya));
      }
      if (rand() < 0.5) {
        ts += int(3, 12) * 60_000;
        counters.sam += 1;
        post('main', 'sam', ts, pick(['tl;dr?', 'real', 'i read it in her voice', 'no notes', 'cooked']), extrasFor('sam', counters.sam));
      }
    }

    // Evening thread on 58% of days.
    if (rand() < 0.58) {
      let ts = localToUtc(2025, month, day, int(18, 21), int(0, 55), TZ);
      const length = weekend ? int(3, 6) : int(2, 5);
      const hasTheo = !SILENT_DAYS.has(doy) && rand() < 0.62;
      const weights: AuthorKey[] = ['maya', 'maya', 'maya', 'dev', 'dev', 'priya', 'sam', 'sam', 'noor'];
      if (hasTheo) weights.push('theo', 'theo');
      let lastAuthor: AuthorKey | null = null;
      for (let i = 0; i < length; i += 1) {
        let author = pick(weights);
        if (author === lastAuthor && rand() < 0.7) author = pick(weights.filter((a) => a !== lastAuthor));
        counters[author] += 1;
        const extras = extrasFor(author, counters[author]);
        const text = lineFor(author, counters[author]);
        if (i > 0 && rand() < 0.16 && recentIds.length > 0 && author !== 'noor') {
          extras.replyTo = recentIds[recentIds.length - Math.min(recentIds.length, int(1, 4))]!;
        }
        if (rand() < 0.12 && author !== 'sam') extras.mention = pick(['maya', 'dev', 'priya', 'sam', 'noor', 'theo']);
        post('main', author, ts, text, extras);
        ts += int(1, 11) * 60_000;
        lastAuthor = author;
      }
      // Occasional bot/system noise so exclusions are exercised by the demo too.
      if (doy % 17 === 0) {
        post('main', 'bot', ts + 2 * 60_000, 'Server Sentinel: weekly channel digest generated.');
      }
      if (doy % 53 === 0) {
        post('main', 'bot', ts + 80_000, 'A message was pinned to the channel.');
      }
    }

    // Late-night threads on some weekend nights (00:00–04:59).
    if (weekend && rand() < 0.66) {
      let ts = localToUtc(2025, month, day, int(0, 4), int(0, 55), TZ);
      const length = int(2, 4);
      for (let i = 0; i < length; i += 1) {
        const author: AuthorKey = pick(['maya', 'maya', 'maya', 'sam', 'sam', 'noor']);
        counters[author] += 1;
        post('night', author, ts, lineFor(author, counters[author]), extrasFor(author, counters[author]));
        ts += int(2, 16) * 60_000;
      }
    }
  }
}

/* ------------------------------------------------------------------------- */
/*  Assemble export files                                                    */
/* ------------------------------------------------------------------------- */

function channelExport(channelKey: ChannelKey, exportIndex: number): string {
  const ch = DEMO_CHANNELS.find((c) => c.key === channelKey)!;
  const sorted = [...outbox[channelKey]].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  const root = {
    guild: { id: '700000000000000001', name: DEMO_GUILD_NAME },
    channel: { id: ch.id, type: 'GuildTextChat', categoryId: '710000000000000001', category: 'general', name: ch.name, topic: 'A fictional channel for the Yap Wrapped demo.' },
    dateRange: {
      after: sorted[0]?.timestamp ?? null,
      before: sorted[sorted.length - 1]?.timestamp ?? null,
    },
    exportedAt: '2026-01-02T10:00:00.000+00:00',
    messages: sorted,
    messageCount: sorted.length,
  };
  void exportIndex;
  return JSON.stringify(root, null, 2);
}

let cached: DemoFile[] | null = null;
let cachedTz: string | null = null;

/** Build (or reuse) the two demo export files in the viewer's timezone. */
export function generateDemoFiles(): DemoFile[] {
  const tz = browserTimeZone();
  if (cached && cachedTz === tz) return cached;
  messageCounter = 0;
  recentIds.length = 0;
  outbox.main.length = 0;
  outbox.night.length = 0;
  for (const k of Object.keys(counters) as AuthorKey[]) counters[k] = 0;

  // Pools are cycled deterministically through `lineFor`, which relies on per-author counts.
  // Scripted moments run first so they keep their exact wording; bulk fills the rest of 2025.
  scriptedMoments();
  bulkYear();
  for (const call of DEMO_CALLS) {
    postCall(call.author, localToUtc(2025, call.month, call.day, call.hour, call.minute, tz), call.minutes);
  }

  cached = [
    { name: 'The Group Chat - main-character-energy.json', content: channelExport('main', 0) },
    { name: 'The Group Chat - 3am-thoughts.json', content: channelExport('night', 1) },
  ];
  cachedTz = tz;
  return cached;
}

/** Wrap demo files as File objects for the import worker. */
export function demoFilesForImport(): File[] {
  return generateDemoFiles().map((f) => new File([f.content], f.name, { type: 'application/json' }));
}
