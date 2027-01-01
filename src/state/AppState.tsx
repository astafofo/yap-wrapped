import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { Dataset, NormalizedMessage, ScopeOptions } from '../import/types';
import { isExcludedType } from '../import/types';
import { listParticipants } from '../import/pipeline';
import type { AnalysisResult } from '../analytics/types';
import { browserTimeZone } from '../analytics/time';

/**
 * Centralised, in-memory application state.
 *
 * Nothing here is persisted: no localStorage, no sessionStorage, no IndexedDB, no cookies,
 * no network. A page reload starts from zero, and `clearData()` wipes everything immediately.
 */
export interface AppStateValue {
  dataset: Dataset | null;
  scope: ScopeOptions | null;
  analysis: AnalysisResult | null;
  /** True while the current dataset is the built-in fictional demo. */
  isDemo: boolean;
  /** Store a parsed dataset and reset scope to "everyone, all dates, my timezone". */
  setDataset: (dataset: Dataset) => void;
  updateScope: (scope: ScopeOptions) => void;
  setAnalysis: (analysis: AnalysisResult | null) => void;
  clearData: () => void;
}

const AppStateContext = createContext<AppStateValue | null>(null);

/** Default scope for a newly loaded dataset: every real participant, no date limits, browser timezone. */
export function defaultScopeFor(messages: NormalizedMessage[]): ScopeOptions {
  const keys = listParticipants(messages).map((p) => p.key);
  return {
    participantKeys: keys,
    dateFrom: null,
    dateTo: null,
    timezone: browserTimeZone(),
  };
}

export function countIncludedMessages(messages: NormalizedMessage[]): number {
  let n = 0;
  for (const m of messages) if (!isExcludedType(m.type)) n += 1;
  return n;
}

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [dataset, setDatasetState] = useState<Dataset | null>(null);
  const [scope, setScope] = useState<ScopeOptions | null>(null);
  const [analysis, setAnalysisState] = useState<AnalysisResult | null>(null);

  const setDataset = useCallback((next: Dataset) => {
    setDatasetState(next);
    setScope(defaultScopeFor(next.messages));
    setAnalysisState(null);
  }, []);

  const updateScope = useCallback((next: ScopeOptions) => {
    setScope(next);
  }, []);

  const setAnalysis = useCallback((next: AnalysisResult | null) => {
    setAnalysisState(next);
  }, []);

  const clearData = useCallback(() => {
    setDatasetState(null);
    setScope(null);
    setAnalysisState(null);
  }, []);

  const value = useMemo<AppStateValue>(
    () => ({
      dataset,
      scope,
      analysis,
      isDemo: Boolean(dataset?.demo),
      setDataset,
      updateScope,
      setAnalysis,
      clearData,
    }),
    [dataset, scope, analysis, setDataset, updateScope, setAnalysis, clearData],
  );

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

export function useApp(): AppStateValue {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error('useApp must be used inside <AppStateProvider>');
  return ctx;
}
