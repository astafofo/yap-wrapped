import { hashString } from '../lib/text';
import {
  formatDateLong,
  formatDateRange,
  formatDateShort,
  formatDecimal,
  formatDuration,
  formatDurationRough,
  formatInt,
  formatMonth,
  formatPercent,
} from '../lib/format';
import { localDateOf } from '../analytics/time';
import type {
  AwardCandidate,
  AwardDefinition,
  AwardInput,
  CommentaryArgs,
} from './types';

/* ------------------------------------------------------------------------- */
/*  Helpers                                                                  */
/* ------------------------------------------------------------------------- */

/** Deterministic pick — identical input always yields identical output. */
export function pick<T>(seed: string, items: readonly T[]): T {
  const index = Number.parseInt(hashString(seed), 36) % items.length;
  return items[index]!;
}

type Line = (args: CommentaryArgs) => string;

function makeCommentary(id: string, solo: Line[], tie: Line[]): (args: CommentaryArgs) => string {
  return (args) => {
    if (args.tied) return pick(`${id}:tie:${args.names.join('|')}`, tie)(args);
    return pick(`${id}:solo:${args.name}`, solo)(args);
  };
}

const pct = (value: number): string => formatPercent(value, 1);
const share = (part: number, whole: number): number => (whole > 0 ? (part / whole) * 100 : 0);

function quoteShort(text: string, max = 72): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return `“${flat}”`;
  return `“${flat.slice(0, max - 1).trimEnd()}…”`;
}

const DAY_MS = 86_400_000;

/* ------------------------------------------------------------------------- */
/*  Individual awards (37)                                                   */
/* ------------------------------------------------------------------------- */

