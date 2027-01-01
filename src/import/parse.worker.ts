import { detectFormat, parseExportText } from './detectFormat';
import { ImportError, toImportError } from './errors';
import { buildDataset, validateFiles } from './pipeline';
import type { SourceFileInfo } from './types';
import type { ParseRequest, ParseWorkerMessage, SerializedError } from './protocol';
import { workerScope } from '../lib/workerScope';

const scope = workerScope();

function serializeError(error: ImportError): SerializedError {
  return {
    code: error.code,
    message: error.message,
    ...(error.hint ? { hint: error.hint } : {}),
    ...(error.fileName ? { fileName: error.fileName } : {}),
  };
}

async function readFileText(file: File, onProgress: (fraction: number) => void): Promise<string> {
  if (typeof file.stream !== 'function') {
    onProgress(0.4);
    const text = await file.text();
    onProgress(1);
    return text;
  }
  const reader = file.stream().getReader();
  const decoder = new TextDecoder('utf-8');
  let received = 0;
  const chunks: string[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    chunks.push(decoder.decode(value, { stream: true }));
    if (file.size > 0) onProgress(Math.min(1, received / file.size));
  }
  chunks.push(decoder.decode());
  onProgress(1);
  return chunks.join('');
}

scope.onmessage = async (event: MessageEvent<ParseRequest>) => {
  const post = (msg: ParseWorkerMessage) => scope.postMessage(msg);
  try {
    const { files, demo } = event.data;
    const { accepted, rejected } = validateFiles(files);

    if (accepted.length === 0) {
      post({ kind: 'parse-done', dataset: null, failures: [], rejected });
      return;
    }

    const failures: SerializedError[] = [];
    const parsed: Array<{ result: ReturnType<typeof parseExportText>; file: SourceFileInfo }> = [];
    const count = accepted.length;

    for (let i = 0; i < count; i += 1) {
      const file = accepted[i]!;
      const base = i / count;
      const span = 1 / count;
      post({
        kind: 'parse-progress',
        overall: base,
        label: `Reading ${file.name}`,
        fileName: file.name,
        fileIndex: i,
        fileCount: count,
      });
      try {
        const format = detectFormat(file.name);
        if (!format) {
          throw new ImportError('UNSUPPORTED_TYPE', `“${file.name}” isn’t a supported export type.`, {
            fileName: file.name,
            hint: 'Use JSON, HTML, TXT or CSV files from DiscordChatExporter.',
          });
        }
        const text = await readFileText(file, (f) => {
          post({
            kind: 'parse-progress',
            overall: base + span * 0.45 * f,
            label: `Reading ${file.name}`,
            fileName: file.name,
            fileIndex: i,
            fileCount: count,
          });
        });
        post({
          kind: 'parse-progress',
          overall: base + span * 0.45,
          label: `Parsing ${file.name}`,
          fileName: file.name,
          fileIndex: i,
          fileCount: count,
        });
        const result = parseExportText(file.name, text, format, (f) => {
          post({
            kind: 'parse-progress',
            overall: base + span * (0.45 + 0.5 * f),
            label: `Parsing ${file.name}`,
            fileName: file.name,
            fileIndex: i,
            fileCount: count,
          });
        });
        parsed.push({
          result,
          file: {
            name: file.name,
            format,
            sizeBytes: file.size,
            rawMessages: result.stats.rawMessages,
            keptMessages: result.messages.length,
          },
        });
      } catch (error) {
        const importError = toImportError(error, file.name);
        failures.push(serializeError(importError));
      }
    }

    if (parsed.length === 0) {
      post({ kind: 'parse-done', dataset: null, failures, rejected });
      return;
    }

    post({
      kind: 'parse-progress',
      overall: 0.96,
      label: 'Merging conversations',
      fileName: '',
      fileIndex: count - 1,
      fileCount: count,
    });

    const dataset = buildDataset(parsed, { demo });
    post({ kind: 'parse-progress', overall: 1, label: 'Done', fileName: '', fileIndex: count - 1, fileCount: count });
    post({ kind: 'parse-done', dataset, failures, rejected });
  } catch (error) {
    const importError = toImportError(error);
    post({ kind: 'parse-fatal', error: serializeError(importError) });
  }
};
