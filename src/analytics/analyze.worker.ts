import { analyzeConversation } from './analyze';
import type { AnalyzeRequest, AnalyzeWorkerMessage } from './protocol';
import { workerScope } from '../lib/workerScope';

const scope = workerScope();

scope.onmessage = async (event: MessageEvent<AnalyzeRequest>) => {
  const post = (msg: AnalyzeWorkerMessage) => scope.postMessage(msg);
  const request = event.data;
  try {
    const result = await analyzeConversation(request.messages, request.scope, {
      title: request.title,
      subtitle: request.subtitle,
      demo: request.demo,
      files: request.files,
      formats: request.formats,
      onProgress: (fraction) => post({ kind: 'analyze-progress', fraction }),
    });
    post({ kind: 'analyze-done', result });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown analysis error';
    post({
      kind: 'analyze-error',
      error: {
        code: 'ANALYSIS_FAILED',
        message: /memory|allocation/i.test(message)
          ? 'Your browser ran out of memory while analysing this conversation. Try selecting fewer participants or a narrower date range.'
          : 'Something went wrong while analysing this conversation. Try a narrower selection.',
      },
    });
  }
};