const INDIVIDUAL: AwardDefinition[] = [
  {
    id: 'certified-yapper',
    name: 'Certified Yapper',
    tagline: 'Most messages. Least restraint.',
    description:
      'Awarded to whoever sent the most messages in the selected conversation. The baseline achievement of every group chat.',
    category: 'volume',
    scope: 'participant',
    glyph: 'YAP',
    accent: 'lime',
    metricLabel: 'Messages sent',
    ineligibleReason: 'Nobody in this selection sent at least 20 messages.',
    candidates: (input) =>
      input.participants
        .filter((p) => p.messages >= 20)
        .map<AwardCandidate>((p) => ({
          participantKey: p.key,
          name: p.name,
          metricValue: p.messages,
          metricDisplay: `${formatInt(p.messages)} messages`,
          secondary: `${pct(p.sharePercent)} of everything said`,
        })),
    commentary: makeCommentary(
      'certified-yapper',
      [
        (a) => `${a.name} sent ${a.display}. The rest of you were merely present.`,
        (a) => `With ${a.display}, ${a.name} has officially turned typing into a full-time position.`,
        (a) => `${a.display} from ${a.name}. A bold argument for shorter messages, ignored entirely.`,
      ],
      [
        (a) => `A genuine dead heat: ${a.who} each sent ${a.display}. The trophy has been duplicated.`,
        (a) => `${a.who} couldn’t be separated at ${a.display} apiece. Nobody here believes in letting someone else finish.`,
      ],
    ),
  },
  {
    id: 'conversation-carrier',
    name: 'Conversation Carrier',
    tagline: 'Starts the yaps so others can yap.',
    description:
      'Most conversation starts — messages sent after two or more hours of silence in the chat. The person who keeps the lights on.',
    category: 'volume',
    scope: 'participant',
    glyph: 'CAR',
    accent: 'cobalt',
    metricLabel: 'Conversations started',
    ineligibleReason: 'Nobody started at least 4 conversations (a start is a message after 2+ hours of silence).',
    candidates: (input) =>
      input.participants
        .filter((p) => p.initiations >= 4)
        .map<AwardCandidate>((p) => ({
          participantKey: p.key,
          name: p.name,
          metricValue: p.initiations,
          metricDisplay: `${formatInt(p.initiations)} conversations started`,
          secondary: `${pct(p.initiationSharePercent)} of all ${formatInt(input.dynamics.initiations.bursts)} fresh starts`,
        })),
    commentary: makeCommentary(
      'conversation-carrier',
      [
        (a) => `${a.name} kicked off ${a.display} after the chat had gone quiet. Nobody else was going to do it.`,
        (a) => `When the chat fell silent, ${a.name} was usually the one to poke it back awake — ${a.display} in total.`,
        (a) => `Some people wait for a conversation. ${a.name} starts one: ${a.display}.`,
      ],
      [
        (a) => `${a.who} each lit the fuse ${a.display} after a quiet spell. Shared keys to the group chat.`,
        (a) => `A tie at ${a.display}: ${a.who} take turns being the reason everyone’s phone buzzed.`,
      ],
    ),
  },
  {
    id: 'professional-essayist',
    name: 'Professional Essayist',
    tagline: 'Why use one message when six will do?',
    description:
      'Most words written overall. Not necessarily the most profound — simply the most committed to the bit.',
    category: 'volume',
    scope: 'participant',
    glyph: 'ESS',
    accent: 'lavender',
    metricLabel: 'Words written',
    ineligibleReason: 'Nobody wrote at least 750 words in this selection.',
    candidates: (input) =>
      input.participants
        .filter((p) => p.totalWords >= 750)
        .map<AwardCandidate>((p) => ({
          participantKey: p.key,
          name: p.name,
          metricValue: p.totalWords,
          metricDisplay: `${formatInt(p.totalWords)} words`,
          secondary: `averaging ${formatDecimal(p.avgWordsPerMessage, 1)} words per message`,
        })),
    commentary: makeCommentary(
      'professional-essayist',
      [
        (a) => `${a.name} wrote ${a.display}. Nobody asked for a thesis, yet here we are.`,
        (a) => `${a.name} typed ${a.display}. That’s a short story with no editor.`,
        (a) => `${a.display} from ${a.name}. The group chat has a resident novelist now.`,
      ],
      [
        (a) => `${a.who} tied on ${a.display} apiece. A literary movement.`,
        (a) => `${a.display} each for ${a.who}. Somewhere, a publisher just fainted.`,
      ],
    ),
  },
  {
    id: 'double-text-demon',
    name: 'Double Text Demon',
    tagline: 'Waiting for a reply is for other people.',
    description:
      'Longest run of consecutive messages from one person (back-to-back, counted in message order after system and bot messages are excluded).',
    category: 'chaos',
    scope: 'participant',
    glyph: '2×',
    accent: 'coral',
    metricLabel: 'Longest message streak',
    ineligibleReason: 'Nobody sent at least 4 messages in a row without someone else replying.',
    candidates: (input) =>
      input.participants
        .filter((p) => p.longestMessageStreak >= 4)
        .map<AwardCandidate>((p) => ({
          participantKey: p.key,
          name: p.name,
          metricValue: p.longestMessageStreak,
          metricDisplay: `${formatInt(p.longestMessageStreak)} messages in a row`,
          secondary: 'sent before anyone else replied',
        })),
    commentary: makeCommentary(
      'double-text-demon',
      [
        (a) => `${a.name} sent ${a.display}. At that point, it’s a monologue with a live studio audience.`,
        (a) => `${a.display}, straight, from ${a.name}. The reply button was right there.`,
        (a) => `Witness ${a.name}: ${a.display}. Was someone supposed to interrupt?`,
      ],
      [
        (a) => `${a.who} both peaked at ${a.display}. An unsettling level of patience from everyone else.`,
        (a) => `Tied at ${a.display}: ${a.who}. Neither of you has heard of a single, well-rounded message.`,
      ],
    ),
  },
  {
    id: 'sleep-schedule-criminal',
    name: 'Sleep Schedule Criminal',
    tagline: 'Nothing good happens at 3 AM. They did it anyway.',
    description:
      'Largest share of personal messages sent between midnight and 5 AM local time. Needs at least 30 messages and 8 late-night messages to qualify.',
    category: 'clock',
    scope: 'participant',
    glyph: '3AM',
    accent: 'cobalt',
    sensitive: true,
    metricLabel: 'Share of late-night messages',
    ineligibleReason: 'Nobody sent at least 8 messages between midnight and 5 AM (with 30+ messages overall).',
    candidates: (input) =>
      input.participants
        .filter((p) => p.messages >= 30 && p.lateNightMessages >= 8)
        .map<AwardCandidate>((p) => ({
          participantKey: p.key,
          name: p.name,
          metricValue: p.lateNightSharePercent,
          metricDisplay: `${pct(p.lateNightSharePercent)} of their messages landed between midnight and 5 AM`,
          secondary: `${formatInt(p.lateNightMessages)} late-night messages`,
        })),
    commentary: makeCommentary(
      'sleep-schedule-criminal',
      [
        (a) => `${pct(a.value)} of ${a.name}’s messages arrived between midnight and 5 AM. Sleep is a suggestion.`,
        (a) => `${a.name}: ${a.display}. Bold circadian choices.`,
        (a) => `Evidence of ${a.display} against ${a.name}. Court of public opinion finds them guilty of yapping past bedtime.`,
      ],
      [
        (a) => `${a.who} tied at ${a.display}. At least you’re all awake together.`,
        (a) => `A midnight tie: ${a.who} each had ${a.display}. The sun is a rumor to you people.`,
      ],
    ),
  },
  {
    id: 'night-shift',
    name: 'Night Shift',
    tagline: 'Clocking in while everyone else sleeps.',
    description:
      'Most messages sent between 10 PM and 6 AM local time — a broader window than the 3 AM award.',
    category: 'clock',
    scope: 'participant',
    glyph: 'NITE',
    accent: 'lavender',
    sensitive: true,
    metricLabel: 'Messages sent 10 PM – 6 AM',
    ineligibleReason: 'Nobody sent at least 15 messages between 10 PM and 6 AM.',
    candidates: (input) =>
      input.participants
        .filter((p) => p.nightShiftMessages >= 15)
        .map<AwardCandidate>((p) => ({
          participantKey: p.key,
          name: p.name,
          metricValue: p.nightShiftMessages,
          metricDisplay: `${formatInt(p.nightShiftMessages)} messages between 10 PM and 6 AM`,
          secondary: `${pct(share(p.nightShiftMessages, p.messages))} of their messages`,
        })),
    commentary: makeCommentary(
      'night-shift',
      [
        (a) => `${a.name} sent ${a.display}. The graveyard shift has a new employee of the month.`,
        (a) => `${a.display} for ${a.name} — someone has to keep the server warm overnight.`,
        (a) => `While sensible people slept, ${a.name} kept typing: ${a.display}.`,
      ],
      [
        (a) => `${a.who} both clocked ${a.display}. Management is reviewing your timecards.`,
        (a) => `A shared night shift: ${a.who} tied at ${a.display}.`,
      ],
    ),
  },
  {
    id: 'emoji-addict',
    name: 'Emoji Addict',
    tagline: 'Why type feelings when a tiny picture exists?',
    description:
      'Most emoji sent — Unicode emoji plus custom server emoji, counted per occurrence across all messages.',
    category: 'voice',
    scope: 'participant',
    glyph: 'EMO',
    accent: 'lime',
    metricLabel: 'Emoji sent',
    ineligibleReason: 'Nobody used at least 15 emoji.',
    candidates: (input) =>
      input.participants
        .filter((p) => p.emoji.total >= 15)
        .map<AwardCandidate>((p) => ({
          participantKey: p.key,
          name: p.name,
          metricValue: p.emoji.total,
          metricDisplay: `${formatInt(p.emoji.total)} emoji`,
          secondary: `${formatDecimal(p.emoji.perMessage, 2)} per message (${formatInt(p.emoji.unicode)} Unicode, ${formatInt(p.emoji.custom)} custom)`,
        })),
    commentary: makeCommentary(
      'emoji-addict',
      [
        (a) => `${a.name} sent ${a.display}. Words are apparently still in beta.`,
        (a) => `A grand total of ${a.display} from ${a.name}. Not one of them was strictly necessary.`,
        (a) => `${a.name} treated the emoji picker like a keyboard: ${a.display}.`,
      ],
      [
        (a) => `${a.who} tied at ${a.display} apiece. The emoji picker has filed for overtime.`,
        (a) => `${a.display} each for ${a.who}. A shared addiction, honestly.`,
      ],
    ),
  },
  {
    id: 'sticker-merchant',
    name: 'Sticker Merchant',
    tagline: 'A picture is worth a thousand words. Stickers are worth more.',
    description: 'Most stickers sent. A sticker counts once per sticker attached to a message.',
    category: 'voice',
    scope: 'participant',
    glyph: 'STK',
    accent: 'coral',
    metricLabel: 'Stickers sent',
    ineligibleReason: 'Nobody sent at least 3 stickers in this selection.',
    candidates: (input) =>
      input.participants
        .filter((p) => p.stickers >= 3)
        .map<AwardCandidate>((p) => ({
          participantKey: p.key,
          name: p.name,
          metricValue: p.stickers,
          metricDisplay: `${formatInt(p.stickers)} stickers`,
          secondary: `${pct(share(p.stickers, p.messages))} of their messages`,
        })),
    commentary: makeCommentary(
      'sticker-merchant',
      [
        (a) => `${a.name} sent ${a.display}. The spoken word never stood a chance.`,
        (a) => `${a.display} from ${a.name}. Not a single caption needed.`,
        (a) => `Business is booming down at ${a.name}’s sticker emporium: ${a.display}.`,
      ],
      [
        (a) => `${a.who} tied at ${a.display} apiece. The sticker economy is thriving.`,
        (a) => `${a.display} each for ${a.who}. A cartel, frankly.`,
      ],
    ),
  },
  {
    id: 'ceo-of-bro',
    name: 'CEO of Bro',
    tagline: 'Bro. Bro. Bro. Bro. Bro.',
    description:
      'Highest rate of the word “bro” per 1,000 words written (at least 5 uses and 200 words to qualify).',
    category: 'voice',
    scope: 'participant',
    glyph: 'BRO',
    accent: 'cobalt',
    metricLabel: '“Bro”s per 1,000 words',
    ineligibleReason: 'Nobody used “bro” at least 5 times (with 200+ words written).',
    candidates: (input) =>
      input.participants
        .filter((p) => p.broCount >= 5 && p.totalWords >= 200)
        .map<AwardCandidate>((p) => ({
          participantKey: p.key,
          name: p.name,
          metricValue: p.broPer1000Words,
          metricDisplay: `${formatDecimal(p.broPer1000Words, 1)} “bro”s per 1,000 words`,
          secondary: `${formatInt(p.broCount)} “bro”s in total`,
        })),
    commentary: makeCommentary(
      'ceo-of-bro',
      [
        (a) => `${a.name} wrote ${a.display}. Shareholders are thrilled.`,
        (a) => `At ${a.display}, ${a.name} has earned the corner office. Bro.`,
        (a) => `${a.name}: ${a.display}. The word has lost all meaning, and that’s the point.`,
      ],
      [
        (a) => `${a.who} tied at ${a.display}. Co-CEOs, bro.`,
        (a) => `A boardroom deadlock: ${a.who} each hit ${a.display}.`,
      ],
    ),
  },
  {
    id: 'link-distributor',
    name: 'Link Distributor',
    tagline: 'Just sending you a little something to read.',
    description: 'Most links shared (markdown links and bare URLs counted once each).',
    category: 'chaos',
    scope: 'participant',
    glyph: 'URL',
    accent: 'lavender',
    metricLabel: 'Links shared',
    ineligibleReason: 'Nobody shared at least 3 links.',
    candidates: (input) =>
      input.participants
        .filter((p) => p.links >= 3)
        .map<AwardCandidate>((p) => ({
          participantKey: p.key,
          name: p.name,
          metricValue: p.links,
          metricDisplay: `${formatInt(p.links)} links shared`,
          secondary: `a link in ${pct(share(p.links, p.messages))} of their messages`,
        })),
    commentary: makeCommentary(
      'link-distributor',
      [
        (a) => `${a.name} shared ${a.display}. Your open-tabs situation is your own problem now.`,
        (a) => `${a.display} from ${a.name}. Somewhere, a reading list is weeping.`,
        (a) => `Nobody asked, but ${a.name} delivered ${a.display} anyway.`,
      ],
      [
        (a) => `${a.who} tied at ${a.display} apiece. The reading list is now a reading pile.`,
        (a) => `${a.display} each for ${a.who}. Open tabs are a shared responsibility.`,
      ],
    ),
  },
  {
    id: 'question-machine',
    name: 'Question Machine',
    tagline: 'Curiosity, weaponised.',
    description: 'Most messages containing a question mark. Every message with a “?” counts once.',
    category: 'chaos',
    scope: 'participant',
    glyph: 'HM?',
    accent: 'coral',
    metricLabel: 'Questions asked',
    ineligibleReason: 'Nobody asked at least 10 questions (messages containing a “?”).',
    candidates: (input) =>
      input.participants
        .filter((p) => p.questions >= 10)
        .map<AwardCandidate>((p) => ({
          participantKey: p.key,
          name: p.name,
          metricValue: p.questions,
          metricDisplay: `${formatInt(p.questions)} questions asked`,
          secondary: `${pct(share(p.questions, p.messages))} of their messages include a “?”`,
        })),
    commentary: makeCommentary(
      'question-machine',
      [
        (a) => `${a.name} asked ${a.display}. The rest of the chat is tired of answers.`,
        (a) => `${a.display} from ${a.name}. Not a single one was rhetorical.`,
        (a) => `Every conversation with ${a.name} comes with homework: ${a.display}.`,
      ],
      [
        (a) => `${a.who} tied at ${a.display} apiece. An insufferable amount of curiosity.`,
        (a) => `${a.display} each for ${a.who}. Nobody gets to leave the chat until you’re satisfied.`,
      ],
    ),
  },
  {
    id: 'professional-ghoster',
    name: 'Professional Ghoster',
    tagline: 'Left on read. Repeatedly.',
    description:
      'Slowest median reply time when someone else posted and this person later replied within 12 hours. Needs at least 8 prompts and 5 recorded replies. Joke award — a slow reply is not a character flaw.',
    category: 'chaos',
    scope: 'participant',
    glyph: 'GHO',
    accent: 'cobalt',
    sensitive: true,
    metricLabel: 'Median reply time (slowest)',
    ineligibleReason: 'Not enough data: needs 8 prompts from other people and 5 replies within 12 hours.',
    candidates: (input) =>
      input.participants
        .filter((p) => p.response.prompts >= 8 && p.response.responses >= 5 && p.response.medianMs !== null)
        .map<AwardCandidate>((p) => ({
          participantKey: p.key,
          name: p.name,
          metricValue: p.response.medianMs ?? 0,
          metricDisplay: `a median reply time of ${formatDuration(p.response.medianMs ?? 0)}`,
          secondary: `replied to ${pct(p.response.responseRatePercent)} of ${formatInt(p.response.prompts)} prompts within 12 hours`,
        })),
    commentary: makeCommentary(
      'professional-ghoster',
      [
        (a) => `${a.name} posted ${a.display}. We’ll check back next fiscal quarter.`,
        (a) => `${a.display} for ${a.name}. The read receipt? Seen, admired, ignored.`,
        (a) => `${a.name} is not ignoring you. ${a.name} is just answering at their own pace: ${a.display}.`,
      ],
      [
        (a) => `${a.who} tied with ${a.display}. Synchronised silence.`,
        (a) => `A tie at ${a.display}: ${a.who}. Neither of you should expect a fast reply.`,
      ],
    ),
  },
  {
    id: 'quick-draw',
    name: 'Quick Draw',
    tagline: 'Fastest thumbs in the chat.',
    description:
      'Fastest median reply time when someone else posted. Requires 8 prompts and 5 replies within 12 hours. Replies after 12 hours are ignored for everyone.',
    category: 'chaos',
    scope: 'participant',
    glyph: 'ZAP',
    accent: 'lime',
    sensitive: true,
    metricLabel: 'Median reply time (fastest)',
    ineligibleReason: 'Not enough data: needs 8 prompts from other people and 5 replies within 12 hours.',
    candidates: (input) =>
      input.participants
        .filter((p) => p.response.prompts >= 8 && p.response.responses >= 5 && p.response.medianMs !== null)
        .map<AwardCandidate>((p) => ({
          participantKey: p.key,
          name: p.name,
          metricValue: -(p.response.medianMs ?? 0),
          metricDisplay: `a median reply time of ${formatDuration(p.response.medianMs ?? 0)}`,
          secondary: `answered ${formatInt(p.response.responses)} of ${formatInt(p.response.prompts)} prompts within 12 hours`,
        })),
    commentary: makeCommentary(
      'quick-draw',
      [
        (a) => `${a.name}, with ${a.display}. The phone was already in hand.`,
        (a) => `${a.display} for ${a.name}. Blink and you missed the reply.`,
        (a) => `Presenting ${a.name}: ${a.display}. Notifications are less of a suggestion, more of a reflex.`,
      ],
      [
        (a) => `${a.who} tied with ${a.display}. Both of you need to put the phone down.`,
        (a) => `A photo finish: ${a.who} both replied in ${a.display.replace('a median reply time of ', '')} at the median.`,
      ],
    ),
  },
  {
    id: 'caps-lock-warrior',
    name: 'Caps Lock Warrior',
    tagline: 'WHY IS THIS SO LOUD.',
    description:
      'Most ALL-CAPS messages (at least 4 letters with 60%+ uppercase) — and at least 10% of their messages to qualify.',
    category: 'voice',
    scope: 'participant',
    glyph: 'CAPS',
    accent: 'coral',
    metricLabel: 'ALL-CAPS messages',
    ineligibleReason: 'Nobody sent at least 4 ALL-CAPS messages making up 10%+ of their messages.',
    candidates: (input) =>
      input.participants
        .filter((p) => p.shoutyMessages >= 4 && p.shoutySharePercent >= 10)
        .map<AwardCandidate>((p) => ({
          participantKey: p.key,
          name: p.name,
          metricValue: p.shoutyMessages,
          metricDisplay: `${formatInt(p.shoutyMessages)} ALL-CAPS messages`,
          secondary: `${pct(p.shoutySharePercent)} of their messages`,
        })),
    commentary: makeCommentary(
      'caps-lock-warrior',
      [
        (a) => `${a.name} sent ${a.display}. WE HEARD YOU THE FIRST TIME.`,
        (a) => `${a.display} from ${a.name}. The shift key is not a toy.`,
        (a) => `For ${a.name}, indoor voice is a myth: ${a.display}.`,
      ],
      [
        (a) => `${a.who} tied at ${a.display} apiece. SORRY, CAN YOU BOTH KEEP IT DOWN?`,
        (a) => `${a.display} each for ${a.who}. Nobody in this chat has working volume control.`,
      ],
    ),
  },
  {
    id: 'lowercase-loyalist',
    name: 'Lowercase Loyalist',
    tagline: 'capital letters are a commitment.',
    description:
      'Highest share of all-lowercase messages among people who sent at least 25 messages (minimum 15 lowercase messages).',
    category: 'voice',
    scope: 'participant',
    glyph: 'abc',
    accent: 'lavender',
    metricLabel: 'Share of lowercase messages',
    ineligibleReason: 'Nobody sent at least 15 all-lowercase messages (with 25+ messages overall).',
    candidates: (input) =>
      input.participants
        .filter((p) => p.messages >= 25 && p.lowercaseMessages >= 15)
        .map<AwardCandidate>((p) => ({
          participantKey: p.key,
          name: p.name,
          metricValue: p.lowercaseSharePercent,
          metricDisplay: `${pct(p.lowercaseSharePercent)} of their messages are all lowercase`,
          secondary: `${formatInt(p.lowercaseMessages)} lowercase-only messages`,
        })),
    commentary: makeCommentary(
      'lowercase-loyalist',
      [
        (a) => `${a.name}: ${a.display}. the shift key remains untouched.`,
        (a) => `${pct(a.value)} lowercase for ${a.name}. not a single capital, not even for emphasis.`,
        (a) => `e.e. cummings would like to stan ${a.name}: ${a.display}.`,
      ],
      [
        (a) => `${a.who} tied at ${a.display}. quiet typing from both of you.`,
        (a) => `${a.display} each for ${a.who}. lowercase solidarity.`,
      ],
    ),
  },
  {
    id: 'one-word-wonder',
    name: 'One Word Wonder',
    tagline: 'Brevity is the soul of yapping.',
    description:
      'Highest share of very short messages — two words or fewer — among people with at least 25 messages and 15 short messages.',
    category: 'voice',
    scope: 'participant',
    glyph: '1W',
    accent: 'lime',
    metricLabel: 'Share of messages ≤ 2 words',
    ineligibleReason: 'Nobody sent at least 15 messages of two words or fewer (with 25+ messages overall).',
    candidates: (input) =>
      input.participants
        .filter((p) => p.messages >= 25 && p.shortMessages >= 15)
        .map<AwardCandidate>((p) => ({
          participantKey: p.key,
          name: p.name,
          metricValue: p.shortSharePercent,
          metricDisplay: `${pct(p.shortSharePercent)} of their messages are two words or fewer`,
          secondary: `${formatInt(p.shortMessages)} tiny messages`,
        })),
    commentary: makeCommentary(
      'one-word-wonder',
      [
        (a) => `${pct(a.value)} of ${a.name}’s messages are two words or fewer. Economy of language, or just laziness? Yes.`,
        (a) => `${a.name}: ${a.display}. Brevity is a lifestyle.`,
        (a) => `${a.name} has mastered the art of saying almost nothing: ${a.display}.`,
      ],
      [
        (a) => `${a.who} tied at ${a.display}. Minimalists, the both of you.`,
        (a) => `${a.display} each for ${a.who}. So few words, so much silence.`,
      ],
    ),
  },
  {
    id: 'keyboard-marathoner',
    name: 'Keyboard Marathoner',
    tagline: '26.2 miles of text.',
    description: 'Most characters typed across all messages in the selection.',
    category: 'volume',
    scope: 'participant',
    glyph: 'KEY',
    accent: 'cobalt',
    metricLabel: 'Characters typed',
    ineligibleReason: 'Nobody typed at least 2,000 characters.',
    candidates: (input) =>
      input.participants
        .filter((p) => p.totalCharacters >= 2_000)
        .map<AwardCandidate>((p) => ({
          participantKey: p.key,
          name: p.name,
          metricValue: p.totalCharacters,
          metricDisplay: `${formatInt(p.totalCharacters)} characters typed`,
          secondary: `${formatInt(p.totalWords)} words, averaging ${formatInt(p.avgCharsPerMessage)} characters per message`,
        })),
    commentary: makeCommentary(
      'keyboard-marathoner',
      [
        (a) => `${a.name} typed ${a.display}. Somewhere, a spacebar is requesting a replacement.`,
        (a) => `${a.display} from ${a.name}. Consider this your finisher’s medal.`,
        (a) => `The keyboard has filed a restraining order against ${a.name}: ${a.display}.`,
      ],
      [
        (a) => `${a.who} tied at ${a.display} apiece. A two-person typing marathon, no water station.`,
        (a) => `${a.display} each for ${a.who}. Your wrists have our condolences.`,
      ],
    ),
  },
  {
    id: 'the-regular',
    name: 'The Regular',
    tagline: 'Same chat. Same seat. Every day.',
    description: 'Most distinct local calendar days with at least one message.',
    category: 'clock',
    scope: 'participant',
    glyph: 'REG',
    accent: 'lime',
    metricLabel: 'Active days',
    ineligibleReason: 'Nobody showed up on at least 5 different days.',
    candidates: (input) =>
      input.participants
        .filter((p) => p.activeDays >= 5)
        .map<AwardCandidate>((p) => ({
          participantKey: p.key,
          name: p.name,
          metricValue: p.activeDays,
          metricDisplay: `${formatInt(p.activeDays)} active days`,
          secondary: `present on ${pct(share(p.activeDays, input.overview.spanDays))} of days in the selection`,
        })),
    commentary: makeCommentary(
      'the-regular',
      [
        (a) => `${a.name} showed up on ${a.display}. Like a sitcom character who never misses an episode.`,
        (a) => `${a.display} for ${a.name}. The group chat’s most reliable fixture.`,
        (a) => `Rain or shine, ${a.name} was there: ${a.display}.`,
      ],
      [
        (a) => `${a.who} tied at ${a.display} apiece. The furniture of this chat.`,
        (a) => `${a.display} each for ${a.who}. Neither of you has ever missed a shift.`,
      ],
    ),
  },
  {
    id: 'the-archivist',
    name: 'The Archivist',
    tagline: 'Files. Files. Files.',
    description: 'Most attachments posted, including images, videos, audio and other files.',
    category: 'chaos',
    scope: 'participant',
    glyph: 'ARC',
    accent: 'lavender',
    metricLabel: 'Attachments posted',
    ineligibleReason: 'Nobody posted at least 5 attachments.',
    candidates: (input) =>
      input.participants
        .filter((p) => p.attachments >= 5)
        .map<AwardCandidate>((p) => ({
          participantKey: p.key,
          name: p.name,
          metricValue: p.attachments,
          metricDisplay: `${formatInt(p.attachments)} attachments posted`,
          secondary: `${formatInt(p.imageAttachments)} of them images`,
        })),
    commentary: makeCommentary(
      'the-archivist',
      [
        (a) => `${a.name} posted ${a.display}. This is now a shared drive with a chat feature.`,
        (a) => `${a.display} from ${a.name}. Your storage quota sends its regards.`,
        (a) => `Nobody has to ask ${a.name} for receipts: ${a.display}.`,
      ],
      [
        (a) => `${a.who} tied at ${a.display} apiece. The archive is now a committee.`,
        (a) => `${a.display} each for ${a.who}. Nobody will ever find anything in this chat again.`,
      ],
    ),
  },
  {
    id: 'meme-curator',
    name: 'Meme Curator',
    tagline: 'Their love language is image files.',
    description: 'Most image attachments posted (PNG, JPG, GIF, WebP and similar formats).',
    category: 'chaos',
    scope: 'participant',
    glyph: 'MEM',
    accent: 'coral',
    metricLabel: 'Image attachments',
    ineligibleReason: 'Nobody posted at least 3 image attachments.',
    candidates: (input) =>
      input.participants
        .filter((p) => p.imageAttachments >= 3)
        .map<AwardCandidate>((p) => ({
          participantKey: p.key,
          name: p.name,
          metricValue: p.imageAttachments,
          metricDisplay: `${formatInt(p.imageAttachments)} images posted`,
          secondary: `${formatInt(p.attachments)} attachments in total`,
        })),
    commentary: makeCommentary(
      'meme-curator',
      [
        (a) => `${a.name} posted ${a.display}. A gallery opening, minus the canapés.`,
        (a) => `${a.display} from ${a.name}. You’re not a participant; you’re the gift shop.`,
        (a) => `The curation is impeccable: ${a.display} by ${a.name}.`,
      ],
      [
        (a) => `${a.who} tied at ${a.display} apiece. A joint exhibition.`,
        (a) => `${a.display} each for ${a.who}. The group chat has two curators and no security.`,
      ],
    ),
  },
  {
    id: 'the-echo',
    name: 'The Echo',
    tagline: 'Say it again. And again. And again.',
    description:
      'The person with the single most repeated phrase (2–3 word phrases within one message that include a content word, counted across all their messages; at least 3 uses).',
    category: 'voice',
    scope: 'participant',
    glyph: 'ECO',
    accent: 'lime',
    metricLabel: 'Most repeated phrase',
    ineligibleReason: 'Nobody repeated a 2–3 word phrase at least 3 times.',
    candidates: (input) => {
      const out: AwardCandidate[] = [];
      for (const p of input.participants) {
        const top = p.topPhrases[0];
        if (!top || top.count < 3) continue;
        out.push({
          participantKey: p.key,
          name: p.name,
          metricValue: top.count,
          metricDisplay: `“${top.phrase}” × ${formatInt(top.count)}`,
          secondary: 'their most repeated phrase',
        });
      }
      return out;
    },
    commentary: makeCommentary(
      'the-echo',
      [
        (a) => `${a.name} said ${a.display}. A catchphrase is born, whether they like it or not.`,
        (a) => `${a.display} from ${a.name}. It’s not a bug; it’s branding.`,
        (a) => `${a.name}, on repeat: ${a.display}. At some point, you have to commit to a second sentence.`,
      ],
      [
        (a) => `${a.who} tied at ${a.display} each. The chat has developed a chorus.`,
        (a) => `${a.display} apiece for ${a.who}. Say it again, I dare you.`,
      ],
    ),
  },
  {
    id: 'the-comeback',
    name: 'The Comeback',
    tagline: 'Gone for ages. Back like nothing happened.',
    description:
      'Longest silence between two consecutive messages from the same person — at least 24 hours. Hidden when sensitive stats are hidden.',
    category: 'clock',
    scope: 'participant',
    glyph: 'CMB',
    accent: 'coral',
    sensitive: true,
    metricLabel: 'Longest personal gap',
    ineligibleReason: 'Nobody disappeared for at least 24 hours before returning.',
    candidates: (input) =>
      input.participants
        .filter((p) => p.longestGap !== null && p.longestGap.gapMs >= DAY_MS)
        .map<AwardCandidate>((p) => {
          const gap = p.longestGap!;
          const tz = input.meta.timezone;
          return {
            participantKey: p.key,
            name: p.name,
            metricValue: gap.gapMs,
            metricDisplay: `${formatDurationRough(gap.gapMs)} away, then back`,
            secondary: `left ${formatDateShort(localDateOf(gap.beforeTimestamp, tz), { year: true })}, returned ${formatDateShort(localDateOf(gap.afterTimestamp, tz), { year: true })}`,
          };
        }),
    commentary: makeCommentary(
      'the-comeback',
      [
        (a) => `${a.name} was gone for ${a.display.replace(', then back', '')}. No apology, just vibes.`,
        (a) => `${a.name} pulled a ${a.display.replace(', then back', '')} disappearing act and strolled back in.`,
        (a) => `${a.display} for ${a.name}. The chat moved on without them, allegedly.`,
      ],
      [
        (a) => `${a.who} tied at ${a.display} each. Two very long holidays.`,
        (a) => `${a.display} apiece for ${a.who}. Both of you left without leaving a note.`,
      ],
    ),
  },
  {
    id: 'main-character',
    name: 'Main Character',
    tagline: 'The day the chat revolved around one person.',
    description: 'Most messages on a single local calendar day. Ties within a person’s own days resolve to the earliest date.',
    category: 'chaos',
    scope: 'participant',
    glyph: 'MC',
    accent: 'lavender',
    metricLabel: 'Messages in one day',
    ineligibleReason: 'Nobody sent at least 5 messages on a single day.',
    candidates: (input) =>
      input.participants
        .filter((p) => p.busiestDay !== null && p.busiestDay.count >= 5)
        .map<AwardCandidate>((p) => ({
          participantKey: p.key,
          name: p.name,
          metricValue: p.busiestDay!.count,
          metricDisplay: `${formatInt(p.busiestDay!.count)} messages on ${formatDateLong(p.busiestDay!.date)}`,
          secondary: `${pct(share(p.busiestDay!.count, p.messages))} of their messages, in one day`,
        })),
    commentary: makeCommentary(
      'main-character',
      [
        (a) => `${a.name} posted ${a.display}. Everyone else was a supporting cast member.`,
        (a) => `${a.display} — ${a.name} had a lot to say and a whole day to say it.`,
        (a) => `On one memorable day, ${a.name} delivered ${a.display}. The group chat became a solo podcast.`,
      ],
      [
        (a) => `${a.who} tied at ${a.display} each. Two main characters, one spotlight.`,
        (a) => `${a.display} apiece for ${a.who}. There can only be one, we were told.`,
      ],
    ),
  },
  {
    id: 'weekend-warrior',
    name: 'Weekend Warrior',
    tagline: 'Monday to Friday? Never heard of them.',
    description:
      'Highest share of messages sent on Saturday or Sunday local time, among people with at least 25 messages and 10 weekend messages.',
    category: 'clock',
    scope: 'participant',
    glyph: 'WKD',
    accent: 'lime',
    metricLabel: 'Share of weekend messages',
    ineligibleReason: 'Nobody sent at least 10 weekend messages (with 25+ messages overall).',
    candidates: (input) =>
      input.participants
        .filter((p) => p.messages >= 25 && p.weekendMessages >= 10)
        .map<AwardCandidate>((p) => ({
          participantKey: p.key,
          name: p.name,
          metricValue: p.weekendSharePercent,
          metricDisplay: `${pct(p.weekendSharePercent)} of their messages landed on weekends`,
          secondary: `${formatInt(p.weekendMessages)} Saturday and Sunday messages`,
        })),
    commentary: makeCommentary(
      'weekend-warrior',
      [
        (a) => `${a.name}: ${a.display}. Saturdays were not for resting.`,
        (a) => `${pct(a.value)} of ${a.name}’s messages arrive on Saturday and Sunday. The work-life balance is in shambles.`,
        (a) => `${a.name} treats the weekend like a full-time job: ${a.display}.`,
      ],
      [
        (a) => `${a.who} tied at ${a.display}. A weekend co-op.`,
        (a) => `${a.display} each for ${a.who}. Neither of you knows what a Sunday afternoon nap is.`,
      ],
    ),
  },
  {
    id: 'early-bird',
    name: 'Early Bird',
    tagline: 'The chat’s sunrise correspondent.',
    description: 'Most messages sent between 5 AM and 9 AM local time.',
    category: 'clock',
    scope: 'participant',
    glyph: '5AM',
    accent: 'coral',
    metricLabel: 'Messages sent 5 AM – 9 AM',
    ineligibleReason: 'Nobody sent at least 10 messages between 5 AM and 9 AM.',
    candidates: (input) =>
      input.participants
        .filter((p) => p.earlyBirdMessages >= 10)
        .map<AwardCandidate>((p) => ({
          participantKey: p.key,
          name: p.name,
          metricValue: p.earlyBirdMessages,
          metricDisplay: `${formatInt(p.earlyBirdMessages)} messages between 5 AM and 9 AM`,
          secondary: `${pct(share(p.earlyBirdMessages, p.messages))} of their messages`,
        })),
    commentary: makeCommentary(
      'early-bird',
      [
        (a) => `${a.name} sent ${a.display}. The sun wasn’t even fully awake.`,
        (a) => `Rise and grind: ${a.name} logged ${a.display} before most people found their shoes.`,
        (a) => `${a.name} is the reason your phone buzzed at 6:40 AM: ${a.display}.`,
      ],
      [
        (a) => `${a.who} tied at ${a.display}. The early worm gets… each other, we suppose.`,
        (a) => `${a.display} each before 9 AM for ${a.who}. Unreasonably productive mornings.`,
      ],
    ),
  },
  {
    id: 'lunch-legend',
    name: 'Lunch Legend',
    tagline: 'Midday. Fork in one hand, phone in the other.',
    description: 'Most messages sent between noon and 2 PM local time.',
    category: 'clock',
    scope: 'participant',
    glyph: 'NOON',
    accent: 'lavender',
    metricLabel: 'Messages sent 12 – 2 PM',
    ineligibleReason: 'Nobody sent at least 10 messages between noon and 2 PM.',
    candidates: (input) =>
      input.participants
        .filter((p) => p.lunchMessages >= 10)
        .map<AwardCandidate>((p) => ({
          participantKey: p.key,
          name: p.name,
          metricValue: p.lunchMessages,
          metricDisplay: `${formatInt(p.lunchMessages)} messages between noon and 2 PM`,
          secondary: `${pct(share(p.lunchMessages, p.messages))} of their messages`,
        })),
    commentary: makeCommentary(
      'lunch-legend',
      [
        (a) => `${a.name} sent ${a.display}. Chewing is optional; typing is not.`,
        (a) => `${a.display} from ${a.name} — lunch breaks are for yapping, apparently.`,
        (a) => `Every day at noon, ${a.name} clocks in: ${a.display}.`,
      ],
      [
        (a) => `${a.who} tied at ${a.display} apiece. A shared lunch table.`,
        (a) => `${a.display} each between noon and 2 PM for ${a.who}. Bon appétit.`,
      ],
    ),
  },
  {
    id: 'exclamation-enthusiast',
    name: 'Exclamation Enthusiast',
    tagline: 'Everything is urgent!!!',
    description:
      'Highest rate of exclamation marks per message (all messages, including multiple marks in one message), among people with 25+ messages and 15+ exclamation marks.',
    category: 'voice',
    scope: 'participant',
    glyph: '!!!',
    accent: 'coral',
    metricLabel: 'Exclamation marks per message',
    ineligibleReason: 'Nobody used at least 15 exclamation marks (with 25+ messages overall).',
    candidates: (input) =>
      input.participants
        .filter((p) => p.messages >= 25 && p.exclamations >= 15)
        .map<AwardCandidate>((p) => ({
          participantKey: p.key,
          name: p.name,
          metricValue: p.exclamationsPerMessage,
          metricDisplay: `${formatDecimal(p.exclamationsPerMessage, 2)} exclamation marks per message`,
          secondary: `${formatInt(p.exclamations)} in total`,
        })),
    commentary: makeCommentary(
      'exclamation-enthusiast',
      [
        (a) => `${a.name} averaged ${a.display}. Inside voice, meet inside punctuation.`,
        (a) => `${a.display} for ${a.name}. Everything is breaking news in their world.`,
        (a) => `Calm down, ${a.name}: ${a.display}.`,
      ],
      [
        (a) => `${a.who} tied at ${a.display}. The excitement is mutual.`,
        (a) => `${a.display} each for ${a.who}. Two people who’ve never met a period they liked.`,
      ],
    ),
  },
  {
    id: 'ellipsis-merchant',
    name: 'Ellipsis Merchant',
    tagline: 'Leaving every thought unfinished...',
    description: 'Most messages containing an ellipsis (“...” or “…”).',
    category: 'voice',
    scope: 'participant',
    glyph: '...',
    accent: 'lavender',
    metricLabel: 'Messages with an ellipsis',
    ineligibleReason: 'Nobody sent at least 5 messages containing an ellipsis.',
    candidates: (input) =>
      input.participants
        .filter((p) => p.ellipsisMessages >= 5)
        .map<AwardCandidate>((p) => ({
          participantKey: p.key,
          name: p.name,
          metricValue: p.ellipsisMessages,
          metricDisplay: `${formatInt(p.ellipsisMessages)} messages that trail off…`,
          secondary: `${pct(share(p.ellipsisMessages, p.messages))} of their messages`,
        })),
    commentary: makeCommentary(
      'ellipsis-merchant',
      [
        (a) => `${a.name} sent ${a.display}. Finish your sentences, we’re begging you.`,
        (a) => `${a.display} from ${a.name}. The suspense is killing absolutely nobody.`,
        (a) => `${a.name}… a person of few endings. ${a.display}…`,
      ],
      [
        (a) => `${a.who} tied at ${a.display} each… of course you did.`,
        (a) => `${a.display} apiece for ${a.who}. Neither of you knows how a sentence ends...`,
      ],
    ),
  },
  {
    id: 'actually-enthusiast',
    name: 'Actually Enthusiast',
    tagline: 'Well, actually…',
    description: 'Most uses of the word “actually” across all messages.',
    category: 'voice',
    scope: 'participant',
    glyph: 'ACT',
    accent: 'lime',
    metricLabel: '“Actually”s used',
    ineligibleReason: 'Nobody said “actually” at least 5 times.',
    candidates: (input) =>
      input.participants
        .filter((p) => p.actuallyCount >= 5)
        .map<AwardCandidate>((p) => ({
          participantKey: p.key,
          name: p.name,
          metricValue: p.actuallyCount,
          metricDisplay: `${formatInt(p.actuallyCount)} “actually”s`,
          secondary: `${formatDecimal(p.totalWords > 0 ? (p.actuallyCount / p.totalWords) * 1000 : 0, 1)} per 1,000 words`,
        })),
    commentary: makeCommentary(
      'actually-enthusiast',
      [
        (a) => `${a.name} said ${a.display}. The word “actually” has never felt so busy.`,
        (a) => `${a.display} from ${a.name}. Well, actually, that’s a lot.`,
        (a) => `${a.name} has ${a.display}. It’s the punctuation of being right on the internet.`,
      ],
      [
        (a) => `${a.who} tied at ${a.display} apiece. Actually, you’re both insufferable.`,
        (a) => `${a.display} each for ${a.who}. Actually, nobody asked.`,
      ],
    ),
  },
  {
    id: 'the-comedian',
    name: 'The Comedian',
    tagline: 'Laughing at their own jokes, probably.',
    description:
      'Most messages containing “lol”, “lmao”, “lmfao”, “rofl”, “haha”, “hehe”, 😂 or 🤣. A message counts once.',
    category: 'voice',
    scope: 'participant',
    glyph: 'LOL',
    accent: 'lime',
    metricLabel: 'Laugh-out-loud messages',
    ineligibleReason: 'Nobody sent at least 5 laugh-out-loud messages (lol, lmao, haha, 😂, 🤣…).',
    candidates: (input) =>
      input.participants
        .filter((p) => p.laughMessages >= 5)
        .map<AwardCandidate>((p) => ({
          participantKey: p.key,
          name: p.name,
          metricValue: p.laughMessages,
          metricDisplay: `${formatInt(p.laughMessages)} laugh-out-loud messages`,
          secondary: `${pct(share(p.laughMessages, p.messages))} of their messages`,
        })),
    commentary: makeCommentary(
      'the-comedian',
      [
        (a) => `${a.name} sent ${a.display}. At least someone finds this chat funny.`,
        (a) => `${a.display} from ${a.name}. A tight five, spread across the whole export.`,
        (a) => `The laugh track is mostly ${a.name}: ${a.display}.`,
      ],
      [
        (a) => `${a.who} tied at ${a.display} apiece. Double act.`,
        (a) => `${a.display} each for ${a.who}. You two are laughing at something, at least.`,
      ],
    ),
  },
  {
    id: 'the-hype-squad',
    name: 'The Hype Squad',
    tagline: 'fr. facts. this. exactly.',
    description:
      'Most messages that are pure agreement — the entire message is one of: fr, facts, fax, real, true, ong, this, word, exactly, agreed, yes, yeah, yep, yup, bet, say less, deadass, no cap, period, periodt, preach, 100 or 💯.',
    category: 'voice',
    scope: 'participant',
    glyph: 'FR',
    accent: 'lavender',
    metricLabel: 'Pure-agreement replies',
    ineligibleReason: 'Nobody sent at least 5 pure-agreement messages (“fr”, “facts”, “this”, “exactly”…).',
    candidates: (input) =>
      input.participants
        .filter((p) => p.agreementMessages >= 5)
        .map<AwardCandidate>((p) => ({
          participantKey: p.key,
          name: p.name,
          metricValue: p.agreementMessages,
          metricDisplay: `${formatInt(p.agreementMessages)} pure-agreement replies`,
          secondary: `${pct(share(p.agreementMessages, p.messages))} of their messages`,
        })),
    commentary: makeCommentary(
      'the-hype-squad',
      [
        (a) => `${a.name} sent ${a.display}. “Fr”, mostly.`,
        (a) => `No notes, no arguments, just ${a.display} from ${a.name}.`,
        (a) => `${a.name} is the YES man of the group: ${a.display}.`,
      ],
      [
        (a) => `${a.who} tied at ${a.display} apiece. fr fr.`,
        (a) => `${a.display} each for ${a.who}. Facts.`,
      ],
    ),
  },
  {
    id: 'the-novelist',
    name: 'The Novelist',
    tagline: 'One message. A whole chapter.',
    description: 'Longest single message by character count (trimmed), with a minimum of 200 characters.',
    category: 'volume',
    scope: 'participant',
    glyph: 'NOV',
    accent: 'cobalt',
    metricLabel: 'Longest single message',
    ineligibleReason: 'Nobody sent a single message of 200+ characters.',
    candidates: (input) =>
      input.participants
        .filter((p) => p.longestMessage !== null && p.longestMessage.characters >= 200)
        .map<AwardCandidate>((p) => ({
          participantKey: p.key,
          name: p.name,
          metricValue: p.longestMessage!.characters,
          metricDisplay: `${formatInt(p.longestMessage!.characters)} characters in a single message`,
          secondary: p.longestMessage!.excerpt ? quoteShort(p.longestMessage!.excerpt, 70) : null,
        })),
    commentary: makeCommentary(
      'the-novelist',
      [
        (a) => `${a.name} sent one message of ${a.display}. A bold new chapter for the chat.`,
        (a) => `${a.display} for ${a.name} — and yes, we read it. Mostly.`,
        (a) => `Publishing houses are watching ${a.name}: ${a.display}.`,
      ],
      [
        (a) => `${a.who} tied at ${a.display} apiece. Two memoirs, one chat.`,
        (a) => `${a.display} each for ${a.who}. Pulitzer committee, take note.`,
      ],
    ),
  },
  {
    id: 'the-sprinter',
    name: 'The Sprinter',
    tagline: 'Shows up, says everything, disappears.',
    description:
      'Highest average messages per active day, among people with at least 40 messages across at least 3 active days.',
    category: 'volume',
    scope: 'participant',
    glyph: 'SPR',
    accent: 'coral',
    metricLabel: 'Messages per active day',
    ineligibleReason: 'Nobody sent 40+ messages across at least 3 different days.',
    candidates: (input) =>
      input.participants
        .filter((p) => p.messages >= 40 && p.activeDays >= 3)
        .map<AwardCandidate>((p) => ({
          participantKey: p.key,
          name: p.name,
          metricValue: p.messagesPerActiveDay,
          metricDisplay: `${formatDecimal(p.messagesPerActiveDay, 1)} messages per active day`,
          secondary: `${formatInt(p.messages)} messages across ${formatInt(p.activeDays)} active days`,
        })),
    commentary: makeCommentary(
      'the-sprinter',
      [
        (a) => `${a.name} averaged ${a.display}. All gas, no brakes.`,
        (a) => `${a.display} for ${a.name}. A sprint, not a marathon.`,
        (a) => `${a.name} does not log on often; when they do, it’s ${a.display}.`,
      ],
      [
        (a) => `${a.who} tied at ${a.display} apiece. Photo finish, nobody breathing hard.`,
        (a) => `${a.display} each for ${a.who}. Two sprinters, zero pacing strategy.`,
      ],
    ),
  },
  {
    id: 'paragraph-poster',
    name: 'Paragraph Poster',
    tagline: 'Line breaks are free, apparently.',
    description:
      'Highest share of messages spanning three or more lines, among people with at least 25 messages and 5 multi-line messages.',
    category: 'chaos',
    scope: 'participant',
    glyph: '¶',
    accent: 'lavender',
    metricLabel: 'Share of 3+ line messages',
    ineligibleReason: 'Nobody sent at least 5 messages spanning 3+ lines (with 25+ messages overall).',
    candidates: (input) =>
      input.participants
        .filter((p) => p.messages >= 25 && p.multilineMessages >= 5)
        .map<AwardCandidate>((p) => ({
          participantKey: p.key,
          name: p.name,
          metricValue: share(p.multilineMessages, p.messages),
          metricDisplay: `${pct(share(p.multilineMessages, p.messages))} of their messages run 3+ lines`,
          secondary: `${formatInt(p.multilineMessages)} multi-paragraph messages`,
        })),
    commentary: makeCommentary(
      'paragraph-poster',
      [
        (a) => `${a.name}: ${a.display}. The return key is doing heavy lifting.`,
        (a) => `${a.display} for ${a.name}. Every thought gets its own floor.`,
        (a) => `${a.name} doesn’t send messages, ${a.name} sends memos: ${a.display}.`,
      ],
      [
        (a) => `${a.who} tied at ${a.display} apiece. Two newsletters, one chat.`,
        (a) => `${a.display} each for ${a.who}. The scroll bar is exhausted.`,
      ],
    ),
  },
  {
    id: 'walking-dictionary',
    name: 'Walking Dictionary',
    tagline: 'A different word every time.',
    description:
      'Most unique content words per 1,000 content-word occurrences (excluding common function words), among people who wrote at least 300 words with 200+ content-word occurrences.',
    category: 'voice',
    scope: 'participant',
    glyph: 'WRT',
    accent: 'lime',
    metricLabel: 'Vocabulary richness',
    ineligibleReason: 'Nobody wrote 300+ words with at least 200 content-word occurrences.',
    candidates: (input) =>
      input.participants
        .filter((p) => p.totalWords >= 300 && p.contentWordCount >= 200)
        .map<AwardCandidate>((p) => ({
          participantKey: p.key,
          name: p.name,
          metricValue: p.vocabularyRichness,
          metricDisplay: `${formatInt(p.vocabularyRichness)} different content words per 1,000`,
          secondary: `${formatInt(p.uniqueContentWords)} distinct content words across ${formatInt(p.totalWords)} words`,
        })),
    commentary: makeCommentary(
      'walking-dictionary',
      [
        (a) => `${a.name} used ${a.display}. Not a single synonym repeated, allegedly.`,
        (a) => `${a.display} for ${a.name}. The thesaurus is proud.`,
        (a) => `${a.name} treats vocabulary like a personal challenge: ${a.display}.`,
      ],
      [
        (a) => `${a.who} tied at ${a.display} each. Two thesauruses in a trench coat.`,
        (a) => `${a.display} apiece for ${a.who}. Impeccable word choice from both.`,
      ],
    ),
  },
  {
    id: 'reaction-magnet',
    name: 'Reaction Magnet',
    tagline: 'Everything they say gets a little 👍.',
    description: 'Most reactions received across all their messages (total reaction count from the export).',
    category: 'chaos',
    scope: 'participant',
    glyph: 'RCT',
    accent: 'coral',
    metricLabel: 'Reactions received',
    ineligibleReason: 'Nobody received at least 15 reactions.',
    candidates: (input) =>
      input.participants
        .filter((p) => p.reactionsReceived >= 15)
        .map<AwardCandidate>((p) => ({
          participantKey: p.key,
          name: p.name,
          metricValue: p.reactionsReceived,
          metricDisplay: `${formatInt(p.reactionsReceived)} reactions collected`,
          secondary: `${formatDecimal(p.reactionsReceived / Math.max(1, p.messages), 2)} per message on average`,
        })),
    commentary: makeCommentary(
      'reaction-magnet',
      [
        (a) => `${a.name} collected ${a.display}. The people have spoken, mostly in emoji.`,
        (a) => `${a.display} for ${a.name}. A crowd favourite, by popular demand.`,
        (a) => `Say something, receive ${a.display.split(' ')[0]} little trophies: that’s ${a.name}.`,
      ],
      [
        (a) => `${a.who} tied at ${a.display} each. The audience couldn’t choose.`,
        (a) => `${a.display} apiece for ${a.who}. Split the applause, you’ve earned it.`,
      ],
    ),
  },
  {
    id: 'last-word-legend',
    name: 'Last Word Legend',
    tagline: 'Never leaves a conversation first.',
    description:
      'Most sessions ended — the last message in a conversation session, where a session ends when no one posts for more than 45 minutes.',
    category: 'chaos',
    scope: 'participant',
    glyph: 'LWD',
    accent: 'cobalt',
    metricLabel: 'Sessions ended',
    ineligibleReason: 'Nobody ended at least 4 sessions (with 20+ messages overall).',
    candidates: (input) =>
      input.participants
        .filter((p) => p.messages >= 20 && p.sessionEndings >= 4)
        .map<AwardCandidate>((p) => ({
          participantKey: p.key,
          name: p.name,
          metricValue: p.sessionEndings,
          metricDisplay: `${formatInt(p.sessionEndings)} sessions ended`,
          secondary: 'always the final message before the chat went quiet',
        })),
    commentary: makeCommentary(
      'last-word-legend',
      [
        (a) => `${a.name} ended ${a.display}. Somebody has to hit send on the way out.`,
        (a) => `${a.display} for ${a.name}. The undisputed period at the end of every sentence.`,
        (a) => `${a.name} got the last word ${a.display.replace(/ sessions ended$/, ' times')}. You can stop typing now.`,
      ],
      [
        (a) => `${a.who} tied at ${a.display} each. Both of you fighting for the door handle.`,
        (a) => `${a.display} apiece for ${a.who}. Somebody has to leave first; neither of you will.`,
      ],
    ),
  },
];

