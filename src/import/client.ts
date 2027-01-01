import type { RejectedFile } from './pipeline';
import type { ParseProgress, ParseRequest, ParseWorkerMessage, SerializedError } from './protocol';
import type { Dataset } from './types';

export interface ImportOutcome {
  dataset: Dataset | null;
  failures: SerializedError[];
  rejected: RejectedFile[];
}

export interface ParseFilesOptions {
  demo?: boolean;
  onProgress?: (progress: ParseProgress) => void;
  signal?: AbortSignal;
}

function abortError(): Error {
  const err = new Error('Import cancelled');
  err.name = 'AbortError';
  return err;
}

/**
 * Parse one or more files in a dedicated worker. Files never leave the browser:
 * they are structured-cloned into the worker, read there and discarded afterwards.
 */
export function parseFiles(files: File[], options: ParseFilesOptions = {}): Promise<ImportOutcome> {
  return new Promise((resolve, reject) => {
    if (files.length === 0) {
      resolve({ dataset: null, failures: [], rejected: [] });
      return;
    }
    if (options.signal?.aborted) {
      reject(abortError());
      return;
    }

    const worker = new Worker(new URL('./parse.worker.ts', import.meta.url), { type: 'module' });
    let settled = false;

    const cleanup = () => {
      worker.onmessage = null;
      worker.onerror = null;
      worker.terminate();
      options.signal?.removeEventListener('abort', onAbort);
    };

    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      cleanup();
      fn();
    };

    const onAbort = () => finish(() => reject(abortError()));
    options.signal?.addEventListener('abort', onAbort);

    worker.onmessage = (event: MessageEvent<ParseWorkerMessage>) => {
      const msg = event.data;
      if (msg.kind === 'parse-progress') {
        options.onProgress?.({
          overall: msg.overall,
          label: msg.label,
          fileName: msg.fileName,
          fileIndex: msg.fileIndex,
          fileCount: msg.fileCount,
        });
        return;
      }
      if (msg.kind === 'parse-done') {
        finish(() => resolve({ dataset: msg.dataset, failures: msg.failures, rejected: msg.rejected }));
        return;
      }
      if (msg.kind === 'parse-fatal') {
        finish(() => resolve({ dataset: null, failures: [msg.error], rejected: [] }));
      }
    };

    worker.onerror = (event) => {
      finish(() =>
        reject(new Error(event.message || 'The import worker stopped unexpectedly.')),
      );
    };

    const request: ParseRequest = { files, demo: Boolean(options.demo) };
    try {
      worker.postMessage(request);
    } catch {
      finish(() => reject(new Error('Your browser could not hand the files to the import worker.')));
    }
  });
}
