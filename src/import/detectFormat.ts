import { ImportError } from './errors';
import { parseJsonExport } from './parseJson';
import { parseHtmlExport } from './parseHtml';
import { parseTxtExport } from './parseTxt';
import { parseCsvExport } from './parseCsv';
import { SUPPORTED_EXTENSIONS } from './types';
import type { ExportFormat, ParseResult, ParserContext } from './types';

export function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  if (dot === -1) return '';
  return fileName.slice(dot + 1).toLowerCase();
}

/** Determine the export format from the file name, with a small content sniff for odd cases. */
export function detectFormat(fileName: string, text?: string): ExportFormat | null {
  const ext = extensionOf(fileName);
  const byExt = SUPPORTED_EXTENSIONS[ext];
  if (byExt) return byExt;
  if (ext === 'jsonl' || ext === 'ndjson') return null;
  if (text) {
    const head = text.slice(0, 512).trimStart();
    if (head.startsWith('{') || head.startsWith('[')) return 'json';
    if (/^<(!doctype|html)/i.test(head)) return 'html';
    if (/^Guild:|^Channel:|^AuthorID,"?Author/i.test(head)) return 'csv';
  }
  return null;
}

export function parseExportText(
  fileName: string,
  text: string,
  format: ExportFormat,
  onProgress?: (fraction: number) => void,
): ParseResult {
  const ctx: ParserContext = { fileName, onProgress };
  switch (format) {
    case 'json':
      return parseJsonExport(text, ctx);
    case 'html':
      return parseHtmlExport(text, ctx);
    case 'txt':
      return parseTxtExport(text, ctx);
    case 'csv':
      return parseCsvExport(text, ctx);
    default: {
      const neverFormat: never = format;
      throw new ImportError('UNSUPPORTED_TYPE', `Unsupported format: ${String(neverFormat)}`, {
        fileName,
      });
    }
  }
}