/* ------------------------------------------------------------------------- */
/*  Group awards (3)                                                         */
/* ------------------------------------------------------------------------- */

const GROUP_NAME = 'The group chat';

const GROUP: AwardDefinition[] = [
  {
    id: 'the-yapocalypse',
    name: 'The Yapocalypse',
    tagline: 'The day the chat caught fire.',
    description: 'The single busiest local calendar day in the selection, with at least 8 messages.',
    category: 'group',
    scope: 'group',
    glyph: 'YPK',
    accent: 'lime',
    metricLabel: 'Messages in one day',
    ineligibleReason: 'No single day had at least 8 messages.',
    candidates: (input) => {
      const day = input.overview.busiestDay;
      if (!day || day.count < 8) return [];
      return [
        {
          participantKey: null,
          name: GROUP_NAME,
          metricValue: day.count,
          metricDisplay: `${formatInt(day.count)} messages on ${formatDateLong(day.date)}`,
          secondary:
            day.tiedWith.length > 0
              ? `also hit on ${day.tiedWith.map((d) => formatDateShort(d, { year: true })).join(', ')}`
              : 'the single busiest day on record',
        },
      ];
    },
    commentary: makeCommentary(
      'the-yapocalypse',
      [
        (a) => `${a.display}. The servers held, barely.`,
        (a) => `${a.display}. Historians will study this day.`,
        (a) => `${a.display}. Not a single person was busy that day, clearly.`,
      ],
      [(a) => `${a.display}. Twice.`],
    ),
  },
  {
    id: 'peak-yap-season',
    name: 'Peak Yap Season',
    tagline: 'The loudest month of the year.',
    description: 'The calendar month with the most messages in the selection, with at least 10 messages.',
    category: 'group',
    scope: 'group',
    glyph: 'PKS',
    accent: 'lavender',
    metricLabel: 'Messages in one month',
    ineligibleReason: 'No single month had at least 10 messages.',
    candidates: (input) => {
      const month = input.overview.busiestMonth;
      if (!month || month.count < 10) return [];
      return [
        {
          participantKey: null,
          name: GROUP_NAME,
          metricValue: month.count,
          metricDisplay: `${formatInt(month.count)} messages in ${formatMonth(month.month)}`,
          secondary: `${pct(share(month.count, input.overview.totalMessages))} of the whole selection`,
        },
      ];
    },
    commentary: makeCommentary(
      'peak-yap-season',
      [
        (a) => `${a.display}. The chat peaked and simply never apologised.`,
        (a) => `${a.display}. A season of extremely online behaviour.`,
        (a) => `${a.display}. Your thumbs needed a holiday after this one.`,
      ],
      [(a) => `${a.display}. Twice.`],
    ),
  },
  {
    id: 'the-streak',
    name: 'The Streak',
    tagline: 'A message every single day.',
    description: 'Longest run of consecutive local calendar days with at least one message, minimum 3 days.',
    category: 'group',
    scope: 'group',
    glyph: 'STR',
    accent: 'cobalt',
    metricLabel: 'Consecutive active days',
    ineligibleReason: 'The chat never managed 3 consecutive days with at least one message.',
    candidates: (input) => {
      const streak = input.overview.longestActiveStreak;
      if (streak.days < 3) return [];
      return [
        {
          participantKey: null,
          name: GROUP_NAME,
          metricValue: streak.days,
          metricDisplay: `${formatInt(streak.days)} consecutive days with messages`,
          secondary: formatDateRange(streak.startDate, streak.endDate),
        },
      ];
    },
    commentary: makeCommentary(
      'the-streak',
      [
        (a) => `${a.display}, ${a.primary.secondary ?? 'without a single day off'}. Consistency is a kind of chaos.`,
        (a) => `${a.display}. Nobody wanted to be the one to break it.`,
        (a) => `${a.display}. A daily habit, for better or worse.`,
      ],
      [(a) => `${a.display}.`],
    ),
  },
];

export const AWARD_DEFINITIONS: AwardDefinition[] = [...INDIVIDUAL, ...GROUP];

export const AWARD_COUNT = AWARD_DEFINITIONS.length;

/** Convenience for UI: group results by category, preserving definition order. */
export function awardCategoryLabel(category: AwardDefinition['category']): string {
  switch (category) {
    case 'volume':
      return 'Volume';
    case 'voice':
      return 'Voice';
    case 'clock':
      return 'Clock';
    case 'chaos':
      return 'Chaos';
    case 'group':
      return 'Group honours';
    default: {
      const neverCategory: never = category;
      return String(neverCategory);
    }
  }
}

// Keep `AwardInput` referenced for downstream type-only consumers of this module.
export type { AwardInput, CommentaryArgs };
