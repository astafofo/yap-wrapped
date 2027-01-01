/**
 * Minimal typed view of a dedicated worker's global scope. Worker files use this instead of
 * mixing the DOM and WebWorker libs in one TypeScript program.
 */
export interface DedicatedScope {
  onmessage: ((event: MessageEvent) => void) | null;
  postMessage(message: unknown): void;
}

export function workerScope(): DedicatedScope {
  return self as unknown as DedicatedScope;
}
