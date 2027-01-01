import type { Dataset } from './types';
import type { RejectedFile } from './pipeline';

export interface SerializedError {
  code: string;
  message: string;
  hint?: string;
  fileName?: string;
}

export interface ParseRequest {
  files: File[];
  demo: boolean;
}

export interface ParseProgressMessage {
  kind: 'parse-progress';
  overall: number;
  label: string;
  fileName: string;
  fileIndex: number;
  fileCount: number;
}

export type ParseWorkerMessage =
  | ParseProgressMessage
  | {
      kind: 'parse-done';
      dataset: Dataset | null;
      failures: SerializedError[];
      rejected: RejectedFile[];
    }
  | { kind: 'parse-fatal'; error: SerializedError };

export interface ParseProgress {
  overall: number;
  label: string;
  fileName: string;
  fileIndex: number;
  fileCount: number;
}
