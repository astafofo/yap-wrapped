import type { AnalysisResult } from '../analytics/types';

export type AwardCategory = 'volume' | 'voice' | 'clock' | 'chaos' | 'group';

export type AwardScope = 'participant' | 'group';

export type AwardInput = Pick<AnalysisResult, 'overview' | 'participants' | 'dynamics' | 'meta'>;

export interface AwardCandidate {
  /** null for group-level awards. */
  participantKey: string | null;
  name: string;
  /** Primary comparison value. Higher wins. Rounded to avoid float dust. */
  metricValue: number;
  /** Human readable value, e.g. "1,284 messages". */
  metricDisplay: string;
  /** Short supporting value shown on result cards, e.g. "42% of all messages". */
  secondary: string | null;
}

export interface AwardWinner {
  participantKey: string | null;
  name: string;
  metricValue: number;
  metricDisplay: string;
  secondary: string | null;
}

export interface AwardResult {
  id: string;
  name: string;
  tagline: string;
  description: string;
  category: AwardCategory;
  scope: AwardScope;
  glyph: string;
  accent: 'lime' | 'lavender' | 'coral' | 'cobalt';
  /** Reply-time / inactivity awards are hidden on cards when the user hides sensitive stats. */
  sensitive: boolean;
  status: 'awarded' | 'skipped';
  winners: AwardWinner[];
  runnerUp: AwardWinner | null;
  tied: boolean;
  /** One deterministic piece of commentary for the award (tie note included). */
  commentary: string;
  skipReason: string | null;
  metricLabel: string;
  eligibleCount: number;
}

export interface AwardResults {
  results: AwardResult[];
  awardedCount: number;
  skippedCount: number;
  totalDefined: number;
}

export interface CommentaryArgs {
  /** First winner's name. */
  name: string;
  /** All winner names (joined for display in the commentary). */
  names: string[];
  /** "Maya" or "Maya and Dev" (or "Maya, Dev and Noor"). */
  who: string;
  value: number;
  display: string;
  primary: AwardCandidate;
  input: AwardInput;
  tied: boolean;
}

export interface AwardDefinition {
  id: string;
  name: string;
  tagline: string;
  description: string;
  category: AwardCategory;
  scope: AwardScope;
  glyph: string;
  accent: 'lime' | 'lavender' | 'coral' | 'cobalt';
  sensitive?: boolean;
  metricLabel: string;
  /** Reason shown in the explorer when no candidate qualifies. */
  ineligibleReason: string;
  /** Eligible candidates with their primary metric. Higher metric wins. */
  candidates: (input: AwardInput) => AwardCandidate[];
  /** Deterministic commentary. Use `pick(...)` for variation. */
  commentary: (args: CommentaryArgs) => string;
}
