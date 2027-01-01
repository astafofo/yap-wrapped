export type ImportErrorCode =
  | 'EMPTY_FILE'
  | 'TOO_LARGE'
  | 'UNSUPPORTED_TYPE'
  | 'INVALID_JSON'
  | 'NOT_A_CHAT_EXPORT'
  | 'NO_MESSAGES'
  | 'INVALID_HTML'
  | 'UNPARSABLE_TIMESTAMPS'
  | 'INVALID_CSV'
  | 'INVALID_TXT'
  | 'TOO_MANY_MESSAGES'
  | 'NOT_A_FILE';

/** A user-facing import failure. Messages never contain conversation content. */
export class ImportError extends Error {
  readonly code: ImportErrorCode;
  readonly hint: string | undefined;
  readonly fileName: string | undefined;

  constructor(code: ImportErrorCode, message: string, options?: { hint?: string; fileName?: string }) {
    super(message);
    this.name = 'ImportError';
    this.code = code;
    this.hint = options?.hint;
    this.fileName = options?.fileName;
  }
}

export function toImportError(error: unknown, fallbackFile?: string): ImportError {
  if (error instanceof ImportError) return error;
  const message = error instanceof Error ? error.message : 'Unknown error';
  // Never leak file content into error text.
  if (/quota|memory|allocation/i.test(message)) {
    return new ImportError(
      'TOO_LARGE',
      'This file was too large to process in your browser tab.',
      {
        fileName: fallbackFile,
        hint: 'Split the export into smaller date ranges with DiscordChatExporter, or use JSON format.',
      },
    );
  }
  return new ImportError('NOT_A_CHAT_EXPORT', 'This file could not be read as a chat export.', {
    fileName: fallbackFile,
    hint: 'Try exporting again as JSON with DiscordChatExporter.',
  });
}
