import type { AnalyzeRequest, AnalyzeWorkerMessage } from './protocol';
import type { AnalysisResult } from './types';

export class AnalysisError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AnalysisError';
  }
}

function abortError(): Error {
  const err = new Error('Analysis cancelled');
  err.name = 'AbortError';
  return err;
}

/** Run the analytics engine in a dedicated worker and resolve with the finished analysis. */
export function runAnalysis(
  request: AnalyzeRequest,
  options: { onProgress?: (fraction: number) => void; signal?: AbortSignal } = {},
): Promise<AnalysisResult> {
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(abortError());
      return;
    }
    const worker = new Worker(new URL('./analyze.worker.ts', import.meta.url), { type: 'module' });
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

    worker.onmessage = (event: MessageEvent<AnalyzeWorkerMessage>) => {
      const msg = event.data;
      if (msg.kind === 'analyze-progress') {
        options.onProgress?.(msg.fraction);
        return;
      }
      if (msg.kind === 'analyze-done') {
        finish(() => resolve(msg.result));
        return;
      }
      if (msg.kind === 'analyze-error') {
        finish(() => reject(new AnalysisError(msg.error.message)));
      }
    };
    worker.onerror = () => {
      finish(() => reject(new AnalysisError('The analysis worker stopped unexpectedly. Try again.')));
    };

    try {
      worker.postMessage(request);
    } catch {
      finish(() => reject(new AnalysisError('Your browser could not start the analysis worker.')));
    }
  });
}
