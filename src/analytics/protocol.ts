import type { ExportFormat, NormalizedMessage, ScopeOptions, SourceFileInfo } from '../import/types';
import type { SerializedError } from '../import/protocol';
import type { AnalysisResult } from './types';

export interface AnalyzeRequest {
  messages: NormalizedMessage[];
  scope: ScopeOptions;
  title: string;
  subtitle: string;
  demo: boolean;
  files: SourceFileInfo[];
  formats: ExportFormat[];
}

export type AnalyzeWorkerMessage =
  | { kind: 'analyze-progress'; fraction: number }
  | { kind: 'analyze-done'; result: AnalysisResult }
  | { kind: 'analyze-error'; error: SerializedError };
